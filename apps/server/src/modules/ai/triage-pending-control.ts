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
}): TriagePendingControl {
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
  let lookupFailed = false;

  // 1) Legacy server-bound flow confirmations (no pre-filter take limit so unrelated
  //    members' newer rows cannot push this viewer's active confirmation out of scope).
  //    Authenticated turns require requester matching so coinciding client `sessionId`
  //    aliases cannot leak another member's pending control; memberless turns match
  //    only unattributed rows.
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
        const matches = userId
          ? bound.requestedBy === userId
          : !bound.requestedBy && (sessionId ? bound.sessionId === sessionId : true);
        if (matches) {
          foundConfirmation = true;
          break;
        }
      }
    }
  } catch (err: unknown) {
    lookupFailed = true;
    logger.warn(
      `[triage] pending confirmation lookup failed (failing safe): ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 2) Action-boundary pending proposals (tenant + requester scoped on authenticated
  //    turns; separate unattributed fallback on memberless turns). Never filter on
  //    `evidenceExpiresAt` because that field expires prior evidence, not a PENDING proposal.
  try {
    const proposals = prisma?.client?.keyActionProposal;
    if (proposals && typeof proposals.findMany === 'function') {
      const scopeWhere: Record<string, unknown> = userId
        ? { OR: [{ requestedBy: userId }, { userId }] }
        : { requestedBy: null, userId: null, ...(sessionId ? { sessionId } : {}) };
      const rows = await proposals.findMany({
        where: {
          businessId,
          status: { in: ['PENDING', 'pending'] },
          ...scopeWhere,
        },
        orderBy: { createdAt: 'desc' },
        select: {
          controlRequirement: true,
          requiresApproval: true,
        },
      });
      for (const row of rows) {
        const ctrl = classifyBoundaryProposal(row);
        if (ctrl === 'APPROVAL') return 'APPROVAL';
        if (ctrl === 'CONFIRMATION') foundConfirmation = true;
      }
    }
  } catch (err: unknown) {
    lookupFailed = true;
    logger.warn(
      `[triage] pending boundary proposal lookup failed (failing safe): ${err instanceof Error ? err.message : String(err)}`,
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
          ...(userId ? { OR: [{ userId }, { userId: null }] } : { userId: null }),
        },
        select: { id: true },
      });
      if (pendingApproval) return 'APPROVAL';
    }
  } catch (err: unknown) {
    lookupFailed = true;
    logger.warn(
      `[triage] pending approval lookup failed (failing safe): ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Conservative fail-safe: if any pending-state lookup failed and no explicit APPROVAL was
  // found, suppress reflex rather than treating unreadable state as proof of no pending control.
  return foundConfirmation || lookupFailed ? 'CONFIRMATION' : 'NONE';
}
