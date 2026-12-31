import { Injectable, Inject, Optional, NotFoundException, BadRequestException, ConflictException, ForbiddenException, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, type ApprovalRequest } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LEVEL_RANK, memberModuleLevel, rankOf } from '../../core/authority/module-vocabulary';
import { NON_MONEY_APPROVAL_REQUEST_TYPES } from '../key-autonomy/proposal-money-tag';
import { KeyCortexApprovalOrchestratorService } from '../key-autonomy/key-approval-orchestrator.service';
import { AuthorityMatrixService } from '../governance/authority-matrix.service';
import {
  AI_APPROVER_REFUSAL_MESSAGE,
  SELF_APPROVAL_REFUSAL_MESSAGE,
  isNonHumanApprovalActorId,
} from '../governance/authority-matrix.types';

export { AI_APPROVER_REFUSAL_MESSAGE, SELF_APPROVAL_REFUSAL_MESSAGE, isNonHumanApprovalActorId };

type ApprovalDbClient = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

/**
 * P206 (FU-TODAY-APPROVALS-STAFF, D-298 / D-71 / D-96): lowercase allowlist
 * mapping ApprovalRequest.requestType to the module write scope required to
 * create that request (in addition to `operations:write`, which can create
 * any approval request). Unknown request types fail closed to `operations`.
 */
const APPROVAL_CREATE_MODULE_BY_TYPE: Readonly<Record<string, 'expenses' | 'revenue' | 'content' | 'operations'>> = {
  expense: 'expenses',
  po: 'expenses',
  quote_discount: 'revenue',
  refund: 'revenue',
  content_delivery: 'content',
  task_completion: 'operations',
  evidence_verification: 'operations',
  time_off: 'operations',
  general: 'operations',
};

export interface CreateApprovalRequestInput {
  businessId: string;
  requestType: string;
  requesterId: string;
  title: string;
  description?: string;
  payload?: Record<string, unknown>;
  threshold?: number;
  steps: { stepOrder: number; approverId: string }[];
  /**
   * P206 security guard: callers without `operations:write` may submit a
   * pending approval request for their own module, never self-auto-approve
   * it by supplying a high client `threshold`. Defaults to `true` for
   * trusted internal service callers; HTTP `POST /approvals` passes `canDecide`.
   */
  allowAutoApprove?: boolean;
}

export interface DecideStepInput {
  approvalRequestId: string;
  approverId: string;
  decision: 'approve' | 'reject';
  comment?: string;
}

export interface DelegateStepInput {
  approvalRequestId: string;
  approverId: string;
  delegatedTo: string;
  comment?: string;
}

@Injectable()
export class ApprovalRequestService {
  private readonly logger = new Logger(ApprovalRequestService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly emitter: EventEmitter2,
    @Optional()
    @Inject(forwardRef(() => KeyCortexApprovalOrchestratorService))
    private readonly proposalOrchestrator?: KeyCortexApprovalOrchestratorService,
    @Optional()
    @Inject(AuthorityMatrixService)
    private readonly authorityMatrix?: AuthorityMatrixService,
  ) {}

  /**
   * P206 (D-298 / D-71 / D-96): enforce per-`requestType` write scope on
   * `POST /businesses/:businessId/approvals`.
   *
   * A member may submit an approval request when they hold `operations:write`
   * OR the write scope for the request's domain module (`expenses:write` for
   * `expense`/`po`, `revenue:write` for `quote_discount`/`refund`,
   * `content:write` for `content_delivery`). Unknown request types fail closed
   * and require `operations:write`.
   */
  async assertMayCreateApprovalRequest(
    businessId: string,
    requesterId: string,
    requestType: string | undefined,
    userRole?: string,
  ): Promise<{ canDecide: boolean }> {
    if (userRole === 'SUPER_ADMIN') {
      return { canDecide: true };
    }

    const membership = await this.prisma.client.membership.findUnique({
      where: { userId_businessId: { userId: requesterId, businessId } },
      select: { role: true, permissionScopes: true },
    });
    if (!membership) {
      throw new ForbiddenException('Not a member of this business');
    }

    // D-140: evaluate canonical memberModuleLevel for every role (including
    // OWNER), so an unscoped OWNER (permissionScopes: null) resolves
    // operations:admin while an explicitly scoped OWNER is bound by its map.
    const hasWrite = (mod: string) => rankOf(memberModuleLevel(membership, mod)) >= LEVEL_RANK.write;
    const hasOpsWrite = hasWrite('operations');
    if (hasOpsWrite) {
      return { canDecide: true };
    }

    const normalizedType = typeof requestType === 'string' ? requestType.trim().toLowerCase() : '';
    const requiredModule = Object.prototype.hasOwnProperty.call(APPROVAL_CREATE_MODULE_BY_TYPE, normalizedType)
      ? APPROVAL_CREATE_MODULE_BY_TYPE[normalizedType]
      : 'operations';

    if (requiredModule !== 'operations' && hasWrite(requiredModule)) {
      return { canDecide: false };
    }

    throw new ForbiddenException(
      `Creating ${normalizedType || 'this'} approval requests requires ${requiredModule}:write or operations:write`,
    );
  }

