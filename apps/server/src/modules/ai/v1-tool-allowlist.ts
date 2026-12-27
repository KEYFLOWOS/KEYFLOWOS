/**
 * KEY-TOOL-ALLOWLIST (V1-63, P1 launch-track, D-318 Option 1, rulings `payroll` / `hide` / D-119):
 *
 * Single canonical v1 tool allowlist and module-family classifier for KEY.
 *
 *   - Every FLOW tool in `flow-tool-registry.ts` belongs to EITHER one hidden
 *     module in `packages/shared/src/v1-modules.ts` (`V1_HIDDEN_MODULES`) OR
 *     the reviewed v1 core set `V1_KEY_TOOLS` below (moved here from `V61-01`
 *     per review SEC-V61-3 so there is one source of truth).
 *   - Unconditional v1 removals are never advertised to the model and are
 *     refused at dispatch on every surface with the exact plain message
 *     `'not available in this version'`:
 *       1. `execute_custom_logic` (E2B sandbox; D-318 Option 1)
 *       2. Payroll write tools (`payroll_set_rate`, `payroll_generate_run`,
 *          `payroll_approve_run`, `payroll_mark_paid`; `payroll` ruling)
 *       3. Owner-only dotted cortex stub tools (`cortex.send_email`,
 *          `cortex.send_message`, `cortex.generate_report` and bare aliases; D-119)
 *   - Hidden-module domain families are classified here via `v1ToolModuleFamily`
 *     and applied per business by `v1ToolSightRefusal` (KEY-TOOL-DOMAIN-HIDE,
 *     RND-I-KEY-SURFACE packet 1; D-152, D-150, D-263, D-388): the module's sight
 *     for the business (`v1ModuleSight` in `packages/shared/src/v1-modules.ts`,
 *     from its legacy rows and its own settings) decides. `off` refuses every
 *     tool of the module, `read` keeps the tools the registry declares
 *     `effectClass: 'READ'`, `full` keeps them all. The per-business answer is
 *     resolved by `key-tool-sight.ts`; this file stays pure.
 *   - Argument gates (`v1ToolArgumentRefusalReason`, review SEC-V61-3): a v1
 *     core tool whose arguments reach a hidden module is refused for those
 *     arguments.
 */
import { V1_HIDDEN_MODULES, type V1HiddenModule, type V1HiddenModuleKey, type V1ModuleSightLevel } from '@keyflow/shared';
import { getToolByName } from './flow-tool-registry';

export const V1_TOOL_UNAVAILABLE_MESSAGE = 'not available in this version';

/**
 * Every FLOW tool that is NOT in a hidden module's `keyTools`, reviewed one by
 * one against the audit's v1 hubs (moved from `V61-01` per review SEC-V61-3).
 */
