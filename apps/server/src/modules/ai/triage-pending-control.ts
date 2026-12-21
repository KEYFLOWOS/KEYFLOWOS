import type { Logger } from '@nestjs/common';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { TriagePendingControl } from '../key-cortex/cognitive-triage.service';

export interface BoundConfirmationSummary {
  expiresAt: string;
  sessionId?: string | null;
  requestedBy?: string | null;
}

export interface ResolveTriagePendingControlParams {
  prisma: PrismaService | undefined;
  logger: Pick<Logger, 'warn'>;
  businessId: string;
  sessionId: string | undefined;
  userId: string | undefined;
  pendingConfirmation?: { toolCallId?: string; confirmationId?: string };
  confirmationKeyPrefix: string;
  confirmationTtlMs: number;
  readBoundConfirmation: (value: unknown) => { bound: BoundConfirmationSummary } | null;
}

function classifyBoundaryProposal(row: {
  controlRequirement?: unknown;
  requiresApproval?: boolean | null;
  evidenceExpiresAt?: Date | string | null;
}, nowMs: number): TriagePendingControl {
  if (row.evidenceExpiresAt) {
    const expMs = row.evidenceExpiresAt instanceof Date
      ? row.evidenceExpiresAt.getTime()
      : Date.parse(String(row.evidenceExpiresAt));
    if (Number.isFinite(expMs) && expMs <= nowMs) return 'NONE';
  }
  const req = row.controlRequirement && typeof row.controlRequirement === 'object'
    ? (row.controlRequirement as { kind?: unknown })
    : null;
  const kind = typeof req?.kind === 'string' ? req.kind.toUpperCase() : null;
  if (kind === 'NONE' || kind === 'DENY') return 'NONE';
  if (kind === 'PRINCIPAL_CONFIRMATION') return 'CONFIRMATION';
  if (kind === 'HUMAN_APPROVAL' || kind === 'DUAL_CONTROL') return 'APPROVAL';
  return row.requiresApproval === false ? 'NONE' : 'APPROVAL';
}

/**
 * RR-TRIAGE-RISK-FLOOR: resolves whether this turn has an outstanding server-bound
 * quick confirmation, boundary-adopted pending proposal, or formal approval item in
 * trusted server state (never trusting caller-forged transcript entries) so bare
 * follow-ups like "thanks" never take the tool-less reflex path while a control is pending.
 */
export async function resolveTriagePendingControl(
  params: ResolveTriagePendingControlParams,
): Promise<TriagePendingControl> {
  const {
    prisma,
    logger,
    businessId,
    sessionId,
    userId,
    pendingConfirmation,
    confirmationKeyPrefix,
    confirmationTtlMs,
    readBoundConfirmation,
  } = params;

  if (pendingConfirmation) return 'CONFIRMATION';
  const nowMs = Date.now();
  let foundConfirmation = false;

  // 1) Legacy server-bound flow confirmations (no pre-filter take limit so unrelated
  //    members' newer rows cannot push this viewer's active confirmation out of scope).
  try {
    const idemp = prisma?.client?.idempotencyKey;
    if (idemp && typeof idemp.findMany === 'function') {
      const rows = await idemp.findMany({
        where: {
          businessId,
          status: 'pending',
          idempotencyKey: { startsWith: confirmationKeyPrefix },
          createdAt: { gt: new Date(nowMs - confirmationTtlMs) },
        },
        orderBy: { createdAt: 'desc' },
        select: { response: true },
      });
      for (const row of rows) {
        const bound = readBoundConfirmation(row.response)?.bound;
        if (!bound) continue;
        if (Date.parse(bound.expiresAt) <= nowMs) continue;
        const matchesSession = Boolean(sessionId && bound.sessionId === sessionId);
        const matchesUser = Boolean(userId && bound.requestedBy === userId);
        if (matchesSession || matchesUser || (!sessionId && !userId)) {
          foundConfirmation = true;
          break;
        }
      }
    }
  } catch (err: unknown) {
    logger.warn(
      `[triage] pending confirmation lookup skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 2) Action-boundary pending proposals (tenant + requester/session scoped).
  try {
    const proposals = prisma?.client?.keyActionProposal;
    if (proposals && typeof proposals.findMany === 'function') {
      const scopeOr: Array<Record<string, unknown>> = [];
      if (userId) {
        scopeOr.push({ requestedBy: userId }, { userId });
      }
      if (sessionId) {
        scopeOr.push({ sessionId });
      }
      const rows = await proposals.findMany({
        where: {
          businessId,
          status: { in: ['PENDING', 'pending'] },
          ...(scopeOr.length > 0 ? { OR: scopeOr } : {}),
        },
        orderBy: { createdAt: 'desc' },
        select: {
          controlRequirement: true,
          requiresApproval: true,
          evidenceExpiresAt: true,
        },
      });
      for (const row of rows) {
        const ctrl = classifyBoundaryProposal(row, nowMs);
        if (ctrl === 'APPROVAL') return 'APPROVAL';
        if (ctrl === 'CONFIRMATION') foundConfirmation = true;
      }
    }
  } catch (err: unknown) {
    logger.warn(
      `[triage] pending boundary proposal lookup skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 3) Legacy formal approval items (match requester's items plus legacy unattributed
  //    items with userId: null so pre-existing rows fail safe without leaking other members' rows).
  try {
    const approvals = prisma?.client?.aiApprovalItem;
    if (approvals && typeof approvals.findFirst === 'function') {
      const pendingApproval = await approvals.findFirst({
        where: {
          businessId,
          status: { in: ['pending', 'PENDING'] },
          ...(userId ? { OR: [{ userId }, { userId: null }] } : {}),
        },
        select: { id: true },
      });
      if (pendingApproval) return 'APPROVAL';
    }
  } catch (err: unknown) {
    logger.warn(
      `[triage] pending approval lookup skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return foundConfirmation ? 'CONFIRMATION' : 'NONE';
}
