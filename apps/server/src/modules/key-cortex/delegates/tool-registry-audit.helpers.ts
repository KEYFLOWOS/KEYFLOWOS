import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { AsyncLocalStorage } from 'node:async_hooks';
import { Optional } from '@nestjs/common';
import { getTenantContext } from '../../../core/tenant/tenant-context';
import { KeyAutonomySafetyService } from '../../key-autonomy/key-autonomy-safety.service';

export interface KeyCortexToolContext {
  businessId: string;
  userId?: string;
  sessionId?: string;
  commandId?: string;
  autonomyLevel?: number;
  correlationId?: string;
  /** The approval proposal this call executes, when it executes one: named on its CortexActionLog row. */
  proposalId?: string;
  /**
   * W10-CORTEX-CHAT-SCOPE (review SEC-W9KCA-3, CR-W9KCA-2): the member a call with no acting user
   * runs for (a plan's member, an on-behalf-of member), named on its CortexActionLog row ONLY. It is
   * never the acting user: the business-event ledger keeps recording the call as KEY's own ('ai',
   * SEC-W9KCA-4), the call's fingerprint and the organ's acting user stay ctx.userId, and no
   * permission is decided from it. ctx.userId, when set, wins.
   */
  auditUserId?: string;
  idempotencyKey?: string;
  sagaId?: string;
  /**
   * Set ONLY when a human has already approved this exact action.
   *
   * checkRisk answers "may KEY do this on its own?" — a question an approved
   * proposal has already answered with human authority, so it is skipped here.
   * Without this, a tier-3 tool could never execute at all: checkRisk refuses
   * tier 3 at EVERY autonomy level, so approving a proposal sent it back
   * through the same gate, which refused it and filed another proposal. An
   * infinite approval loop, and the user never got the action they authorised.
   *
   * It does NOT bypass KeyAutonomySafetyService. The kill switch, the daily
   * action cap and the spend cap still apply — an operator killing autonomy
   * must outrank an approval granted five minutes earlier.
   */
  preApproved?: boolean;
}


export interface KeyCortexToolCompensation {
  action: string;
  payload: Record<string, unknown>;
}


export interface KeyCortexToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  costTtd?: number;
  requiresApproval?: boolean;
  /**
   * The handler did not attempt the tool: something in front of it refused
   * the call or sent it for approval. Not an execution, so the registry does
   * not score it, count it against limits or cache it as an outcome.
   */
  notExecuted?: boolean;
}


export interface KeyCortexToolDefinition {
  /** Fully-qualified tool name, e.g. "cortex.create_task" or "inbox.send_reply" */
  name: string;
  /** Organ/module that owns this tool */
  module: string;
  /** Human-readable description for the AI */
  description: string;
  /** JSON Schema parameters object */
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
  /** Risk tier: 1=low, 2=medium, 3=high, 4=critical */
  riskTier: 1 | 2 | 3 | 4;
  /** Whether this tool requires explicit user approval before execution */
  requiresApproval: boolean;
  /** Optional tags for grouping/role filtering */
  tags?: string[];
  /** Optional compensation action for rollback */
  compensation?: KeyCortexToolCompensation;
  /** Handler that performs the actual work */
  handler: (
    ctx: KeyCortexToolContext,
    input: Record<string, unknown>,
  ) => Promise<KeyCortexToolResult>;
}


export interface KeyCortexToolMetadata {
  name: string;
  module: string;
  description: string;
  parameters: KeyCortexToolDefinition['parameters'];
  riskTier: KeyCortexToolDefinition['riskTier'];
  requiresApproval: boolean;
  tags?: string[];
}


/**
 * The idempotency claim an execute() call holds (check() answered it 'new'):
 * complete(), fail() and release() name it, so only this call settles or
 * frees the key (V1-19b, SEC-V19-1).
 */
export interface OpenClaim {
  businessId: string;
  idempotencyKey: string;
  requestHash: string;
  claimId?: string;
}