export const V1_KEY_TOOLS: ReadonlySet<string> = new Set([
  // Today: approvals, obligations and the read-outs behind its blocks.
  'approval_create_request',
  'approval_decide_step',
  'approval_list',
  'command_create_item',
  'command_discharge_obligation',
  'command_list_due_obligations',
  'fetch_business_summary',
  'fetch_client_health',
  'fetch_expense_pressure',
  'fetch_revenue_risk',
  'fetch_schedule_health',
  'fetch_storefront_quality',
  // Customers: contacts, notes and tasks on them, follow-ups, segments, tags, messages to a contact.
  'crm_add_note',
  'crm_add_task',
  'crm_create_contact',
  'crm_create_reminder',
  'crm_delete_contact',
  'crm_find_duplicates',
  'crm_list_contacts',
  'crm_merge_execute',
  'crm_merge_preview',
  'crm_recommend_follow_ups',
  'crm_search_contacts',
  'crm_update_contact',
  'create_followup_queue',
  'create_task',
  'draft_followup_message',
  'keyflow_create_note',
  'segment_contacts',
  'send_message_with_approval',
  'tag_contact',
  'update_status_with_confirmation',
  // Sales: quotes, invoices, products, store orders and listings, stock (warehouses stay a tab of a v1 hub).
  'commerce_convert_quote',
  'commerce_create_invoice',
  'commerce_create_product',
  'commerce_create_quote',
  'commerce_delete_invoice',
  'commerce_list_invoices',
  'commerce_mark_invoice_paid',
  'commerce_send_invoice',
  'commerce_summarize_revenue',
  'commerce_update_invoice',
  'commerce_update_product',
  'draft_payment_reminder',
  // FU-KTDH-STOREFRONT (D-263): marketplace_list_listings and marketplace_list_orders
  // live under V1_HIDDEN_MODULES['store'] (legacyAccess: 'read-write'). Core Product and
  // paid-Invoice tools stay available to every v1 business:
  'store_list_products',
  'store_list_recent_orders',
  'inventory_adjust_stock',
  'inventory_list_movements',
  'inventory_list_stock',
  'inventory_list_warehouses',
  'inventory_low_stock_alerts',
  'inventory_summary',
  'inventory_transfer_stock',
  // Schedule: bookings and the calendar.
  'bookings_cancel_booking',
  'bookings_create_booking',
  'bookings_list_bookings',
  'bookings_list_services',
  'bookings_mark_no_show',
  'bookings_reschedule_booking',
  'calendar_check_conflicts',
  'calendar_create_event',
  'calendar_list_events',
  // Money: expenses, Books, Getting paid, reconciliation, reports.
  'expenses_create',
  'expenses_list',
  'finance_auto_match_bank',
  'finance_balance_sheet',
  'finance_cashflow',
  'finance_cashflow_forecast',
  'finance_create_bill',
  'finance_create_coa_account',
  'finance_create_invoice_reminder_draft',
  'finance_customer_balance',
  'finance_expense_breakdown',
  'finance_list_action_items',
  'finance_list_bank_accounts',
  'finance_list_bills',
  'finance_list_coa',
  'finance_list_overdue_invoices',
  'finance_money_moves',
  'finance_pay_bill',
  'finance_post_journal_entry',
  'finance_profit_and_loss',
  'finance_revenue_breakdown',
  'finance_safe_to_spend',
  'finance_tax_summary',
  'finance_view_payables',
  'finance_view_receivables',
  // Deterministic Computational Capability Atlas (CCA) zero-AI read engines (Step 2 wiring).
  'finance_evaluate_commerce_policy',
  'finance_forecast_demand_eoq',
  'finance_parse_financial_document',
  'finance_segment_customers_rfm',
  'finance_simulate_cashflow_runway',
  'payments_create_link',
  'payments_list_gateways',
  'payments_list_links',
  'payments_list_transactions',
  'payments_refund_charge',
  'payments_revoke_link',
  'payments_search_transactions',
  'reconcile_connect_statement_source',
  'reconcile_list_statement_sources',
  'reconcile_list_unmatched',
  'reconcile_match_line',
  'reconcile_run_auto_match',
  'reconcile_sweep_statements',
  'reports_generate',
  // Your page, brand kit, logo, website setup, and lead capture.
  'apply_storefront_recommendation',
  'draft_storefront_copy',
  'brand_generate_logo',
  'brand_setup_kit',
  'site_configure_and_publish',
  'site_create_bookable_service',
  'lead_form_create_and_embed',
  'domain_connect_and_verify',
  'website_import_existing',
  'website_generate_embeds',
  'growth_presence_audit',
  // Social media setup, OAuth linking, publishing & email marketing (Wave 3 V1 graduation).
  'social_audit_connections',
  'social_get_connect_links',
  'social_sync_handles',
  'social_validate_and_utm',
  'social_create_post',
  'social_get_analytics',
  'social_list_posts',
  'social_publish_post',
  'social_update_post',
  'marketing_create_campaign',
  'marketing_list_campaigns',
  'marketing_send_campaign',
  'marketing_update_campaign',
  'draft_campaign_bundle',
  'queue_campaign',
  'comms_send_broadcast',
  // Settings: the team, the business profile and its documents, onboarding.
  'people_assign_task',
  'people_list',
  'people_recommend_assignee',
  'people_workload',
  'update_business_blueprint',
  'documents_list',
  'documents_search',
  'present_onboarding_card',
  'save_onboarding_step',
]);

/** FLOW tools unconditionally removed in v1 (never advertised, always refused at dispatch). */
export const V1_UNCONDITIONALLY_DISABLED_FLOW_TOOLS: ReadonlySet<string> = new Set([
  'execute_custom_logic',
  'payroll_set_rate',
  'payroll_generate_run',
  'payroll_approve_run',
  'payroll_mark_paid',
]);

