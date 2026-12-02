import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type { ContentRequest, Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isBusinessOwnerMember } from '../../core/auth/business-owner';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { ApprovalRequestService } from '../approvals/approval-request.service';
import { ContentInvoiceService } from './content-invoice.service';

export interface CreateContentRequestInput {
  businessId: string;
  requestedBy: string;
  source: string;
  contentTypes: string[];
  businessGoal: string;
  targetAudience?: string;
  offer?: string;
  productOrService?: string;
  branch?: string;
  tone?: string;
  dueDate?: string;
  priority?: string;
  requiredInputs?: string[];
  attachedAssetIds?: string[];
  approvalRequired?: boolean;
  invoiceOnDelivery?: boolean;
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['assigned', 'cancelled'],
  assigned: ['in_production', 'cancelled'],
  in_production: ['internal_review', 'cancelled'],
  internal_review: ['in_production', 'user_review', 'cancelled'],
  user_review: ['in_production', 'approved', 'cancelled'],
  approved: ['uploaded_to_drive'],
  uploaded_to_drive: ['delivered'],
  delivered: [],
  cancelled: [],
};

const CONTENT_LOCKED_STATUSES = new Set(['user_review', 'approved', 'uploaded_to_drive', 'delivered']);

@Injectable()
export class ContentRequestService {
  private readonly logger = new Logger(ContentRequestService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
    @Inject(forwardRef(() => ApprovalRequestService)) private readonly approvals: ApprovalRequestService,
    @Optional() @Inject(ContentInvoiceService) private readonly contentInvoice?: ContentInvoiceService,
  ) {}

