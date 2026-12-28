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
export const COMMERCE_SEND_INVOICE = 'commerce_send_invoice';

/**
 * The capabilities the boundary governs (LC-D53a / EG-020 / KF-EXEC-ACTION-001).
 * Expanded in domain-batched waves from helpdesk_create_ticket to all mutating
 * FLOW_TOOLS so every mutating capability builds a canonical frozen envelope,
 * binds control evidence to its SHA-256 fingerprint, enforces D-336 ethics gates,
 * and claims execution atomically.
 */
export const BOUNDARY_CAPABILITIES: readonly string[] = [
  HELPDESK_CREATE_TICKET,
  'helpdesk_update_ticket',
  'helpdesk_delete_ticket',
  'procurement_acknowledge_vendor',
  'procurement_create_request',
  'procurement_issue_po',
  'procurement_mark_fulfilled',
  'procurement_mark_invoiced',
  'procurement_select_vendor',
  'procurement_submit_for_review',
  'procurement_update_request',
  'delegation_booking_prep',
  'delegation_lead_reactivation',
  'delegation_payment_recovery',
  'delegation_post_purchase',
  'content_create_request',
  'content_deliver_request',
  'content_upload_deliverables',
  'contracts_create',
  'contracts_delete',
  'contracts_update',
  'evidence_submit',
  'evidence_verify',
  'goals_create',
  'goals_delete',
  'sequence_enroll',
  'sequence_enroll_overdue',
  'structure_create_delegation_rule',
  'structure_update_delegation_rule',
  'deals_create',
  'deals_delete',
  'deals_mark_lost',
  'deals_mark_won',
  'deals_update',
  'marketing_create_campaign',
  'marketing_list_campaigns',
  'marketing_send_campaign',
  'marketing_update_campaign',
  'projects_complete_task',
  'projects_create_task',
  'projects_delete_task',
  'projects_update_task',
  'social_create_post',
  'social_list_posts',
  'social_publish_post',
  'social_update_post',
  'automations_create_playbook',
  'automations_list_playbooks',
  'automations_toggle_playbook',
  'portal_grant_access',
  'portal_revoke_access',
  'portal_update_settings',
  'approval_create_request',
  'approval_decide_step',
  'assets_delete',
  'assets_update',
  'governance_log_risk',
  'governance_update_risk',
  'keyflow_create_note',
  'bookings_add_to_waitlist',
  'bookings_cancel_booking',
  'bookings_cancel_waitlist_entry',
  'bookings_create_booking',
  'bookings_list_bookings',
  'bookings_list_services',
  'bookings_list_waitlist',
  'bookings_offer_waitlist_slot',
  'bookings_reschedule_booking',
  'payroll_approve_run',
  'payroll_generate_run',
  'payroll_mark_paid',
  'call_create_task',
  'call_log_outcome',
  'inventory_advance_purchase_order',
  'inventory_create_purchase_order',
  'payments_create_link',
  'payments_refund_charge',
  'reconcile_connect_statement_source',
  'reconcile_sweep_statements',
  'retainers_create',
  'retainers_update',
  'apply_storefront_recommendation',
  'calendar_create_event',
  'comms_send_broadcast',
  'enable_flow_with_approval',
  'expenses_create',
  'finance_pay_bill',
  'commerce_create_invoice',
  'commerce_create_product',
  'commerce_create_quote',
  'commerce_delete_invoice',
  'commerce_list_invoices',
  'commerce_mark_invoice_paid',
  'commerce_send_invoice',
  'commerce_update_invoice',
  'commerce_update_product',
  'crm_add_note',
  'crm_add_task',
  'crm_create_contact',
  'crm_create_reminder',
  'crm_delete_contact',
  'crm_list_contacts',
  'crm_merge_execute',
  'crm_search_contacts',
  'crm_update_contact',
  'crm_update_deal',
  'execute_custom_logic',
  'inbox_reply_thread',
  'people_assign_task',
  'queue_campaign',
  'send_message_with_approval',
  'suppliers_create_product_from_supplier',
  'time_update_entry',
  'update_business_blueprint',
  'update_status_with_confirmation',
  'brand_generate_logo',
  'brand_setup_kit',
  'domain_connect_and_verify',
  'lead_form_create_and_embed',
  'site_configure_and_publish',
  'site_create_bookable_service',
  'social_sync_handles',
  'website_import_existing',
];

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