/**
 * What the idempotency gate answered a call it did not let run: a replay of a
 * settled key, or a refusal (held by another call, claimed for another
 * request, or a request with no fingerprint). Recorded on its audit event.
 */
export type IdempotencyGateAnswer = 'replayed' | 'pending' | 'conflict' | 'unfingerprintable';


export interface KeyCortexToolScore {
  successRate: number;
  avgDurationMs: number;
  totalUses: number;
}


// ---------------------------------------------------------------------------
// What a CortexActionLog row may hold of a call (V1-19c review, SEC-V19c-1)
// ---------------------------------------------------------------------------

/**
 * The longest answer a row stores whole, and the preview kept of a longer one:
 * the bound AiExecutionLogService.sanitizePayload puts on its copy of the same
 * answer, in the same { _truncated, _size, _preview } form. These rows are read
 * into prompts (UnifiedMemoryRetrievalService), so an unbounded answer is
 * stored, and read, whole on every execution.
 */
export const AUDIT_STORED_WHOLE_MAX = 5000;

export const AUDIT_PREVIEW_CHARS = 500;

/** What stands, in a stored answer or error, where a value of the call's input was. */
export const AUDIT_INPUT_REDACTION = '[redacted:input]';

/** An input value at least this long is also taken out of a longer text that quotes it. */
export const AUDIT_INPUT_QUOTE_MIN = 6;

/**
 * An input key that names a record (id, contactId, thread_id, contactIds): its
 * values are references, not personal data, and the audit row needs them to
 * say what the call acted on. They are not taken out.
 */
export const AUDIT_ID_KEY = /(^id$|Id$|_id$|Ids$|_ids$)/;


/** The string values of a call's input, longest first, minus the record references. */
export function auditInputValues(input: unknown): string[] {
  const values = new Set<string>();
  const walk = (value: unknown, key: string | undefined, depth: number): void => {
    if (depth > 10 || values.size >= 500) return;
    if (typeof value === 'string') {
      if (value.trim().length > 0 && !(key && AUDIT_ID_KEY.test(key))) values.add(value);
    } else if (Array.isArray(value)) {
      for (const item of value) walk(item, key, depth + 1);
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, k, depth + 1);
    }
  };
  walk(input, undefined, 0);
  // Longest first: a value inside another is not taken out before the one that holds it.
  return [...values].sort((a, b) => b.length - a.length);
}


/** A text with every input value taken out: equal to one, or quoting one long enough to be personal data. */
export function redactAuditText(text: string, inputValues: string[]): string {
  let out = text;
  for (const value of inputValues) {
    if (out === value) return AUDIT_INPUT_REDACTION;
    if (value.length >= AUDIT_INPUT_QUOTE_MIN && out.includes(value)) out = out.split(value).join(AUDIT_INPUT_REDACTION);
  }
  return out;
}


export function redactAuditValue(value: unknown, inputValues: string[]): unknown {
  if (typeof value === 'string') return redactAuditText(value, inputValues);
  if (Array.isArray(value)) return value.map((item) => redactAuditValue(item, inputValues));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, redactAuditValue(v, inputValues)]),
    );
  }
  return value;
}


/**
 * A tool's answer as a CortexActionLog `result` text (V1-19c): JSON, with every
 * value of the call's input taken out (an answer can echo its input, such as a
 * create tool answering with the record it made, and the input is never stored
 * on the row), bounded as AiExecutionLog bounds its copy. Null when the answer
 * is empty or has no JSON form (a cycle, a BigInt): an unserializable answer
 * must not cost the execution its audit row. Only the stored copy changes; the
 * caller's answer is not touched.
 */