/** Owner-only dotted cortex stub tools unconditionally removed in v1 (D-119). */
export const V1_UNCONDITIONALLY_DISABLED_CORTEX_TOOLS: ReadonlySet<string> = new Set([
  'cortex.send_email',
  'cortex.send_message',
  'cortex.generate_report',
  'send_email',
  'send_message',
  'generate_report',
]);

const HIDDEN_TOOL_TO_MODULE: ReadonlyMap<string, V1HiddenModuleKey> = (() => {
  const map = new Map<string, V1HiddenModuleKey>();
  for (const mod of V1_HIDDEN_MODULES) {
    for (const tool of mod.keyTools) {
      map.set(tool, mod.key);
    }
  }
  return map;
})();

const HIDDEN_TOOL_TO_MODULE_ENTRY: ReadonlyMap<string, V1HiddenModule> = (() => {
  const map = new Map<string, V1HiddenModule>();
  for (const mod of V1_HIDDEN_MODULES as readonly V1HiddenModule[]) {
    for (const tool of mod.keyTools) {
      map.set(tool, mod);
    }
  }
  return map;
})();

/** The hidden module whose `keyTools` list `toolName`, or null (a v1 core tool, a dotted cortex tool, unknown). */
export function v1HiddenModuleForTool(toolName: string): V1HiddenModule | null {
  const normalized = typeof toolName === 'string' ? toolName.trim().toLowerCase() : '';
  if (!normalized) return null;
  return HIDDEN_TOOL_TO_MODULE_ENTRY.get(normalized) ?? null;
}

/**
 * The hidden module whose `tables` hold `table` (a Postgres table name, the Prisma model's @@map), or null. For a v1
 * core tool that also reads a hidden module's rows (an argument gate or a projection), so the code names the table it
 * reads and the list says which module that is.
 */
export function v1HiddenModuleForTable(table: string): V1HiddenModule | null {
  for (const mod of V1_HIDDEN_MODULES as readonly V1HiddenModule[]) {
    if (mod.tables.some((t) => t.table === table)) return mod;
  }
  return null;
}

/** Whether the FLOW registry declares `toolName` a read (`effectClass: 'READ'`, RR-TOOL-EFFECT-CLASS). */
export function isFlowToolReadOnly(toolName: string): boolean {
  const normalized = typeof toolName === 'string' ? toolName.trim().toLowerCase() : '';
  if (!normalized) return false;
  return getToolByName(normalized)?.effectClass === 'READ';
}

/**
 * Classifies a FLOW tool into its canonical module family from
 * `packages/shared/src/v1-modules.ts` (`V1_HIDDEN_MODULES` key), `'v1_core'`
 * for reviewed v1 tools (`V1_KEY_TOOLS`), or `''` if unclassified.
 */
export function v1ToolModuleFamily(toolName: string): string {
  const normalized = typeof toolName === 'string' ? toolName.trim().toLowerCase() : '';
  if (!normalized) return '';
  const hidden = HIDDEN_TOOL_TO_MODULE.get(normalized);
  if (hidden) return hidden;
  if (V1_KEY_TOOLS.has(normalized)) return 'v1_core';
  return '';
}

/**
 * Returns the plain v1 refusal message when `toolName` is unconditionally
 * removed in v1, or `null` otherwise.
 */
export function v1ToolRefusalReason(toolName: string): string | null {
  const normalized = typeof toolName === 'string' ? toolName.trim().toLowerCase() : '';
  if (!normalized) return null;
  if (
    V1_UNCONDITIONALLY_DISABLED_FLOW_TOOLS.has(normalized) ||
    V1_UNCONDITIONALLY_DISABLED_CORTEX_TOOLS.has(normalized)
  ) {
    return V1_TOOL_UNAVAILABLE_MESSAGE;
  }
  return null;
}

/** Whether `toolName` is allowed on the v1 allowlist (not unconditionally disabled). */
export function isToolAllowedInV1(toolName: string): boolean {
  return v1ToolRefusalReason(toolName) === null;
}