export interface CommerceSendInvoiceMaterial {
  invoiceId: string;
  recipientEmail: string | null;
  total: string | null;
  currency: string | null;
  hasPayLink: boolean;
}

/**
 * RR-ACTION-BOUNDARY-NEXT-CAPABILITY: explicit fingerprint fields for
 * commerce_send_invoice (invoiceId, server-resolved recipient email, total,
 * currency, and D-248 pay-link presence). Changing any field after confirmation
 * invalidates the envelope fingerprint.
 */
export const COMMERCE_SEND_INVOICE_FINGERPRINT_FIELDS = [
  'invoiceId',
  'recipientEmail',
  'total',
  'currency',
  'hasPayLink',
] as const satisfies ReadonlyArray<keyof CommerceSendInvoiceMaterial>;

export type BoundaryActionMaterial =
  | HelpdeskCreateTicketMaterial
  | CommerceSendInvoiceMaterial
  | Record<string, unknown>;

export interface ActionEnvelope<M = BoundaryActionMaterial> {
  /** Envelope format version. Bump when the canonical form changes. */
  v: 1;
  capability: string;
  capabilityVersion: number;
  businessId: string;
  material: M;
}

export class ActionEnvelopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActionEnvelopeError';
  }
}

/**
 * Keys that never belong inside a capability's material arguments: tenant identity
 * is always bound from the authenticated server context (never client args), and
 * prototype-chain keys are stripped unconditionally.
 */
const NON_MATERIAL_KEYS: ReadonlySet<string> = new Set([
  'businessId',
  '__proto__',
  'constructor',
  'prototype',
]);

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

function canonicalizeGenericValue(value: unknown, capability: string, path: string): unknown {
  if (value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new ActionEnvelopeError(`Field "${path}" for ${capability} must be a finite number`);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) =>
      item === undefined ? null : canonicalizeGenericValue(item, capability, `${path}[${idx}]`),
    );
  }
  if (typeof value === 'object') {
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) {
        throw new ActionEnvelopeError(`Field "${path}" for ${capability} must be a valid Date`);
      }
      return value.toISOString();
    }
    const input = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(input).sort()) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const child = input[key];
      if (child === undefined) continue;
      out[key] = canonicalizeGenericValue(child, capability, path ? `${path}.${key}` : key);
    }
    return out;
  }
  throw new ActionEnvelopeError(`Field "${path}" for ${capability} has unsupported value type "${typeof value}"`);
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
}): ActionEnvelope<HelpdeskCreateTicketMaterial> {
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
  } satisfies ActionEnvelope<HelpdeskCreateTicketMaterial>);
}

/**
 * Build a server-side canonical, frozen ActionEnvelope for any capability
 * adopted by BOUNDARY_CAPABILITIES (LC-D53a / EG-020).
 */
export function buildCommerceSendInvoiceEnvelope(input: {
  businessId: string;
  capabilityVersion: number;
  rawArgs: unknown;
}): ActionEnvelope<CommerceSendInvoiceMaterial> {
  if (!input.businessId || typeof input.businessId !== 'string') {
    throw new ActionEnvelopeError('An action envelope needs a business');
  }
  const args =
    input.rawArgs && typeof input.rawArgs === 'object' && !Array.isArray(input.rawArgs)
      ? (input.rawArgs as Record<string, unknown>)
      : null;
  if (!args) {
    throw new ActionEnvelopeError(`Arguments for ${COMMERCE_SEND_INVOICE} must be an object`);
  }

  const rawInvoiceId = args.invoiceId;
  if (typeof rawInvoiceId !== 'string' || rawInvoiceId.trim() === '') {
    throw new ActionEnvelopeError(`Missing required fields for ${COMMERCE_SEND_INVOICE}: invoiceId`);
  }
  const invoiceId = rawInvoiceId.trim();

  let recipientEmail: string | null = null;
  if (args.recipientEmail !== undefined && args.recipientEmail !== null) {
    if (typeof args.recipientEmail !== 'string') {
      throw new ActionEnvelopeError(`Field "recipientEmail" for ${COMMERCE_SEND_INVOICE} must be a string`);
    }
    const trimmed = args.recipientEmail.trim().toLowerCase();
    recipientEmail = trimmed === '' ? null : trimmed;
  }

  let total: string | null = null;
  if (args.total !== undefined && args.total !== null && args.total !== '') {
    const num = typeof args.total === 'number' ? args.total : Number(args.total);
    if (!Number.isFinite(num)) {
      throw new ActionEnvelopeError(`Field "total" for ${COMMERCE_SEND_INVOICE} must be a finite number`);
    }
    total = num.toFixed(2);
  }

  let currency: string | null = null;
  if (args.currency !== undefined && args.currency !== null) {
    if (typeof args.currency !== 'string') {
      throw new ActionEnvelopeError(`Field "currency" for ${COMMERCE_SEND_INVOICE} must be a string`);
    }
    const trimmed = args.currency.trim().toUpperCase();
    currency = trimmed === '' ? null : trimmed;
  }

  const hasPayLink = Boolean(args.hasPayLink);

  return deepFreeze({
    v: 1,
    capability: COMMERCE_SEND_INVOICE,
    capabilityVersion: input.capabilityVersion,
    businessId: input.businessId,
    material: {
      invoiceId,
      recipientEmail,
      total,
      currency,
      hasPayLink,
    },
  } satisfies ActionEnvelope<CommerceSendInvoiceMaterial>);
}

