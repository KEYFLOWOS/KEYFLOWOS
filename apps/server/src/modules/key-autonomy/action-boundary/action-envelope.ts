import { createHash } from 'crypto';

/**
 * ActionEnvelope: the material parameters of one business action, built on the
 * server, canonical, frozen and bound to a fingerprint (KF-EXEC-ACTION-001).
 *
 * WHY IT EXISTS
 *
 * Before this, the arguments of a KEY action were a mutable object that crossed
 * the client boundary twice. The chat path returned them to the browser as a
 * "pending confirmation" and executed whatever the browser sent back; nothing
 * compared the two. An approval therefore approved a tool NAME, and the
 * parameters were whatever arrived last.
 *
 * The envelope is what control evidence binds to. A confirmation or approval
 * names a fingerprint, and the claim transaction recomputes the fingerprint
 * from the stored envelope before it writes anything. Change one material
 * parameter and the evidence no longer names this action.
 */

export const HELPDESK_CREATE_TICKET = 'helpdesk_create_ticket';

/**
 * The capabilities the boundary governs. One, by directive: adopting a second
 * family is separate, separately-released work.
 */
export const BOUNDARY_CAPABILITIES: readonly string[] = [HELPDESK_CREATE_TICKET];

export function isBoundaryCapability(name: string | null | undefined): boolean {
  return typeof name === 'string' && BOUNDARY_CAPABILITIES.includes(name);
}

export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const TICKET_SOURCES = ['MANUAL', 'EMAIL', 'PORTAL', 'WHATSAPP'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export type TicketSource = (typeof TICKET_SOURCES)[number];

/** What a KEY-created ticket has always been given: the column default. */
export const DEFAULT_TICKET_PRIORITY: TicketPriority = 'NORMAL';
export const DEFAULT_TICKET_SOURCE: TicketSource = 'MANUAL';

export interface HelpdeskCreateTicketMaterial {
  title: string;
  description: string | null;
  contactId: string | null;
  priority: TicketPriority;
  /**
   * The registry has always declared `source`, and the handler has always
   * dropped it, so every KEY-created ticket was MANUAL whatever the caller
   * said. It is resolved here and written with the ticket.
   */
  source: TicketSource;
}

/**
 * The fields the fingerprint covers, in a fixed order.
 *
 * Named one by one, not `Object.keys(material)`: a field that is material but
 * missing from this list can be changed after approval without invalidating
 * the approval, and a list is something a reviewer can read.
 */
export const HELPDESK_CREATE_TICKET_FINGERPRINT_FIELDS = [
  'title',
  'description',
  'contactId',
  'priority',
  'source',
] as const satisfies ReadonlyArray<keyof HelpdeskCreateTicketMaterial>;

export interface ActionEnvelope {
  /** Envelope format version. Bump when the canonical form changes. */
  v: 1;
  capability: string;
  capabilityVersion: number;
  businessId: string;
  material: HelpdeskCreateTicketMaterial;
}

export class ActionEnvelopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActionEnvelopeError';
  }
}

function optionalString(raw: unknown, field: string): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new ActionEnvelopeError(`Field "${field}" for ${HELPDESK_CREATE_TICKET} must be a string`);
  }
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

function enumValue<T extends string>(raw: unknown, field: string, allowed: readonly T[], fallback: T): T {
  if (raw === undefined || raw === null || raw === '') return fallback;
  // Rejected, never coerced: `priority: "urgent!"` is not URGENT, and guessing
  // would put a value in the envelope that nobody supplied.
  if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
    throw new ActionEnvelopeError(
      `Field "${field}" for ${HELPDESK_CREATE_TICKET} must be one of: ${allowed.join(', ')}`,
    );
  }
  return raw as T;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

/**
 * Build the envelope for helpdesk_create_ticket from untrusted arguments.
 *
 * Only the declared material fields are read. Anything else in `rawArgs` is
 * not carried: it cannot reach the ticket, so it is not material.
 */