/**
 * Argument gates for v1 core tools that can reach a hidden module (USAGE-COUNT-SCRIPT review SEC-V61-3), refused for
 * every business whatever its sight:
 *   - `people_assign_task` assigning a `ProjectTask` (a write into `projects`, which keeps no write in v1);
 *   - `reconcile_connect_statement_source` connecting a Google Drive folder (a non-empty `driveFolderId`; `''`
 *     disconnects and stays allowed) and `reconcile_sweep_statements` with `source: 'drive'` (Drive is deferred).
 */
export function v1ToolArgumentRefusalReason(toolName: string, args?: unknown): string | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  const normalized = typeof toolName === 'string' ? toolName.trim().toLowerCase() : '';
  const obj = args as Record<string, unknown>;

  if (normalized === 'people_assign_task') {
    const taskType = ownProp(obj, 'taskType');
    return typeof taskType === 'string' && taskType.trim().toLowerCase() === 'projecttask' ? V1_TOOL_UNAVAILABLE_MESSAGE : null;
  }
  if (normalized === 'reconcile_connect_statement_source') {
    const driveFolderId = ownProp(obj, 'driveFolderId');
    return driveFolderId !== undefined && driveFolderId !== null && String(driveFolderId).trim() !== ''
      ? V1_TOOL_UNAVAILABLE_MESSAGE
      : null;
  }
  if (normalized === 'reconcile_sweep_statements') {
    const source = ownProp(obj, 'source');
    return typeof source === 'string' && source.trim().toLowerCase() === 'drive' ? V1_TOOL_UNAVAILABLE_MESSAGE : null;
  }
  return null;
}

/** One business's sight of each hidden module (`v1ModuleSight`), as `key-tool-sight.ts` resolves it. */
export type V1ModuleSightOf = (module: V1HiddenModule) => V1ModuleSightLevel;

/**
 * KEY-TOOL-DOMAIN-HIDE: why `toolName` (with `args`) is not available to a business whose module sight is `sightOf`,
 * or null. In order: the unconditional v1 removals, the argument gates, then the tool's hidden module (`off` refuses,
 * `read` keeps declared reads only, `full` keeps all). A tool in no hidden module (v1 core, or a dotted cortex tool,
 * which KEY-CORTEX-TOOL-SIGHT classifies) is not refused here.
 */
export function v1ToolSightRefusal(toolName: string, sightOf: V1ModuleSightOf, args?: unknown): string | null {
  const unconditional = v1ToolRefusalReason(toolName);
  if (unconditional) return unconditional;
  const argRefusal = v1ToolArgumentRefusalReason(toolName, args);
  if (argRefusal) return argRefusal;
  const module = v1HiddenModuleForTool(toolName);
  if (!module) return null;
  const level = sightOf(module);
  if (level === 'full') return null;
  if (level === 'read' && isFlowToolReadOnly(toolName)) return null;
  return V1_TOOL_UNAVAILABLE_MESSAGE;
}

/** Whether `toolName` needs a business's sight to be judged (it belongs to a hidden module). */
export function v1ToolNeedsSight(toolName: string): boolean {
  return v1HiddenModuleForTool(toolName) !== null;
}

const V1_WRAPPER_TOOLS: ReadonlySet<string> = new Set([
  'cortex.execute_tool',
  'execute_tool',
  'cortex_execute_tool',
]);

function isWrapperToolName(name: string | null | undefined): boolean {
  if (typeof name !== 'string') return false;
  return V1_WRAPPER_TOOLS.has(name.trim().toLowerCase());
}

const V1_STANDARD_PAYLOAD_KEYS = ['payload', 'toolParams', 'inputPayload', 'parameters', 'result'] as const;
const V1_WRAPPER_ALIAS_CONTAINER_KEYS = ['params', 'args', 'input', 'toolCalls', 'steps', 'actions'] as const;
const V1_WRAPPER_ALIAS_TOOL_KEYS = ['tool', 'tool_name'] as const;

