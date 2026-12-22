import {
  BadRequestException,
  ConflictException,
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';

const DECISION_STATUSES = new Set(['APPROVED', 'REJECTED']);
const PATCHABLE_STATUSES = new Set(['DRAFT', 'PENDING_APPROVAL', 'INVOICED']);

export interface CreateChangeOrderInput {
  projectId: string;
  title: string;
  description?: string;
  originalScope?: string;
  newScope?: string;
  additionalAmount?: number;
  additionalHours?: number;
}

export interface UpdateChangeOrderInput {
  title?: string;
  description?: string;
  originalScope?: string;
  newScope?: string;
  additionalAmount?: number;
  additionalHours?: number;
  status?: string;
  approvedBy?: string;
  approvedAt?: string | Date;
  invoiceId?: string;
}

@Injectable()
export class ChangeOrderService {
  private readonly logger = new Logger(ChangeOrderService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * @param businessId  the tenant the caller is acting as, from the route param
   *
   * ChangeOrder has NO businessId column (schema.prisma) — tenancy exists only
   * through `project.businessId`, which is how every read in this service
   * scopes itself. create() alone ignored it: the controller bound the route
   * param to `_businessId` and never used it, and projectId went straight into
   * the row unchecked.
   *
   * That was previously unreachable because the DTO carried no validator
   * metadata and the global whitelist stripped projectId before it arrived.
   * Making the DTO work makes it reachable, so the project must be proven to
   * belong to this business first — otherwise a caller could attach a change
   * order to another tenant's project and then read it back through
   * listByProject.
   */
  async create(input: CreateChangeOrderInput, businessId: string) {
    const project = await this.prisma.client.project.findFirst({
      where: { id: input.projectId, businessId },
      select: { id: true },
    });
    if (!project) throw new NotFoundException('Project not found');

    return this.prisma.client.changeOrder.create({
      data: {
        projectId: input.projectId,
        title: input.title,
        description: input.description,
        originalScope: input.originalScope,
        newScope: input.newScope,
        additionalAmount: input.additionalAmount,
        additionalHours: input.additionalHours,
      },
    });
  }

  async listByProject(projectId: string, businessId?: string) {
    const where: Record<string, unknown> = { projectId };
    if (businessId) {
      where.project = { businessId };
    }
    return this.prisma.client.changeOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async listByBusiness(businessId: string) {
    return this.prisma.client.changeOrder.findMany({
      where: { project: { businessId } },
      orderBy: { createdAt: 'desc' },
      include: { project: { select: { id: true, name: true } } },
    });
  }

  async findById(id: string, businessId?: string) {
    const where: Record<string, unknown> = { id };
    if (businessId) {
      where.project = { businessId };
    }
    const changeOrder = await this.prisma.client.changeOrder.findFirst({ where });
    if (!changeOrder) throw new NotFoundException('Change order not found');
    return changeOrder;
  }

  /**
   * Approve a PENDING_APPROVAL change order.
   *
   * RR-CHANGE-ORDER-APPROVE-COMMAND (D-261, D-262): decisions happen only
   * through dedicated approve/reject commands, recording the authenticated
   * actor and server clock via compare-and-set alongside one BusinessEvent
   * inside the same transaction. A failed audit insert rolls the decision back
   * and answers 503.
   */
  async approve(id: string, businessId: string, actorId?: string) {
    return this.decide(id, businessId, 'APPROVED', actorId);
  }

  /**
   * Reject a PENDING_APPROVAL change order with an optional reason.
   */
  async reject(id: string, businessId: string, actorId?: string, reason?: string) {
    return this.decide(id, businessId, 'REJECTED', actorId, reason);
  }

  private async decide(
    id: string,
    businessId: string,
    decision: 'APPROVED' | 'REJECTED',
    actorId?: string,
    reason?: string,
  ) {
    const existing = await this.findById(id, businessId);
    if (!actorId) {
      throw new BadRequestException('Authenticated actor is required to decide a change order');
    }
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        `Change order must be in PENDING_APPROVAL status to ${decision === 'APPROVED' ? 'approve' : 'reject'} (current status: ${existing.status})`,
      );
    }

    const now = new Date();
    const action = decision === 'APPROVED' ? 'approved' : 'rejected';
    const why = typeof reason === 'string' && reason.trim() ? reason.trim() : undefined;

    return this.prisma.client.$transaction(async (tx) => {
      const cas = await tx.changeOrder.updateMany({
        where: {
          id,
          projectId: existing.projectId,
          status: 'PENDING_APPROVAL',
        },
        data: {
          status: decision,
          approvedBy: actorId,
          approvedAt: now,
        },
      });
      if (cas.count !== 1) {
        throw new ConflictException(
          'Change order is no longer pending approval; decision was not applied',
        );
      }

      const updated = await tx.changeOrder.findUniqueOrThrow({ where: { id } });

      try {
        await tx.businessEvent.create({
          data: {
            businessId,
            eventType: `change_order.${action}`,
            subjectType: 'change_order',
            subjectId: id,
            actorType: 'human',
            actorId,
            action,
            before: { status: 'PENDING_APPROVAL' } as Prisma.InputJsonValue,
            after: {
              status: decision,
              approvedBy: actorId,
              approvedAt: now.toISOString(),
            } as Prisma.InputJsonValue,
            evidenceIds: [],
            messageIds: [],
            source: 'web',
            metadata: why ? ({ reason: why } as Prisma.InputJsonValue) : undefined,
          },
        });
      } catch (err) {
        this.logger.error(
          `[ChangeOrderAudit] change_order.${action} ${id} not recorded; decision rolled back: ${(err as Error).message}`,
        );
        throw new ServiceUnavailableException(
          'The audit trail is unavailable; the change order was not decided',
        );
      }

      return updated;
    });
  }

  async update(id: string, input: UpdateChangeOrderInput, businessId?: string) {
    // Prove tenant ownership first so another business's id always answers 404.
    const existing = await this.findById(id, businessId);

    // RR-CHANGE-ORDER-APPROVE-COMMAND: client-supplied decision metadata and
    // decision statuses are strictly refused on generic PATCH.
    if (input.approvedBy !== undefined || input.approvedAt !== undefined) {
      throw new BadRequestException(
        'approvedBy and approvedAt are server-managed by the approve and reject commands; PATCH cannot set them',
      );
    }

    let normalizedStatus: string | undefined;
    if (input.status !== undefined) {
      normalizedStatus = input.status.trim().toUpperCase();
      if (DECISION_STATUSES.has(normalizedStatus)) {
        throw new BadRequestException(
          'Change orders are approved or rejected through their approve and reject commands, which record the decision; PATCH cannot set APPROVED or REJECTED',
        );
      }
      if (!PATCHABLE_STATUSES.has(normalizedStatus)) {
        throw new BadRequestException(
          'Change order PATCH status must be one of DRAFT, PENDING_APPROVAL, or INVOICED',
        );
      }
      if (normalizedStatus === 'INVOICED') {
        if (existing.status !== 'APPROVED') {
          throw new BadRequestException(
            'A change order can only be marked INVOICED from APPROVED status',
          );
        }
        const effectiveInvoiceId = input.invoiceId ?? existing.invoiceId;
        if (!effectiveInvoiceId) {
          throw new BadRequestException(
            'Marking a change order INVOICED requires an invoiceId belonging to this business',
          );
        }
      }
    }

    // findById above proves the change order is the caller's, but invoiceId
    // comes from the body and was written unchecked — it could point at another
    // tenant's invoice. Only enforceable when businessId was supplied; the
    // parameter is optional on this method, and a caller with no tenant context
    // is already limited by findById.
    const invoiceIdToVerify =
      input.invoiceId !== undefined && input.invoiceId !== null
        ? input.invoiceId
        : normalizedStatus === 'INVOICED'
          ? existing.invoiceId
          : undefined;

    if (businessId && invoiceIdToVerify) {
      const invoice = await this.prisma.client.invoice.findFirst({
        where: { id: invoiceIdToVerify, businessId },
        select: { id: true },
      });
      if (!invoice) throw new NotFoundException('Invoice not found');
    }

    return this.prisma.client.changeOrder.update({
      where: { id },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.originalScope !== undefined && { originalScope: input.originalScope }),
        ...(input.newScope !== undefined && { newScope: input.newScope }),
        ...(input.additionalAmount !== undefined && { additionalAmount: input.additionalAmount }),
        ...(input.additionalHours !== undefined && { additionalHours: input.additionalHours }),
        ...(normalizedStatus !== undefined && { status: normalizedStatus }),
        ...(input.invoiceId !== undefined && { invoiceId: input.invoiceId }),
      },
    });
  }

  async delete(id: string, businessId?: string) {
    await this.findById(id, businessId);
    await this.prisma.client.changeOrder.delete({ where: { id } });
    return { deleted: true };
  }
}