export function buildHelpdeskCreateTicketEnvelope(input: {
  businessId: string;
  capabilityVersion: number;
  rawArgs: unknown;
}): ActionEnvelope {
  if (!input.businessId || typeof input.businessId !== 'string') {
    throw new ActionEnvelopeError('An action envelope needs a business');
  }
  const args =
    input.rawArgs && typeof input.rawArgs === 'object' && !Array.isArray(input.rawArgs)
      ? (input.rawArgs as Record<string, unknown>)
      : null;
  if (!args) throw new ActionEnvelopeError(`Arguments for ${HELPDESK_CREATE_TICKET} must be an object`);

  const title = optionalString(args.title, 'title');
  if (!title) throw new ActionEnvelopeError(`Missing required fields for ${HELPDESK_CREATE_TICKET}: title`);

  return deepFreeze({
    v: 1,
    capability: HELPDESK_CREATE_TICKET,
    capabilityVersion: input.capabilityVersion,
    businessId: input.businessId,
    material: {
      title,
      description: optionalString(args.description, 'description'),
      contactId: optionalString(args.contactId, 'contactId'),
      priority: enumValue(args.priority, 'priority', TICKET_PRIORITIES, DEFAULT_TICKET_PRIORITY),
      source: enumValue(args.source, 'source', TICKET_SOURCES, DEFAULT_TICKET_SOURCE),
    },
  } satisfies ActionEnvelope);
}

/**
 * Read an envelope back from storage. A stored envelope is data like any
 * other: it is re-validated through the same builder, so a row edited into a
 * shape the builder would refuse is refused here too.
 */
export function parseStoredEnvelope(stored: unknown): ActionEnvelope {
  const row = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : null;
  if (!row || row.v !== 1 || row.capability !== HELPDESK_CREATE_TICKET) {
    throw new ActionEnvelopeError('Stored action envelope is not a helpdesk_create_ticket envelope');
  }
  if (typeof row.capabilityVersion !== 'number' || typeof row.businessId !== 'string') {
    throw new ActionEnvelopeError('Stored action envelope has no capability version or business');
  }
  const rebuilt = buildHelpdeskCreateTicketEnvelope({
    businessId: row.businessId,
    capabilityVersion: row.capabilityVersion,
    rawArgs: row.material,
  });
  return rebuilt;
}

/** Deterministic JSON: object keys sorted, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

/**
 * sha256 over the canonical envelope: format version, capability identity and
 * version, tenant, and every material field.
 */
export function fingerprintEnvelope(envelope: ActionEnvelope): string {
  const material: Record<string, unknown> = {};
  for (const field of HELPDESK_CREATE_TICKET_FINGERPRINT_FIELDS) {
    material[field] = envelope.material[field];
  }
  return createHash('sha256')
    .update(
      canonicalJson({
        v: envelope.v,
        capability: envelope.capability,
        capabilityVersion: envelope.capabilityVersion,
        businessId: envelope.businessId,
        material,
      }),
    )
    .digest('hex');
}

export interface GovernedEffectDescriptor {
  readonly name: GovernedEffectCapabilityName;
  readonly version: number;
  readonly ownerModule: string;
  readonly riskTier: 1 | 2 | 3 | 4;
  readonly requiresHumanApproval: boolean;
  readonly standingApproval?: boolean;
  readonly fingerprintFields: readonly string[];
}

export const GOVERNED_EFFECT_CAPABILITIES = {
  phone_voice_outbound_call: {
    name: 'phone_voice_outbound_call',
    version: 1,
    ownerModule: 'crm',
    riskTier: 3,
    requiresHumanApproval: true,
    fingerprintFields: ['to', 'purpose'],
  },
  proactive_delegation_action: {
    name: 'proactive_delegation_action',
    version: 1,
    ownerModule: 'automations',
    riskTier: 2,
    requiresHumanApproval: true,
    standingApproval: true,
    fingerprintFields: ['loopType', 'actionKind', 'targetId', 'configHash'],
  },
  proactive_momentum_sweep: {
    name: 'proactive_momentum_sweep',
    version: 1,
    ownerModule: 'crm',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['dateKey'],
  },
  proactive_watcher_emit: {
    name: 'proactive_watcher_emit',
    version: 1,
    ownerModule: 'ai',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['watcher', 'eventType', 'entityId'],
  },
  proactive_digest_delivery: {
    name: 'proactive_digest_delivery',
    version: 1,
    ownerModule: 'crm',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['digestType', 'periodLabel', 'recipientCount'],
  },
  pro_auto_monitor_write: {
    name: 'pro_auto_monitor_write',
    version: 1,
    ownerModule: 'ai',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['toolName', 'category'],
  },
  drive_intake_execute_plan: {
    name: 'drive_intake_execute_plan',
    version: 1,
    ownerModule: 'revenue',
    riskTier: 3,
    requiresHumanApproval: true,
    fingerprintFields: ['intakeFileId', 'actionCount'],
  },
  drive_intake_stage_pending_payment: {
    name: 'drive_intake_stage_pending_payment',
    version: 1,
    ownerModule: 'revenue',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['intakeFileId', 'actionCount'],
  },
  message_intake_execute_plan: {
    name: 'message_intake_execute_plan',
    version: 1,
    ownerModule: 'crm',
    riskTier: 2,
    requiresHumanApproval: true,
    fingerprintFields: ['intakeId', 'actionCount'],
  },
  ingestion_message_execute: {
    name: 'ingestion_message_execute',
    version: 1,
    ownerModule: 'operations',
    riskTier: 2,
    requiresHumanApproval: true,
    fingerprintFields: ['itemId', 'actionCount'],
  },
  commerce_quote_followup: {
    name: 'commerce_quote_followup',
    version: 1,
    ownerModule: 'revenue',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['quoteId'],
  },
  knowledge_source_approve: {
    name: 'knowledge_source_approve',
    version: 1,
    ownerModule: 'ai',
    riskTier: 2,
    requiresHumanApproval: false,
    fingerprintFields: ['sourceId'],
  },
  key_cortex_notification: {
    name: 'key_cortex_notification',
    version: 1,
    ownerModule: 'operations',
    riskTier: 1,
    requiresHumanApproval: false,
    fingerprintFields: ['kind', 'title'],
  },
} as const;