function ownProp(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

/**
 * Every argument container an invocation node carries beside its tool name (each object-valued one: an executor may
 * run any of them, e.g. `cortex.execute_tool` runs `toolParams`; review round 3), or `[undefined]` when there is none.
 */
const V1_INVOCATION_ARG_KEYS = ['inputPayload', 'toolParams', 'params', 'args', 'arguments', 'input', 'parameters'] as const;
function invocationArgsOf(obj: Record<string, unknown>): unknown[] {
  const found: unknown[] = [];
  for (const key of V1_INVOCATION_ARG_KEYS) {
    const value = ownProp(obj, key);
    if (value && typeof value === 'object' && !Array.isArray(value)) found.push(value);
  }
  return found.length > 0 ? found : [undefined];
}

function isTraversableObject(value: unknown): value is object {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Date || value instanceof RegExp || ArrayBuffer.isView(value)) {
    return false;
  }
  return true;
}

/**
 * Checks `toolOrActionName` and any nested tool/action name carried inside a
 * wrapper or proposal payload (`toolName`, `actionType`, and nested container
 * objects/arrays) using bounded BFS.
 *
 * Security & Correctness (KEY-TOOL-ALLOWLIST R3/R4):
 * - Guards all property reads with `hasOwnProperty` so prototype-inherited
 *   keys cannot spoof or false-positive.
 * - Traverses ONLY known standard payload keys (`payload`, `toolParams`,
 *   `inputPayload`, `parameters`, `result`) and — on wrapper-active nodes —
 *   wrapper alias containers (`params`, `args`, `input`, `toolCalls`, `steps`,
 *   `actions`) plus array elements reached through them. Arbitrary business
 *   data keys and built-in leaves (`Date`, `RegExp`, `TypedArray`) are never
 *   walked, preventing both decoy node-budget exhaustion and false-positive
 *   refusals on large legitimate payloads (e.g. multi-line invoices or Prisma
 *   proposal envelopes).
 * - Once a wrapper node resolves to a concrete non-wrapper v1-allowed tool
 *   (e.g. `commerce_create_invoice`), its child argument containers are still
 *   inspected for directly smuggled `toolName`/`actionType` (and any re-entered
 *   nested wrapper flips wrapper mode back on), but normal business data inside
 *   those arguments does not trigger wrapper-truncation fail-closed.
 * - If any wrapper-active branch truncates due to `maxDepth` or `maxNodes`,
 *   fails CLOSED by returning `V1_TOOL_UNAVAILABLE_MESSAGE`.
 */
