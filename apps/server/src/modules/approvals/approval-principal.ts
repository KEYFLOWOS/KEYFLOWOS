/**
 * LC-D23 / WP8 finding U1: who may decide an ApprovalRequest, and which requests
 * may ever be auto-approved.
 *
 * KEY and the server's own jobs act under fixed principal ids ('key_ai',
 * 'key_inbox_ai', 'key', 'system', ...), never a User id (User ids are cuids, no
 * underscore or colon). Such a principal may raise an approval request but never
 * decide one, be named as a step approver, or receive a delegated step.
 */
const NON_HUMAN_PRINCIPAL_IDS: ReadonlySet<string> = new Set([
  'key',
  'key_ai',
  'key_inbox_ai',
  'system',
  'ai',
  'agent',
  'automation',
  'scheduler',
  'cron',
]);

const NON_HUMAN_PRINCIPAL_PREFIXES: readonly string[] = [
  'key_',
  'key:',
  'key-',
  'system_',
  'system:',
  'agent_',
  'agent:',
  'ai_',
  'ai:',
  'bot_',
  'bot:',
  'automation_',
  'automation:',
];

export function isNonHumanPrincipalId(id: unknown): boolean {
  if (typeof id !== 'string') return true;
  const normalized = id.trim().toLowerCase();
  if (!normalized) return true;
  if (NON_HUMAN_PRINCIPAL_IDS.has(normalized)) return true;
  return NON_HUMAN_PRINCIPAL_PREFIXES.some((p) => normalized.startsWith(p));
}

/**
 * The only request types a threshold may ever auto-approve. Everything else
 * (money: expense, po, refund, general; quotes: quote_discount; HR: time_off;
 * and any type not listed here) needs a named human approver, as the dossiers
 * require. Fails closed: a new request type is not auto-approvable until added.
 */
export const AUTO_APPROVE_ELIGIBLE_REQUEST_TYPES: ReadonlySet<string> = new Set([
  'content_delivery',
  'task_completion',
  'evidence_verification',
]);

export function requestTypeRequiresNamedApprover(requestType: unknown): boolean {
  const normalized = typeof requestType === 'string' ? requestType.trim().toLowerCase() : '';
  return !AUTO_APPROVE_ELIGIBLE_REQUEST_TYPES.has(normalized);
}

/** A step written by decideStep records decision 'approve'; an auto-approval records 'approved'. */
type DecidedStep = { approverId: string; delegatedTo?: string | null; status: string; decision?: string | null };

/**
 * True only for an ApprovalRequest that a human approved: status 'approved',
 * and every step decided through decideStep ('approve') by a human principal
 * who is not the requester. An auto-approved request is not human-approved.
 */
export function isHumanApprovedRequest(request: {
  status: string;
  requesterId: string;
  steps?: DecidedStep[] | null;
}): boolean {
  if (request.status !== 'approved') return false;
  const steps = request.steps ?? [];
  if (steps.length === 0) return false;
  const requester = typeof request.requesterId === 'string' ? request.requesterId.trim() : '';
  return steps.every((s) => {
    if (s.status !== 'approved' || s.decision !== 'approve') return false;
    const decider = (s.delegatedTo?.trim() || s.approverId?.trim()) ?? '';
    return !isNonHumanPrincipalId(decider) && decider !== requester;
  });
}