export type GovernedEffectCapabilityName = keyof typeof GOVERNED_EFFECT_CAPABILITIES;

export function isGovernedEffectCapability(name: string | null | undefined): name is GovernedEffectCapabilityName {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(GOVERNED_EFFECT_CAPABILITIES, name);
}

/**
 * Canonical IA-012 (C4) stage-only pending-payment predicate shared across
 * DriveIntakeOrchestrator and IngestionOrchestrator: true iff `actions` is a
 * non-empty array whose every element is a `record_payment` action (which only
 * stages a pending payment record for human verification rather than executing
 * an irreversible side effect).
 */
export function isStageOnlyPendingPaymentPlan(actions: unknown): boolean {
  if (!Array.isArray(actions) || actions.length === 0) return false;
  return actions.every(
    (a) => Boolean(a) && typeof a === 'object' && (a as { type?: unknown }).type === 'record_payment',
  );
}

const SAFE_BOUNDARY_REFUSAL_MESSAGES: Readonly<Record<string, string>> = {
  CAPABILITY_UNKNOWN: 'Action capability is not recognized',
  UNKNOWN_CAPABILITY: 'Action capability is not recognized',
  UNTRUSTED_TENANT_BINDING: 'Action surface is not permitted',
  KILL_SWITCH_ACTIVE: 'Automated KEY actions are halted for this business',
  PRINCIPAL_NOT_AUTHORIZED: 'You are not authorized to perform or approve this action',
  AUTONOMY_DENIED: 'Action is denied by business autonomy policy',
  OUTBOUND_PINNED_OFF_V1: 'KEY outbound sends are disabled in v1',
  ACTION_NOT_FOUND: 'Governed action proposal was not found',
  ACTION_NOT_EXECUTABLE: 'Action is not in an executable state',
  ACTION_ALREADY_RESOLVED: 'Action has already been executed or resolved',
  APPROVAL_REQUIRED: 'Explicit approval is required before this action can run',
  CONTROL_EVIDENCE_REQUIRED: 'Explicit confirmation or approval is required before this action can run',
  ACTION_ARGUMENTS_MISMATCH: 'Action arguments do not match the approved proposal',
  CONTROL_EVIDENCE_EXPIRED: 'Approval evidence has expired and must be re-approved',
  ENVELOPE_MUTATED: 'Stored action parameters are invalid',
  EXECUTION_FAILED: 'Governed action execution failed',
  KEY_DISABLED: 'KEY features are disabled on this server',
};

// IA-012 R7 (R6A-S9 / R6A-C5): match internal entity IDs (prefixed ids, Prisma CUIDs,
// UUIDs, and business/principal id interpolations) without destroying legitimate ID-free
// refusal messages such as "Approver no longer holds tier 3 authority" or
// "Principal is not an active member of this business".
const RAW_BOUNDARY_ID_DIAGNOSTIC_RE =
  /\b(?:usr|user|biz|business|mem|org)_[A-Za-z0-9_-]+|\bc[a-z0-9]{20,32}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|(?:for|of|in)\s+business\s+(?!settings\b|autonomy\b|policy\b)[A-Za-z0-9_-]{6,}/i;