export function v1ToolRefusalReasonForInvocation(
  toolOrActionName: string | null | undefined,
  payload?: unknown,
  maxDepth = 6,
  maxNodes = 24,
  /**
   * KEY-TOOL-DOMAIN-HIDE: the per-name check applied to every name the walk finds. Defaults to the unconditional
   * v1 removals; a proposal or plan-step writer passes its business's sight (`KeyToolSight.refusal`).
   * GUARD-KEY-TOOL-SIGHT (review round 2): it is also given the arguments found beside the name (the outer name gets
   * the payload; a nested name each of its sibling argument containers in turn), so a check can apply the argument
   * gates.
   */
  nameRefusal: (name: string, args?: unknown) => string | null = v1ToolRefusalReason,
): string | null {
  if (typeof toolOrActionName === 'string') {
    // The outer name is judged with the payload itself and with every argument container in it, or in its `payload`
    // envelope (`payload.inputPayload` / `payload.parameters`, as the boundary's resolveInvocation reads them).
    const outerArgs: unknown[] = [payload];
    if (isTraversableObject(payload) && !Array.isArray(payload)) {
      const obj = payload as Record<string, unknown>;
      outerArgs.push(...invocationArgsOf(obj).filter((a) => a !== undefined));
      const envelope = ownProp(obj, 'payload');
      if (isTraversableObject(envelope) && !Array.isArray(envelope)) {
        outerArgs.push(...invocationArgsOf(envelope as Record<string, unknown>).filter((a) => a !== undefined));
      }
    }
    for (const args of outerArgs) {
      const direct = nameRefusal(toolOrActionName, args);
      if (direct) return direct;
    }
  }
  if (!isTraversableObject(payload)) {
    return null;
  }

  const outerIsWrapper = isWrapperToolName(toolOrActionName);
  if (Array.isArray(payload) && !outerIsWrapper) {
    return null;
  }

  const seen = new Set<object>();
  const queue: Array<{ value: object; depth: number; inWrapper: boolean }> = [
    { value: payload, depth: 0, inWrapper: outerIsWrapper },
  ];
  let visited = 0;
  let wrapperTruncated = false;

  const enqueueChild = (child: unknown, nextDepth: number, childInWrapper: boolean) => {
    if (!isTraversableObject(child)) return;
    if (seen.has(child)) return;
    if (Array.isArray(child) && !childInWrapper) return;
    if (nextDepth > maxDepth) {
      if (childInWrapper) wrapperTruncated = true;
      return;
    }
    queue.push({ value: child, depth: nextDepth, inWrapper: childInWrapper });
  };

  while (queue.length > 0 && visited < maxNodes) {
    const current = queue.shift()!;
    if (seen.has(current.value)) continue;
    seen.add(current.value);
    visited += 1;

    if (Array.isArray(current.value)) {
      if (!current.inWrapper) continue;
      for (const item of current.value) {
        enqueueChild(item, current.depth + 1, true);
      }
      continue;
    }

    const obj = current.value as Record<string, unknown>;
    let nodeInWrapper = current.inWrapper;
    let explicitlyNamesWrapper = false;
    let resolvedConcreteTool = false;

    const siblingArgs = invocationArgsOf(obj);
    const refuseName = (name: string): string | null => {
      for (const args of siblingArgs) {
        const refusal = nameRefusal(name, args);
        if (refusal) return refusal;
      }
      return null;
    };
    const toolNameVal = ownProp(obj, 'toolName');
    if (typeof toolNameVal === 'string' && toolNameVal.trim() !== '') {
      const refusal = refuseName(toolNameVal);
      if (refusal) return refusal;
      if (isWrapperToolName(toolNameVal)) {
        nodeInWrapper = true;
        explicitlyNamesWrapper = true;
      } else {
        resolvedConcreteTool = true;
      }
    }
    const actionTypeVal = ownProp(obj, 'actionType');
    if (typeof actionTypeVal === 'string' && actionTypeVal.trim() !== '') {
      const refusal = refuseName(actionTypeVal);
      if (refusal) return refusal;
      if (isWrapperToolName(actionTypeVal)) {
        nodeInWrapper = true;
        // `actionType: 'EXECUTE_TOOL'` on a proposal row is an envelope; only
        // treat children as wrapper-active when no concrete non-wrapper
        // `toolName` was already resolved on this same node.
        if (!resolvedConcreteTool) {
          explicitlyNamesWrapper = true;
        }
      }
    }

    if (nodeInWrapper) {
      for (const aliasKey of V1_WRAPPER_ALIAS_TOOL_KEYS) {
        const aliasVal = ownProp(obj, aliasKey);
        if (typeof aliasVal === 'string' && aliasVal.trim() !== '') {
          const refusal = refuseName(aliasVal);
          if (refusal) return refusal;
          if (isWrapperToolName(aliasVal)) {
            explicitlyNamesWrapper = true;
            resolvedConcreteTool = false;
          } else if (!explicitlyNamesWrapper) {
            resolvedConcreteTool = true;
          }
        }
      }
    }

    // Keep wrapper-active traversal into children only while this node is still
    // an unresolved wrapper or explicitly dispatches another wrapper tool.
    const childInWrapper = nodeInWrapper && (!resolvedConcreteTool || explicitlyNamesWrapper);

    for (const key of V1_STANDARD_PAYLOAD_KEYS) {
      enqueueChild(ownProp(obj, key), current.depth + 1, childInWrapper);
    }

    if (nodeInWrapper) {
      for (const key of V1_WRAPPER_ALIAS_CONTAINER_KEYS) {
        // Wrapper dispatch lists (`toolCalls`, `steps`, `actions`) remain
        // wrapper-active even if an outer envelope also carries a `toolName`.
        const isDispatchListKey = key === 'toolCalls' || key === 'steps' || key === 'actions';
        enqueueChild(ownProp(obj, key), current.depth + 1, isDispatchListKey ? true : childInWrapper);
      }
    }
  }

  if (queue.some((entry) => entry.inWrapper && !seen.has(entry.value))) {
    wrapperTruncated = true;
  }

  if (wrapperTruncated) {
    return V1_TOOL_UNAVAILABLE_MESSAGE;
  }

  return null;
}