  async createRequest(input: CreateApprovalRequestInput) {
    const normalizedRequesterId = typeof input.requesterId === 'string' ? input.requesterId.trim() : '';
    if (!normalizedRequesterId) {
      throw new BadRequestException('requesterId must be a non-empty string');
    }
    if (!input.steps || input.steps.length === 0) {
      throw new BadRequestException('At least one approval step is required');
    }

    const sortedSteps = [...input.steps]
      .map((s) => {
        const approverId = typeof s.approverId === 'string' ? s.approverId.trim() : '';
        if (!approverId) {
          throw new BadRequestException('Every approval step must specify a non-empty approverId');
        }
        if (isNonHumanApprovalActorId(approverId)) {
          throw new ForbiddenException(AI_APPROVER_REFUSAL_MESSAGE);
        }
        return { ...s, approverId };
      })
      .sort((a, b) => a.stepOrder - b.stepOrder);
    const seenOrders = new Set<number>();
    for (const s of sortedSteps) {
      if (seenOrders.has(s.stepOrder)) {
        throw new BadRequestException(`Duplicate stepOrder (${s.stepOrder}) in approval steps`);
      }
      seenOrders.add(s.stepOrder);
    }

    const requesterIsNonHuman =
      isNonHumanApprovalActorId(normalizedRequesterId) || input.payload?.filedByAi === true;

    const persistRequest = async (dbClient: ApprovalDbClient) => {
      let amount = this.extractAmount(input.payload);
      // E4 site 20: requests filed by an AI/system identity never auto-approve in any policy state.
      let canAutoApprove = !requesterIsNonHuman && input.allowAutoApprove !== false;
      let effectivePayload: Record<string, unknown> | null = input.payload ? { ...input.payload } : null;

      if (this.authorityMatrix) {
        if (effectivePayload && '_authorityAudit' in effectivePayload) {
          delete effectivePayload._authorityAudit;
        }
        if (typeof dbClient.$executeRaw === 'function') {
          await dbClient.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`authority_matrix:${input.businessId}`}))`;
        }
        const evaluation = await this.authorityMatrix.evaluateRequest(
          input.businessId,
          {
            requesterId: normalizedRequesterId,
            requestType: input.requestType,
            payload: effectivePayload ?? undefined,
            steps: sortedSteps,
          },
          dbClient as unknown as Parameters<AuthorityMatrixService['evaluateRequest']>[2],
        );
        // Universal fail-closed rules (AI approver, AI auto-approve, self-approval) apply
        // in EVERY policy state (unconfigured, DRAFT, CONFIRMED, ACTIVE).
        if (!evaluation.allowed) {
          throw new ForbiddenException({
            message: evaluation.violations.map((v) => v.message).join('; '),
            code: 'AUTHORITY_MATRIX_VIOLATION',
            violations: evaluation.violations,
            antiSplitting: evaluation.antiSplitting,
            reservedMatter: evaluation.reservedMatter,
          });
        }
        if (!evaluation.autoApproveAllowed) {
          canAutoApprove = false;
        }
        if (evaluation.policyEnabled) {
          amount = evaluation.amount ?? undefined;
          effectivePayload = {
            ...(effectivePayload ?? {}),
            _authorityAudit: {
              evaluatedAt: new Date().toISOString(),
              decisionId: evaluation.decisionId,
              policyState: evaluation.policyState,
              policyVersionId: evaluation.policyVersionId,
              policyVersionNumber: evaluation.policyVersionNumber,
              requiredApprovals: evaluation.requiredApprovals,
              autoApproveAllowed: evaluation.autoApproveAllowed,
              reasons: evaluation.reasons,
              antiSplitting: evaluation.antiSplitting,
              reservedMatter: evaluation.reservedMatter,
              recusedUserIds: evaluation.recusedUserIds,
            },
          };
        }
      } else if (sortedSteps.some((s) => s.approverId === normalizedRequesterId)) {
        throw new ForbiddenException(SELF_APPROVAL_REFUSAL_MESSAGE);
      }

      if (canAutoApprove && input.threshold !== undefined && amount !== undefined && amount <= input.threshold) {
        const request = await dbClient.approvalRequest.create({
          data: {
            businessId: input.businessId,
            requestType: input.requestType,
            requesterId: normalizedRequesterId,
            title: input.title,
            description: input.description,
            payload: effectivePayload !== null ? (effectivePayload as Prisma.InputJsonValue) : Prisma.JsonNull,
            threshold: input.threshold ?? null,
            status: 'approved',
            currentStep: sortedSteps.length,
            resolvedAt: new Date(),
            resolution: 'approved',
            steps: {
              create: sortedSteps.map((s) => ({
                stepOrder: s.stepOrder,
                approverId: s.approverId,
                status: 'approved',
                decidedAt: new Date(),
                decision: 'approved',
                comment: 'Auto-approved: under threshold',
              })),
            },
          },
          include: { steps: true },
        });
        return { request, autoApproved: true };
      }

      const initialStepOrder = sortedSteps[0].stepOrder;
      const request = await dbClient.approvalRequest.create({
        data: {
          businessId: input.businessId,
          requestType: input.requestType,
          requesterId: normalizedRequesterId,
          title: input.title,
          description: input.description,
          payload: effectivePayload !== null ? (effectivePayload as Prisma.InputJsonValue) : Prisma.JsonNull,
          threshold: input.threshold ?? null,
          status: 'pending',
          currentStep: initialStepOrder,
          steps: {
            create: sortedSteps.map((s) => ({
              stepOrder: s.stepOrder,
              approverId: s.approverId,
              status: 'pending',
            })),
          },
        },
        include: { steps: true },
      });
      return { request, autoApproved: false };
    };

    const { request, autoApproved } =
      this.authorityMatrix && typeof this.prisma.client.$transaction === 'function'
        ? await this.prisma.client.$transaction((tx) => persistRequest(tx))
        : await persistRequest(this.prisma.client);

    if (autoApproved) {
      this.emitEvent(input.businessId, 'approval.auto_approved', request);
      return request;
    }

    this.emitEvent(input.businessId, 'approval.created', request);

    await this.shadowMigrateToProposal(request, { ...input, requesterId: normalizedRequesterId });

    return request;
  }

  async decideStep(input: DecideStepInput) {
    const actorId = typeof input.approverId === 'string' ? input.approverId.trim() : '';
    if (isNonHumanApprovalActorId(actorId)) {
      throw new ForbiddenException(AI_APPROVER_REFUSAL_MESSAGE);
    }

    const request = await this.prisma.client.approvalRequest.findFirst({
      where: { id: input.approvalRequestId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });

    if (!request) throw new NotFoundException('Approval request not found');
    if (request.status !== 'pending') {
      throw new BadRequestException(`Request is already ${request.status}`);
    }

    const currentStep = request.steps.find(
      (s) => s.stepOrder === request.currentStep && (s.status === 'pending' || s.status === 'delegated'),
    );

    if (!currentStep) {
      throw new BadRequestException('No pending step found');
    }

    const isAuthorizedForStep =
      currentStep.status === 'delegated'
        ? currentStep.delegatedTo?.trim() === actorId
        : currentStep.approverId.trim() === actorId || currentStep.delegatedTo?.trim() === actorId;

    if (!actorId || !isAuthorizedForStep) {
      throw new BadRequestException('You are not authorized to decide this step');
    }

    if (request.requesterId && request.requesterId.trim() === actorId) {
      throw new ForbiddenException(SELF_APPROVAL_REFUSAL_MESSAGE);
    }

    if (this.authorityMatrix) {
      await this.authorityMatrix.assertStepDecisionAllowed(request, actorId, currentStep.stepOrder);
    }

    const nextStep = request.steps.find(
      (s) => s.stepOrder > request.currentStep && (s.status === 'pending' || s.status === 'delegated'),
    );

    await this.prisma.client.$transaction(async (tx) => {
      const stepData = {
        status: input.decision === 'approve' ? 'approved' : 'rejected',
        decision: input.decision,
        decidedAt: new Date(),
        comment: input.comment,
      };
      // Atomic CAS guard closes TOCTOU double-approval / concurrent approve+reject races.
      if (typeof tx.approvalStep.updateMany === 'function') {
        const claimed = await tx.approvalStep.updateMany({
          where: { id: currentStep.id, status: currentStep.status },
          data: stepData,
        });
        if (claimed.count !== 1) {
          throw new ConflictException('Approval step was already decided by a concurrent request');
        }
      } else {
        await tx.approvalStep.update({
          where: { id: currentStep.id },
          data: stepData,
        });
      }

      const requestData =
        input.decision === 'reject'
          ? {
              status: 'rejected',
              resolvedAt: new Date(),
              resolution: 'rejected',
            }
          : nextStep
            ? { currentStep: nextStep.stepOrder }
            : {
                status: 'approved',
                resolvedAt: new Date(),
                resolution: 'approved',
              };

      if (typeof tx.approvalRequest.updateMany === 'function') {
        const updatedReq = await tx.approvalRequest.updateMany({
          where: { id: request.id, status: 'pending', currentStep: request.currentStep },
          data: requestData,
        });
        if (updatedReq.count !== 1) {
          throw new ConflictException('Approval request state changed concurrently');
        }
      } else {
        await tx.approvalRequest.update({
          where: { id: request.id },
          data: requestData,
        });
      }
    });

    const updated = await this.prisma.client.approvalRequest.findUnique({
      where: { id: request.id },
      include: { steps: true },
    });

    this.emitEvent(request.businessId, `approval.step_${input.decision}d`, updated!);
    return updated;
  }

  async delegateStep(input: DelegateStepInput) {
    const request = await this.prisma.client.approvalRequest.findFirst({
      where: { id: input.approvalRequestId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });

    if (!request) throw new NotFoundException('Approval request not found');
    if (request.status !== 'pending') {
      throw new BadRequestException(`Request is already ${request.status}`);
    }

    const currentStep = request.steps.find(
      (s) => s.stepOrder === request.currentStep && s.status === 'pending',
    );

    if (!currentStep) throw new BadRequestException('No pending step found');
    const normalizedApproverId = typeof input.approverId === 'string' ? input.approverId.trim() : '';
    if (isNonHumanApprovalActorId(normalizedApproverId)) {
      throw new ForbiddenException(AI_APPROVER_REFUSAL_MESSAGE);
    }
    if (!normalizedApproverId || currentStep.approverId.trim() !== normalizedApproverId) {
      throw new BadRequestException('Only the assigned approver can delegate');
    }

    const normalizedDelegatedTo = typeof input.delegatedTo === 'string' ? input.delegatedTo.trim() : '';
    if (!normalizedDelegatedTo) {
      throw new BadRequestException('delegatedTo must be a non-empty user ID');
    }
    if (isNonHumanApprovalActorId(normalizedDelegatedTo)) {
      throw new ForbiddenException(AI_APPROVER_REFUSAL_MESSAGE);
    }
    if (request.requesterId && request.requesterId.trim() === normalizedDelegatedTo) {
      throw new ForbiddenException(SELF_APPROVAL_REFUSAL_MESSAGE);
    }

    if (this.authorityMatrix) {
      await this.authorityMatrix.assertDelegationAllowed(request, currentStep.stepOrder, normalizedDelegatedTo);
    }

    await this.prisma.client.approvalStep.update({
      where: { id: currentStep.id },
      data: {
        status: 'delegated',
        delegatedTo: normalizedDelegatedTo,
        comment: input.comment,
      },
    });

    const updated = await this.prisma.client.approvalRequest.findUnique({
      where: { id: request.id },
      include: { steps: true },
    });

    this.emitEvent(request.businessId, 'approval.delegated', updated!);
    return updated;
  }

  async cancelRequest(requestId: string, requesterId: string) {
    const request = await this.prisma.client.approvalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) throw new NotFoundException('Approval request not found');
    if (request.requesterId !== requesterId) {
      throw new BadRequestException('Only the requester can cancel');
    }
    if (request.status !== 'pending') {
      throw new BadRequestException(`Cannot cancel a ${request.status} request`);
    }

    const updated = await this.prisma.client.approvalRequest.update({
      where: { id: requestId },
      data: { status: 'cancelled', resolvedAt: new Date(), resolution: 'cancelled' },
      include: { steps: true },
    });

    this.emitEvent(request.businessId, 'approval.cancelled', updated);
    return updated;
  }

  async getById(requestId: string) {
    const request = await this.prisma.client.approvalRequest.findUnique({
      where: { id: requestId },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });

    if (!request) throw new NotFoundException('Approval request not found');
    return request;
  }

  async listForBusiness(
    businessId: string,
    options?: { status?: string; requestType?: string; limit?: number; offset?: number },
  ) {
    const where: Prisma.ApprovalRequestWhereInput = { businessId };
    if (options?.status) where.status = options.status;
    if (options?.requestType) where.requestType = options.requestType;

    const [items, total] = await Promise.all([
      this.prisma.client.approvalRequest.findMany({
        where,
        include: { steps: { orderBy: { stepOrder: 'asc' } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: options?.offset ?? 0,
        take: options?.limit ?? 50,
      }),
      this.prisma.client.approvalRequest.count({ where }),
    ]);

    return { items, total, offset: options?.offset ?? 0, limit: options?.limit ?? 50 };
  }

  async getPendingForUser(businessId: string, userId: string) {
    const normalizedUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!normalizedUserId) return [];

    const requests = await this.prisma.client.approvalRequest.findMany({
      where: {
        businessId,
        status: 'pending',
        steps: {
          some: {
            status: { in: ['pending', 'delegated'] },
            OR: [{ approverId: normalizedUserId }, { delegatedTo: normalizedUserId }],
          },
        },
      },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return requests.filter((req) => {
      const currentStep = req.steps.find((s) => s.stepOrder === req.currentStep);
      if (!currentStep) return false;
      if (currentStep.status === 'delegated') {
        return currentStep.delegatedTo?.trim() === normalizedUserId;
      }
      return (
        currentStep.status === 'pending' &&
        (currentStep.approverId.trim() === normalizedUserId ||
          currentStep.delegatedTo?.trim() === normalizedUserId)
      );
    });
  }

  async escalateRequest(requestId: string, reason?: string) {
    const request = await this.prisma.client.approvalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) throw new NotFoundException('Approval request not found');
    if (request.status !== 'pending') {
      throw new BadRequestException(`Cannot escalate a ${request.status} request`);
    }

    const updated = await this.prisma.client.approvalRequest.update({
      where: { id: requestId },
      data: { status: 'escalated', resolvedAt: new Date(), resolution: 'escalated' },
      include: { steps: true },
    });

    this.emitEvent(request.businessId, 'approval.escalated', updated, { reason });
    return updated;
  }

  async checkApprovalStatus(
    businessId: string,
    requestType: string,
    subjectKey: string,
    subjectValue: string,
  ) {
    const requests = await this.prisma.client.approvalRequest.findMany({
      where: {
        businessId,
        requestType,
        payload: { path: [subjectKey], equals: subjectValue },
      },
      select: { id: true, status: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    const pending = requests.find((r) => r.status === 'pending');
    const approved = requests.find((r) => r.status === 'approved');

    return {
      required: false,
      hasPending: !!pending,
      hasApproved: !!approved,
      requestId: pending?.id ?? approved?.id,
    };
  }

  private extractAmount(payload?: Record<string, unknown>): number | undefined {
    if (!payload) return undefined;
    const amount = payload.amount ?? payload.total ?? payload.value ?? payload.threshold;
    if (typeof amount === 'number') return amount;
    if (typeof amount === 'string') {
      const parsed = parseFloat(amount);
      if (!isNaN(parsed)) return parsed;
    }
    return undefined;
  }

  private emitEvent(
    businessId: string,
    eventType: string,
    request: Pick<ApprovalRequest, 'id' | 'requestType' | 'status' | 'title'>,
    extra?: Record<string, unknown>,
  ) {
    this.emitter.emit(eventType, {
      businessId,
      approvalRequestId: request.id,
      requestType: request.requestType,
      status: request.status,
      title: request.title,
      ...extra,
    });
  }

  /**
   * Shadow-migrate a legacy ApprovalRequest into a canonical KeyActionProposal.
   * This keeps the legacy table functional while ensuring every approval is
   * visible in the unified governance ledger.
   */
  private async shadowMigrateToProposal(
    request: ApprovalRequest,
    input: CreateApprovalRequestInput,
  ): Promise<void> {
    if (!this.proposalOrchestrator) return;

    try {
      const normalizedRequestType = typeof input.requestType === 'string' ? input.requestType.trim().toLowerCase() : '';
      const requestCarriesMoney =
        !NON_MONEY_APPROVAL_REQUEST_TYPES.has(normalizedRequestType) ||
        (input.threshold !== undefined && input.threshold !== null);
      const proposal = await this.proposalOrchestrator.propose({
        businessId: input.businessId,
        userId: input.requesterId,
        sourceType: 'HUMAN_WORKFLOW',
        sourceId: request.id,
        actionType: 'REQUEST_APPROVAL',
        title: input.title,
        description: input.description,
        summary: input.description,
        parameters: input.payload,
        affectedEntities: { requestType: input.requestType, steps: input.steps },
        carriesMoney: requestCarriesMoney,
      });

      await this.prisma.client.approvalRequest.update({
        where: { id: request.id },
        data: { migratedToProposalId: proposal.id },
      });

      request.migratedToProposalId = proposal.id;
    } catch (err: unknown) {
      this.logger.warn(
        `Shadow migration of ApprovalRequest ${request.id} to KeyActionProposal failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