  /**
   * D-385 Ruling 2 (IA-012 R6/R7): the designated approver of a content request is
   * an active business OWNER (by Membership.role === 'OWNER') OR an active member
   * explicitly named by the owner as a content approver in `Business.metaData.contentOps.approverUserIds`.
   * The request's creator (`requestedBy`) does NOT approve their own content unless
   * they are in that set.
   */
  async resolveDesignatedApprovers(businessId: string): Promise<{
    approverIds: string[];
    ownerIds: string[];
    namedIds: string[];
  }> {
    const ownerRows = await this.prisma.client.membership.findMany({
      where: { businessId, role: 'OWNER' },
      select: { userId: true, role: true },
    });
    const ownerIds = Array.from(
      new Set(
        ownerRows
          .filter((r) => !r.role || r.role === 'OWNER')
          .map((r) => (typeof r.userId === 'string' ? r.userId.trim() : ''))
          .filter((id) => id.length > 0),
      ),
    );

    let rawNamedIds: string[] = [];
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });
    const meta =
      biz?.metaData && typeof biz.metaData === 'object' && !Array.isArray(biz.metaData)
        ? (biz.metaData as Record<string, unknown>)
        : null;
    const contentOps =
      meta?.contentOps && typeof meta.contentOps === 'object' && !Array.isArray(meta.contentOps)
        ? (meta.contentOps as Record<string, unknown>)
        : null;
    if (Array.isArray(contentOps?.approverUserIds)) {
      rawNamedIds = Array.from(
        new Set(
          contentOps.approverUserIds
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim()),
        ),
      );
    }

    let namedIds: string[] = [];
    if (rawNamedIds.length > 0) {
      const memberRows = await this.prisma.client.membership.findMany({
        where: { businessId, userId: { in: rawNamedIds } },
        select: { userId: true },
      });
      const activeSet = new Set(memberRows.map((m) => m.userId));
      namedIds = rawNamedIds.filter((id) => activeSet.has(id));
    }

    const approverIds = Array.from(new Set([...namedIds, ...ownerIds]));
    return { approverIds, ownerIds, namedIds };
  }

  private async assertContentApproverOwner(businessId: string, actorId: string): Promise<void> {
    const normalizedActor = typeof actorId === 'string' ? actorId.trim() : '';
    const isOwner = normalizedActor
      ? await isBusinessOwnerMember(this.prisma.client, businessId, normalizedActor)
      : false;
    if (!isOwner) {
      throw new ForbiddenException('Only a business owner may designate content approvers');
    }
  }

  async getContentApprovers(businessId: string) {
    return this.resolveDesignatedApprovers(businessId);
  }

  async setContentApprovers(businessId: string, actorId: string, userIds: string[]) {
    await this.assertContentApproverOwner(businessId, actorId);

    const normalizedIds = Array.from(
      new Set(
        (Array.isArray(userIds) ? userIds : [])
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim()),
      ),
    );

    if (normalizedIds.length > 0) {
      const members = await this.prisma.client.membership.findMany({
        where: { businessId, userId: { in: normalizedIds } },
        select: { userId: true },
      });
      const validSet = new Set(members.map((m) => m.userId));
      const invalid = normalizedIds.filter((id) => !validSet.has(id));
      if (invalid.length > 0) {
        throw new BadRequestException('Every designated content approver must be an active business member');
      }
    }

    await this.prisma.client.$transaction(async (tx) => {
      const biz = await lockBusinessMeta(tx, businessId);
      if (!biz) throw new NotFoundException('Business not found');

      const prevMeta = (biz.metaData as Record<string, unknown> | null) ?? {};
      const prevContentOps =
        prevMeta.contentOps && typeof prevMeta.contentOps === 'object' && !Array.isArray(prevMeta.contentOps)
          ? (prevMeta.contentOps as Record<string, unknown>)
          : {};

      const nextMeta: Record<string, unknown> = {
        ...prevMeta,
        contentOps: {
          ...prevContentOps,
          approverUserIds: normalizedIds,
        },
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: nextMeta as Prisma.InputJsonValue,
        },
      });
    });

    return this.resolveDesignatedApprovers(businessId);
  }

  async createRequest(input: CreateContentRequestInput) {
    // IA-012 R7 (R6B-C1 / R6B-S1, D-385 R2): only a designated content approver
    // (owner or owner-named approver) may create a content request with approvalRequired=false.
    if (input.approvalRequired === false) {
      const normalizedActor = typeof input.requestedBy === 'string' ? input.requestedBy.trim() : '';
      const { approverIds } = await this.resolveDesignatedApprovers(input.businessId);
      if (!normalizedActor || !approverIds.includes(normalizedActor)) {
        throw new ForbiddenException(
          'Only a designated content approver may create a content request with approvalRequired=false',
        );
      }
    }

    const request = await this.prisma.client.contentRequest.create({
      data: {
        businessId: input.businessId,
        requestedBy: input.requestedBy,
        source: input.source,
        status: 'draft',
        contentTypes: input.contentTypes,
        businessGoal: input.businessGoal,
        targetAudience: input.targetAudience ?? null,
        offer: input.offer ?? null,
        productOrService: input.productOrService ?? null,
        branch: input.branch ?? null,
        tone: input.tone ?? null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        priority: input.priority ?? 'normal',
        requiredInputs: input.requiredInputs ?? [],
        attachedAssetIds: input.attachedAssetIds ?? [],
        assignedTeamMemberIds: [],
        deliveryFileIds: [],
        approvalRequired: input.approvalRequired ?? true,
        invoiceOnDelivery: input.invoiceOnDelivery ?? false,
      },
    });

    this.emitEvent(input.businessId, 'content_request.created', request);
    return request;
  }

  async getById(requestId: string, businessId?: string) {
    const request = await this.prisma.client.contentRequest.findUnique({
      where: { id: requestId },
    });
    if (!request || (businessId && request.businessId !== businessId)) {
      throw new NotFoundException('Content request not found');
    }
    return request;
  }

  async listForBusiness(
    businessId: string,
    options?: { status?: string; limit?: number; offset?: number },
  ) {
    const where: Prisma.ContentRequestWhereInput = { businessId };
    if (options?.status) where.status = options.status;

    const [items, total] = await Promise.all([
      this.prisma.client.contentRequest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: options?.offset ?? 0,
        take: options?.limit ?? 50,
      }),
      this.prisma.client.contentRequest.count({ where }),
    ]);

    return { items, total, offset: options?.offset ?? 0, limit: options?.limit ?? 50 };
  }

  async updateRequest(
    requestId: string,
    data: {
      contentTypes?: string[];
      businessGoal?: string;
      targetAudience?: string;
      offer?: string;
      productOrService?: string;
      branch?: string;
      tone?: string;
      dueDate?: string | null;
      priority?: string;
      assignedTeamMemberIds?: string[];
      googleDriveFolderId?: string;
      approvalRequired?: boolean;
    },
    actorId?: string,
    businessId?: string,
  ) {
    const existing = await this.getById(requestId, businessId);

    // R5B-S2 / D-385 R2: only a designated content approver (owner or owner-named approver)
    // may flip approvalRequired, and only while the request is still in draft.
    if (data.approvalRequired !== undefined && data.approvalRequired !== existing.approvalRequired) {
      const normalizedActor = typeof actorId === 'string' ? actorId.trim() : '';
      const { approverIds } = await this.resolveDesignatedApprovers(existing.businessId);
      if (existing.status !== 'draft' || !normalizedActor || !approverIds.includes(normalizedActor)) {
        throw new ForbiddenException(
          'Only a designated content approver may change approvalRequired while the request is in draft',
        );
      }
    }

    // IA-012 R7 (R6B-S8): lock content fields while in user_review or post-approval
    // so a pending or completed approval stays bound to the reviewed content.
    const mutatesContent =
      data.contentTypes !== undefined ||
      data.businessGoal !== undefined ||
      data.targetAudience !== undefined ||
      data.offer !== undefined ||
      data.productOrService !== undefined ||
      data.branch !== undefined ||
      data.tone !== undefined ||
      data.dueDate !== undefined ||
      data.priority !== undefined ||
      data.googleDriveFolderId !== undefined;
    if (mutatesContent && CONTENT_LOCKED_STATUSES.has(existing.status)) {
      throw new BadRequestException(
        `Content request cannot be modified while in ${existing.status}; return to production first`,
      );
    }

    const updateData: Prisma.ContentRequestUpdateInput = {};
    if (data.contentTypes !== undefined) updateData.contentTypes = data.contentTypes;
    if (data.businessGoal !== undefined) updateData.businessGoal = data.businessGoal;
    if (data.targetAudience !== undefined) updateData.targetAudience = data.targetAudience;
    if (data.offer !== undefined) updateData.offer = data.offer;
    if (data.productOrService !== undefined) updateData.productOrService = data.productOrService;
    if (data.branch !== undefined) updateData.branch = data.branch;
    if (data.tone !== undefined) updateData.tone = data.tone;
    if (data.dueDate !== undefined) updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    if (data.priority !== undefined) updateData.priority = data.priority;
    if (data.assignedTeamMemberIds !== undefined) updateData.assignedTeamMemberIds = data.assignedTeamMemberIds;
    if (data.googleDriveFolderId !== undefined) updateData.googleDriveFolderId = data.googleDriveFolderId;
    if (data.approvalRequired !== undefined) updateData.approvalRequired = data.approvalRequired;

    const updated = await this.prisma.client.contentRequest.update({
      where: { id: requestId },
      data: updateData,
    });

    this.emitEvent(existing.businessId, 'content_request.updated', updated);
    return updated;
  }

  private async commitApprovedCas(
    requestId: string,
    businessId: string,
    approvedBy: string | undefined,
    linkedApprovalId?: string | null,
  ): Promise<{ transitioned: boolean; updated: ContentRequest | null }> {
    const data: Prisma.ContentRequestUpdateManyMutationInput = {
      status: 'approved',
      ...(approvedBy ? { approvedBy } : {}),
      ...(linkedApprovalId ? { approvalRequestId: linkedApprovalId } : {}),
    };
    const cas = await this.prisma.client.contentRequest.updateMany({
      where: { id: requestId, businessId, status: 'user_review' },
      data,
    });
    const current = await this.prisma.client.contentRequest.findUnique({ where: { id: requestId } });
    return { transitioned: cas.count === 1, updated: current };
  }

  async transitionStatus(
    requestId: string,
    newStatus: string,
    actorId: string,
    comment?: string,
    businessId?: string,
  ) {
    const request = await this.getById(requestId, businessId);
    const currentStatus = request.status;

    const validNext = VALID_TRANSITIONS[currentStatus] ?? [];
    if (!validNext.includes(newStatus)) {
      throw new BadRequestException(
        `Invalid transition: ${currentStatus} → ${newStatus}. Valid: ${validNext.join(', ') || 'none'}`,
      );
    }

    // IA-012 (S2-R / F2 / D-380 Ruling 3 / D-385 Ruling 2 / R7B1):
    // 1. Designated approvers are active business OWNER(s) + owner-named content approvers
    //    (NEVER the request creator unless in that set).
    // 2. When any designated approver (including an OWNER when a named approver was assigned)
    //    clicks Approve, approval commits in one step; if a pending step was assigned to another
    //    designated approver, it is reassigned to the deciding designated approver before decideStep.
    // 3. When another member clicks Approve, a row-locked transaction deduplicates against
    //    `approvalRequestId` so concurrent clicks never create duplicate ApprovalRequests.
    if (newStatus === 'approved' && request.approvalRequired) {
      const normalizedActor = typeof actorId === 'string' ? actorId.trim() : '';
      const { approverIds } = await this.resolveDesignatedApprovers(request.businessId);
      const isDesignatedApprover =
        normalizedActor.length > 0 && approverIds.includes(normalizedActor);
      const primaryApproverId = approverIds[0] ?? null;

      const storedApprovalId =
        typeof request.approvalRequestId === 'string' && request.approvalRequestId.trim().length > 0
          ? request.approvalRequestId.trim()
          : null;

      if (isDesignatedApprover) {
        let linkedApprovalId = storedApprovalId;
        const existingApproval = linkedApprovalId
          ? await this.prisma.client.approvalRequest.findFirst({
              where: {
                id: linkedApprovalId,
                businessId: request.businessId,
                requestType: 'content_delivery',
              },
              include: { steps: true },
            })
          : null;

        if (existingApproval && existingApproval.status === 'pending') {
          const currentStep = existingApproval.steps.find(
            (s) =>
              s.stepOrder === existingApproval.currentStep &&
              (s.status === 'pending' || s.status === 'delegated'),
          );
          if (
            currentStep &&
            currentStep.approverId.trim() !== normalizedActor &&
            currentStep.delegatedTo?.trim() !== normalizedActor
          ) {
            await this.prisma.client.approvalStep.update({
              where: { id: currentStep.id },
              data: {
                approverId: normalizedActor,
                delegatedTo: null,
                status: 'pending',
              },
            });
          }
          await this.approvals.decideStep({
            approvalRequestId: existingApproval.id,
            approverId: normalizedActor,
            decision: 'approve',
            comment,
          });
        } else if (!existingApproval || existingApproval.status !== 'approved') {
          const approvalReq = await this.approvals.createRequest({
            businessId: request.businessId,
            requestType: 'content_delivery',
            requesterId: normalizedActor,
            title: `Approve content delivery: ${request.businessGoal}`,
            description: comment,
            payload: { contentRequestId: request.id, businessGoal: request.businessGoal },
            steps: [{ stepOrder: 0, approverId: normalizedActor }],
          });
          if (approvalReq?.id) {
            const createdApprovalId = approvalReq.id;
            linkedApprovalId = createdApprovalId;
            await this.prisma.client.contentRequest.update({
              where: { id: requestId },
              data: { approvalRequestId: createdApprovalId },
            });
            if (approvalReq.status !== 'approved') {
              await this.approvals.decideStep({
                approvalRequestId: createdApprovalId,
                approverId: normalizedActor,
                decision: 'approve',
                comment,
              });
            }
          }
        }

        const { transitioned, updated } = await this.commitApprovedCas(
          requestId,
          request.businessId,
          normalizedActor,
          linkedApprovalId,
        );
        if (transitioned && updated) {
          this.emitEvent(request.businessId, 'content_request.approved', updated, {
            actorId: normalizedActor,
            comment,
            ...(linkedApprovalId ? { approvalRequestId: linkedApprovalId } : {}),
          });
        }
        return updated ?? request;
      }

      // Non-designated member path: lock the ContentRequest row so concurrent approval
      // requests cannot race and create duplicate ApprovalRequest rows (R5B-S9).
      const checkOutcome = await this.prisma.client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM content_requests WHERE id = ${requestId} AND business_id = ${request.businessId} FOR UPDATE`;
        const freshReq = await tx.contentRequest.findFirst({
          where: { id: requestId, businessId: request.businessId },
        });
        if (!freshReq) throw new NotFoundException('Content request not found');
        if (freshReq.status !== 'user_review') {
          return { alreadyTransitioned: true as const, record: freshReq };
        }

        const currentStoredApprovalId =
          typeof freshReq.approvalRequestId === 'string' && freshReq.approvalRequestId.trim().length > 0
            ? freshReq.approvalRequestId.trim()
            : null;

        const linkedApproval = currentStoredApprovalId
          ? await tx.approvalRequest.findFirst({
              where: {
                id: currentStoredApprovalId,
                businessId: freshReq.businessId,
                requestType: 'content_delivery',
              },
              include: { steps: true },
            })
          : null;

        const linkedApprovedByDesignated =
          linkedApproval?.status === 'approved' &&
          this.hasDesignatedApproverApproval(linkedApproval, approverIds);

        if (linkedApprovedByDesignated && linkedApproval) {
          const approvingActor = this.findApprovingDesignatedActor(linkedApproval, approverIds);
          return {
            alreadyApproved: true as const,
            approvingActor,
            linkedApprovalId: linkedApproval.id,
            record: freshReq,
          };
        }

        if (currentStoredApprovalId && (!linkedApproval || linkedApproval.status === 'pending')) {
          return {
            pending: true as const,
            record: {
              ...freshReq,
              pendingApprovalRequestId: currentStoredApprovalId,
              pendingApproverId: primaryApproverId,
            },
          };
        }

        if (!primaryApproverId) {
          throw new ForbiddenException('No designated content approver is configured for this business');
        }

        const approvalReq = await this.approvals.createRequest({
          businessId: freshReq.businessId,
          requestType: 'content_delivery',
          requesterId: actorId,
          title: `Approve content delivery: ${freshReq.businessGoal}`,
          description: comment,
          payload: { contentRequestId: freshReq.id, businessGoal: freshReq.businessGoal },
          steps: [{ stepOrder: 0, approverId: primaryApproverId }],
        });

        const nextApprovalId = approvalReq?.id ?? null;
        if (nextApprovalId) {
          await tx.contentRequest.update({
            where: { id: requestId },
            data: { approvalRequestId: nextApprovalId },
          });
        }

        if (approvalReq?.status !== 'approved') {
          return {
            createdPending: true as const,
            approvalRequestId: nextApprovalId,
            record: {
              ...freshReq,
              ...(nextApprovalId ? { approvalRequestId: nextApprovalId } : {}),
              pendingApprovalRequestId: nextApprovalId,
              pendingApproverId: primaryApproverId,
            },
          };
        }

        const approvingActor = this.findApprovingDesignatedActor(approvalReq, approverIds);
        return {
          alreadyApproved: true as const,
          approvingActor,
          linkedApprovalId: nextApprovalId,
          record: freshReq,
        };
      });

      if ('alreadyTransitioned' in checkOutcome) {
        return checkOutcome.record;
      }
      if ('pending' in checkOutcome) {
        return checkOutcome.record;
      }
      if ('createdPending' in checkOutcome) {
        this.emitEvent(request.businessId, 'content_request.approval_requested', request, {
          actorId,
          comment,
          approvalRequestId: checkOutcome.approvalRequestId,
        });
        return checkOutcome.record;
      }

      const { transitioned, updated } = await this.commitApprovedCas(
        requestId,
        request.businessId,
        checkOutcome.approvingActor,
        checkOutcome.linkedApprovalId,
      );
      if (transitioned && updated) {
        this.emitEvent(request.businessId, 'content_request.approved', updated, {
          actorId: checkOutcome.approvingActor ?? actorId,
          comment,
        });
      }
      return updated ?? checkOutcome.record;
    }

    // R5B-S5: leaving user_review to any non-approved state (e.g. in_production, cancelled)
    // clears any stored approvalRequestId so a stale approval can never replay on a future review.
    const clearingApprovalLink = currentStatus === 'user_review' && newStatus !== 'approved';
    const updated = await this.prisma.client.contentRequest.update({
      where: { id: requestId },
      data: {
        status: newStatus,
        ...(newStatus === 'approved' ? { approvedBy: actorId } : {}),
        ...(clearingApprovalLink ? { approvalRequestId: null } : {}),
      },
    });

    this.emitEvent(request.businessId, `content_request.${newStatus}`, updated, { actorId, comment });
    return updated;
  }

  private hasDesignatedApproverApproval(
    approval: { steps?: Array<{ status?: string; approverId?: string | null; delegatedTo?: string | null }> } | null | undefined,
    designatedApprovers: string[],
  ): boolean {
    // R5B-C12 / R6B-S8: fail closed on null/missing/empty steps and on steps
    // delegated to a non-designated user (never launder approval through approverId).
    if (!approval || !Array.isArray(approval.steps) || approval.steps.length === 0) {
      return false;
    }
    if (!Array.isArray(designatedApprovers) || designatedApprovers.length === 0) {
      return false;
    }
    const allowed = new Set(designatedApprovers);
    return approval.steps.some((s) => {
      if (s.status !== 'approved') return false;
      const delegated = typeof s.delegatedTo === 'string' && s.delegatedTo.trim().length > 0 ? s.delegatedTo.trim() : null;
      if (delegated) {
        return allowed.has(delegated);
      }
      const approver = typeof s.approverId === 'string' ? s.approverId.trim() : '';
      return approver.length > 0 && allowed.has(approver);
    });
  }

  private findApprovingDesignatedActor(
    approval: { steps?: Array<{ status?: string; approverId?: string | null; delegatedTo?: string | null }> },
    designatedApprovers: string[],
  ): string | undefined {
    const allowed = new Set(designatedApprovers);
    for (const s of approval.steps ?? []) {
      if (s.status !== 'approved') continue;
      const delegated = typeof s.delegatedTo === 'string' && s.delegatedTo.trim().length > 0 ? s.delegatedTo.trim() : null;
      if (delegated) {
        if (allowed.has(delegated)) return delegated;
        continue;
      }
      if (typeof s.approverId === 'string' && allowed.has(s.approverId.trim())) {
        return s.approverId.trim();
      }
    }
    return undefined;
  }

  @OnEvent('approval.step_approved')
  async onApprovalStepApproved(event: {
    id?: string;
    approvalRequestId?: string;
    businessId?: string;
    requestType?: string;
    status?: string;
    contentRequestId?: string;
    payload?: Record<string, unknown> | null;
  }): Promise<void> {
    if (!event || event.requestType !== 'content_delivery' || event.status !== 'approved') {
      return;
    }
    // IA-012 S2-R: mandatory tenant match — never skip check when businessId is absent.
    const eventBusinessId =
      typeof event.businessId === 'string' && event.businessId.trim().length > 0
        ? event.businessId.trim()
        : null;
    if (!eventBusinessId) return;

    const arId = event.approvalRequestId ?? event.id;
    if (!arId) return;

    const approvalRow = await this.prisma.client.approvalRequest
      .findFirst({
        where: {
          id: arId,
          businessId: eventBusinessId,
          requestType: 'content_delivery',
          status: 'approved',
        },
        include: { steps: true },
      })
      .catch(() => null);
    if (!approvalRow) return;

    const contentRequestId = this.extractContentRequestId(event, approvalRow.payload);
    if (!contentRequestId) return;

    const request = await this.prisma.client.contentRequest.findUnique({
      where: { id: contentRequestId },
    });
    if (!request || request.status !== 'user_review') return;
    if (request.businessId !== eventBusinessId) return;

    // IA-012 S2-R: accept ONLY the exact ApprovalRequest id stored by ContentRequestService.
    const storedApprovalId = request.approvalRequestId ?? null;
    if (!storedApprovalId || storedApprovalId !== arId) return;

    // D-385 Ruling 2 + R5B-C12 + R6B-S8: verify an active designated approver approved the step.
    const { approverIds } = await this.resolveDesignatedApprovers(eventBusinessId);
    if (!this.hasDesignatedApproverApproval(approvalRow, approverIds)) {
      return;
    }

    const approvingActor = this.findApprovingDesignatedActor(approvalRow, approverIds);
    const { transitioned, updated } = await this.commitApprovedCas(
      contentRequestId,
      eventBusinessId,
      approvingActor,
    );
    if (transitioned && updated) {
      this.emitEvent(request.businessId, 'content_request.approved', updated, {
        approvalRequestId: arId,
      });
    }
  }

  /**
   * IA-012 R7 (R6B-C6): when a linked `content_delivery` ApprovalRequest is rejected
   * in the approvals inbox, return the ContentRequest from `user_review` to `in_production`
   * and clear `approvalRequestId` so it never dead-ends in review.
   */
  @OnEvent('approval.step_rejected')
  async onApprovalStepRejected(event: {
    id?: string;
    approvalRequestId?: string;
    businessId?: string;
    requestType?: string;
    status?: string;
    contentRequestId?: string;
    payload?: Record<string, unknown> | null;
  }): Promise<void> {
    if (!event || event.requestType !== 'content_delivery' || event.status !== 'rejected') {
      return;
    }
    const eventBusinessId =
      typeof event.businessId === 'string' && event.businessId.trim().length > 0
        ? event.businessId.trim()
        : null;
    if (!eventBusinessId) return;

    const arId = event.approvalRequestId ?? event.id;
    if (!arId) return;

    const approvalRow = await this.prisma.client.approvalRequest
      .findFirst({
        where: {
          id: arId,
          businessId: eventBusinessId,
          requestType: 'content_delivery',
          status: 'rejected',
        },
        include: { steps: true },
      })
      .catch(() => null);
    if (!approvalRow) return;

    const contentRequestId = this.extractContentRequestId(event, approvalRow.payload);
    if (!contentRequestId) return;

    const request = await this.prisma.client.contentRequest.findUnique({
      where: { id: contentRequestId },
    });
    if (!request || request.status !== 'user_review') return;
    if (request.businessId !== eventBusinessId) return;
    if (!request.approvalRequestId || request.approvalRequestId !== arId) return;

    const cas = await this.prisma.client.contentRequest.updateMany({
      where: {
        id: contentRequestId,
        businessId: eventBusinessId,
        status: 'user_review',
      },
      data: {
        status: 'in_production',
        approvalRequestId: null,
      },
    });
    if (cas.count === 1) {
      const updated = await this.prisma.client.contentRequest.findUnique({
        where: { id: contentRequestId },
      });
      if (updated) {
        this.emitEvent(request.businessId, 'content_request.in_production', updated, {
          approvalRequestId: arId,
          reason: 'approval_rejected',
        });
      }
    }
  }

  private extractContentRequestId(
    event: { contentRequestId?: string; payload?: Record<string, unknown> | null },
    rowPayload: unknown,
  ): string | null {
    if (typeof event.contentRequestId === 'string' && event.contentRequestId.trim().length > 0) {
      return event.contentRequestId.trim();
    }
    if (event.payload && typeof event.payload.contentRequestId === 'string' && event.payload.contentRequestId.trim().length > 0) {
      return event.payload.contentRequestId.trim();
    }
    if (rowPayload && typeof rowPayload === 'object' && !Array.isArray(rowPayload)) {
      const arPayload = rowPayload as Record<string, unknown>;
      if (typeof arPayload.contentRequestId === 'string' && arPayload.contentRequestId.trim().length > 0) {
        return arPayload.contentRequestId.trim();
      }
    }
    return null;
  }

  async submitRequest(requestId: string, actorId: string, businessId?: string) {
    return this.transitionStatus(requestId, 'submitted', actorId, undefined, businessId);
  }

  async assignRequest(requestId: string, teamMemberIds: string[], actorId: string, businessId?: string) {
    const request = await this.getById(requestId, businessId);
    if (request.status !== 'submitted') {
      throw new BadRequestException('Request must be in submitted status to assign');
    }

    await this.prisma.client.contentRequest.update({
      where: { id: requestId },
      data: { assignedTeamMemberIds: teamMemberIds },
    });

    return this.transitionStatus(requestId, 'assigned', actorId, undefined, businessId);
  }

  async startProduction(requestId: string, actorId: string, businessId?: string) {
    return this.transitionStatus(requestId, 'in_production', actorId, undefined, businessId);
  }

  async submitForReview(requestId: string, actorId: string, comment?: string, businessId?: string) {
    return this.transitionStatus(requestId, 'internal_review', actorId, comment, businessId);
  }

  async reviewContent(
    requestId: string,
    action: 'approve' | 'request_changes' | 'submit_to_user',
    actorId: string,
    comment?: string,
    businessId?: string,
  ) {
    const request = await this.getById(requestId, businessId);

    if (action === 'request_changes') {
      if (!['internal_review', 'user_review'].includes(request.status)) {
        throw new BadRequestException('Can only request changes from review states');
      }
      return this.transitionStatus(requestId, 'in_production', actorId, comment, businessId);
    }

    if (action === 'submit_to_user') {
      if (request.status !== 'internal_review') {
        throw new BadRequestException('Can only submit to user from internal_review');
      }
      return this.transitionStatus(requestId, 'user_review', actorId, comment, businessId);
    }

    if (action === 'approve') {
      if (request.status !== 'user_review') {
        throw new BadRequestException('Can only approve from user_review');
      }
      return this.transitionStatus(requestId, 'approved', actorId, comment, businessId);
    }

    throw new BadRequestException('Invalid review action');
  }

  async uploadDeliverables(
    requestId: string,
    fileIds: string[],
    folderId: string,
    actorId: string,
    businessId?: string,
  ) {
    const request = await this.getById(requestId, businessId);
    if (request.status !== 'approved') {
      throw new BadRequestException('Request must be approved before uploading deliverables');
    }

    const updated = await this.prisma.client.contentRequest.update({
      where: { id: requestId },
      data: {
        status: 'uploaded_to_drive',
        deliveryFileIds: fileIds,
        googleDriveFolderId: folderId,
      },
    });

    // Create or update delivery package
    const existingPackage = await this.prisma.client.contentDeliveryPackage.findFirst({
      where: { contentRequestId: requestId },
    });

    if (existingPackage) {
      await this.prisma.client.contentDeliveryPackage.update({
        where: { id: existingPackage.id },
        data: {
          status: 'uploaded',
          uploadedFileIds: fileIds,
          uploadedBy: actorId,
        },
      });
    } else {
      await this.prisma.client.contentDeliveryPackage.create({
        data: {
          businessId: request.businessId,
          contentRequestId: requestId,
          destinationFolderId: folderId,
          status: 'uploaded',
          uploadedFileIds: fileIds,
          uploadedBy: actorId,
        },
      });
    }

    this.emitEvent(request.businessId, 'content_request.uploaded_to_drive', updated, { actorId, fileCount: fileIds.length });
    return updated;
  }

  async deliverRequest(requestId: string, actorId: string, businessId?: string) {
    const request = await this.getById(requestId, businessId);
    if (request.status !== 'uploaded_to_drive') {
      throw new BadRequestException('Request must be uploaded to Drive before delivery');
    }

    const updated = await this.prisma.client.contentRequest.update({
      where: { id: requestId },
      data: { status: 'delivered' },
    });

    // Update delivery package
    await this.prisma.client.contentDeliveryPackage.updateMany({
      where: { contentRequestId: requestId },
      data: { status: 'delivered', deliveredAt: new Date(), userNotified: true },
    });

    let invoice = null;
    let invoiceError: string | null = null;
    if (request.invoiceOnDelivery && this.contentInvoice) {
      try {
        invoice = await this.contentInvoice.generateInvoiceFromDelivery(requestId, request.businessId);
      } catch (err: unknown) {
        invoiceError = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Auto-invoice generation failed: ${invoiceError}`);
      }
    }

    this.emitEvent(request.businessId, 'content_request.delivered', updated, { actorId, invoiceId: invoice?.id ?? null });

    if (invoice) {
      this.emitter.emit('content.delivered', {
        businessId: request.businessId,
        contentRequestId: request.id,
        status: updated.status,
        businessGoal: request.businessGoal,
        invoiceId: invoice.id,
        actorId,
      });
    }

    // Additive fields, not a shape change — existing callers read .status and
    // .id as before.
    //
    // The invoice outcome used to exist only in an event payload and a
    // logger.warn, so a caller could not tell whether delivery had raised an
    // invoice, failed to, or never tried. `content_deliver_request` reported
    // success either way; on a business with invoiceOnDelivery set, a silent
    // generation failure looked exactly like a delivery with no invoice due.
    return {
      ...updated,
      invoiceRequested: !!request.invoiceOnDelivery,
      deliveryInvoiceId: invoice?.id ?? null,
      invoiceError,
    };
  }

  async cancelRequest(requestId: string, actorId: string, businessId?: string) {
    return this.transitionStatus(requestId, 'cancelled', actorId, undefined, businessId);
  }

  async getPipeline(businessId: string) {
    const requests = await this.prisma.client.contentRequest.findMany({
      where: { businessId, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const byStatus: Record<string, ContentRequest[]> = {};
    for (const r of requests) {
      byStatus[r.status] = byStatus[r.status] ?? [];
      byStatus[r.status].push(r);
    }

    return {
      pipeline: byStatus,
      counts: Object.fromEntries(Object.entries(byStatus).map(([k, v]) => [k, v.length])),
      total: requests.length,
    };
  }

  async getDeliveryPackage(requestId: string) {
    const pkg = await this.prisma.client.contentDeliveryPackage.findFirst({
      where: { contentRequestId: requestId },
    });
    return pkg;
  }

  private emitEvent(
    businessId: string,
    eventType: string,
    request: Pick<ContentRequest, 'id' | 'status' | 'businessGoal'>,
    extra?: Record<string, unknown>,
  ) {
    this.emitter.emit(eventType, {
      businessId,
      contentRequestId: request.id,
      status: request.status,
      businessGoal: request.businessGoal,
      ...extra,
    });
  }
}