export function buildCapabilityEnvelope(input: {
  capability: string;
  businessId: string;
  capabilityVersion: number;
  rawArgs: unknown;
}): ActionEnvelope {
  if (!isBoundaryCapability(input.capability)) {
    throw new ActionEnvelopeError(`Capability "${input.capability}" is not adopted by the action boundary`);
  }
  if (input.capability === HELPDESK_CREATE_TICKET) {
    return buildHelpdeskCreateTicketEnvelope({
      businessId: input.businessId,
      capabilityVersion: input.capabilityVersion,
      rawArgs: input.rawArgs,
    });
  }
  if (input.capability === COMMERCE_SEND_INVOICE) {
    return buildCommerceSendInvoiceEnvelope({
      businessId: input.businessId,
      capabilityVersion: input.capabilityVersion,
      rawArgs: input.rawArgs,
    });
  }
  if (!input.businessId || typeof input.businessId !== 'string') {
    throw new ActionEnvelopeError('An action envelope needs a business');
  }
  const args =
    input.rawArgs && typeof input.rawArgs === 'object' && !Array.isArray(input.rawArgs)
      ? (input.rawArgs as Record<string, unknown>)
      : null;
  if (!args) {
    throw new ActionEnvelopeError(`Arguments for ${input.capability} must be an object`);
  }

  const material: Record<string, unknown> = {};
  for (const key of Object.keys(args).sort()) {
    if (NON_MATERIAL_KEYS.has(key)) continue;
    const raw = args[key];
    if (raw === undefined) continue;
    material[key] = canonicalizeGenericValue(raw, input.capability, key);
  }

  return deepFreeze({
    v: 1,
    capability: input.capability,
    capabilityVersion: input.capabilityVersion,
    businessId: input.businessId,
    material,
  } satisfies ActionEnvelope);
}

/**
 * Read an envelope back from storage. A stored envelope is data like any
 * other: it is re-validated through the same builder, so a row edited into a
 * shape the builder would refuse is refused here too.
 */
export function parseStoredEnvelope(stored: unknown): ActionEnvelope {
  const row = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>) : null;
  if (!row || row.v !== 1 || typeof row.capability !== 'string' || !isBoundaryCapability(row.capability)) {
    throw new ActionEnvelopeError('Stored action envelope is not for an adopted boundary capability');
  }
  if (typeof row.capabilityVersion !== 'number' || typeof row.businessId !== 'string') {
    throw new ActionEnvelopeError('Stored action envelope has no capability version or business');
  }
  return buildCapabilityEnvelope({
    capability: row.capability,
    businessId: row.businessId,
    capabilityVersion: row.capabilityVersion,
    rawArgs: row.material,
  });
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
  if (envelope.capability === HELPDESK_CREATE_TICKET) {
    const ticketMaterial = envelope.material as HelpdeskCreateTicketMaterial;
    const material: Record<string, unknown> = {};
    for (const field of HELPDESK_CREATE_TICKET_FINGERPRINT_FIELDS) {
      material[field] = ticketMaterial[field];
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
  if (envelope.capability === COMMERCE_SEND_INVOICE) {
    const invoiceMaterial = envelope.material as CommerceSendInvoiceMaterial;
    const material: Record<string, unknown> = {};
    for (const field of COMMERCE_SEND_INVOICE_FINGERPRINT_FIELDS) {
      material[field] = invoiceMaterial[field];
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