export function auditResultText(data: unknown, input: unknown): string | null {
  if (data === undefined || data === null) return null;
  let plain: unknown;
  try {
    const json = JSON.stringify(data);
    if (json === undefined) return null;
    plain = JSON.parse(json);
  } catch (__nfErr) { __kfNfLogger.warn(`[key-cortex-tool-registry.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
  const text = JSON.stringify(redactAuditValue(plain, auditInputValues(input)));
  if (text.length <= AUDIT_STORED_WHOLE_MAX) return text;
  return JSON.stringify({ _truncated: true, _size: text.length, _preview: text.slice(0, AUDIT_PREVIEW_CHARS) });
}


/** A tool's error as a CortexActionLog `error` text (V1-19c): input values taken out, bounded. */
export function auditErrorText(error: string | null | undefined, input: unknown): string | null {
  if (error === undefined || error === null) return null;
  const text = redactAuditText(String(error), auditInputValues(input));
  return text.length <= AUDIT_STORED_WHOLE_MAX
    ? text
    : `${text.slice(0, AUDIT_STORED_WHOLE_MAX)}... [${text.length} characters]`;
}


/**
 * How many times a call that filed an approval proposal tries to settle its
 * idempotency key with it, and the pause before each retry (times the attempt
 * number). W10-CLAIM-LEASE review, CR-CL-1: see settleWithProposal().
 */
export const PROPOSAL_SETTLE_ATTEMPTS = 3;

export const PROPOSAL_SETTLE_BACKOFF_MS = 100;


/**
 * The actor named on a call's CortexActionLog row (V1-19c review, SEC-V19c-2):
 * the one its caller names, else the authenticated member of the request the
 * call runs in, when the TenantInterceptor verified that request's tenant as
 * the call's business. Callers that pass no actor (the chat's bridged organ
 * tools, cortex.execute_tool) otherwise audited a member's action with nobody
 * named. Attribution only: no permission is decided from it. A call outside a
 * request (a job, a queue worker) names nobody, unless its caller names an
 * audit-only actor or it runs inside another registry call that names one
 * (W10-CORTEX-CHAT-SCOPE, below).
 */
export function auditActor(ctx: KeyCortexToolContext): string | null {
  if (ctx.userId) return ctx.userId;
  // W10-CORTEX-CHAT-SCOPE (SEC-W9KCA-3, CR-W9KCA-2): the caller's audit-only actor, else the actor of
  // the registry call this one runs inside (a KEY-cortex turn's bridged organ call), both on this row
  // alone. Then the request's member, as before.
  if (ctx.auditUserId) return ctx.auditUserId;
  const enclosing = enclosingCallFor(ctx);
  if (enclosing?.actor) return enclosing.actor;
  const request = getTenantContext();
  return request?.userId && request.businessId === ctx.businessId ? request.userId : null;
}


/**
 * W10-CORTEX-CHAT-SCOPE (review CR-W9KCA-3, SEC-W9KCA-3): the registry call whose handler is running,
 * as its audit row names it. A KEY-cortex turn's bridged flow tool runs its organ tool through the
 * flow dispatcher (KeyCortexEfferentBridgeService -> FlowOrchestratorService.executeBridgedCortexTool
 * -> execute()), which hands the organ call no actor and no command id (it is no principal, and must
 * not become the organ's acting user: SEC-W9KCA-4), so its row named nobody outside a request. The
 * organ call's row now names the enclosing call's actor, and its command id when the organ call is on
 * the same correlation (the bridge carries the turn's session and correlation). Audit row only.
 */
export interface EnclosingToolCall {
  businessId: string;
  actor: string | null;
  commandId: string | null;
  correlationId: string | null;
}


export const enclosingToolCall = new AsyncLocalStorage<EnclosingToolCall>();


/** The registry call `ctx`'s call runs inside, when it is one for the same business. */
export function enclosingCallFor(ctx: KeyCortexToolContext): EnclosingToolCall | undefined {
  const enclosing = enclosingToolCall.getStore();
  return enclosing && enclosing.businessId === ctx.businessId ? enclosing : undefined;
}


/** The command id named on a call's CortexActionLog row: its own, else its enclosing call's on the same correlation. */
export function auditCommandId(ctx: KeyCortexToolContext): string | null {
  if (ctx.commandId) return ctx.commandId;
  const enclosing = enclosingCallFor(ctx);
  return enclosing?.commandId && ctx.correlationId && enclosing.correlationId === ctx.correlationId
    ? enclosing.commandId
    : null;
}