/**
 * Fixed, ID-free refusal message for HTTP 403 boundary responses (IA-012 S8).
 * Never echoes principal IDs, business IDs, or internal diagnostics to callers.
 */
export function safeBoundaryRefusalMessage(code: string): string {
  return SAFE_BOUNDARY_REFUSAL_MESSAGES[code] ?? 'Action is not cleared by the governance boundary';
}

/**
 * Sanitizes an ActionNotClearedError message at construction (IA-012 R6/R7 S8):
 * any raw diagnostic carrying internal user/business/member IDs, Prisma CUIDs,
 * or UUIDs is replaced with the fixed ID-free refusal message while preserving
 * safe informative user-facing refusals.
 */
export function sanitizeActionNotClearedMessage(code: string, message: string): string {
  if (!message || RAW_BOUNDARY_ID_DIAGNOSTIC_RE.test(message)) {
    return safeBoundaryRefusalMessage(code);
  }
  return message;
}

/**
 * IA-012 N1/F5 (matching D-263): returns true ONLY when the thrown error (or a
 * cause in its chain up to depth 5) explicitly carries boolean `effectNotApplied: true`,
 * proving no external dispatch or partial side effect occurred before throwing.
 */
export function hasEffectNotApplied(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; depth < 5 && cur && typeof cur === 'object'; depth++) {
    if ((cur as { effectNotApplied?: unknown }).effectNotApplied === true) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** Marks an Error as safe for bounded retry because no external effect was applied. */
export function markEffectNotApplied<T extends Error>(err: T): T & { effectNotApplied: true } {
  return Object.assign(err, { effectNotApplied: true as const });
}

/**
 * Safe fixed summary persisted to `KeyActionProposal.outcomeEvidence.error`
 * when a governed effect throws (IA-012 N1/F5). Never persists raw provider
 * response bodies, URLs, tokens, or stack diagnostics.
 */
export function safeEffectFailureSummary(err: unknown): string {
  if (hasEffectNotApplied(err)) {
    return 'Governed effect failed prior to external dispatch';
  }
  const status =
    err && typeof err === 'object' && typeof (err as { getStatus?: unknown }).getStatus === 'function'
      ? Number((err as { getStatus: () => unknown }).getStatus())
      : null;
  if (status !== null && Number.isInteger(status) && status >= 400 && status <= 599) {
    return `Governed effect failed (HTTP ${status})`;
  }
  return 'Governed effect execution failed';
}

export interface GovernedEffectEnvelope {
  v: 1;
  capability: GovernedEffectCapabilityName;
  capabilityVersion: number;
  businessId: string;
  material: Record<string, unknown>;
}

export function buildGovernedEffectEnvelope(input: {
  businessId: string;
  capability: GovernedEffectCapabilityName;
  rawArgs: Record<string, unknown>;
}): GovernedEffectEnvelope {
  if (!input.businessId || typeof input.businessId !== 'string') {
    throw new ActionEnvelopeError('A governed effect envelope needs a business');
  }
  const descriptor = GOVERNED_EFFECT_CAPABILITIES[input.capability];
  if (!descriptor) {
    throw new ActionEnvelopeError(`Unknown governed effect capability: ${String(input.capability)}`);
  }
  const material: Record<string, unknown> = {};
  for (const field of descriptor.fingerprintFields) {
    const val = input.rawArgs[field];
    material[field] = val === undefined ? null : val;
  }
  if (input.capability === 'proactive_delegation_action') {
    if (typeof material.configHash !== 'string' || material.configHash.trim().length === 0) {
      throw new ActionEnvelopeError(
        'proactive_delegation_action requires a non-empty configHash',
      );
    }
  }
  return deepFreeze({
    v: 1,
    capability: input.capability,
    capabilityVersion: descriptor.version,
    businessId: input.businessId,
    material,
  });
}

export function fingerprintGovernedEffectEnvelope(envelope: GovernedEffectEnvelope): string {
  return createHash('sha256')
    .update(
      canonicalJson({
        v: envelope.v,
        capability: envelope.capability,
        capabilityVersion: envelope.capabilityVersion,
        businessId: envelope.businessId,
        material: envelope.material,
      }),
    )
    .digest('hex');
}


