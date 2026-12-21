/**
 * FU-KEY-CORTEX-TOOL-SIGHT (KEY-TOOL-DOMAIN-HIDE / D-152, D-263):
 * Classifies every KEY Cortex Universal Connector `(module, action, parameters)`
 * against the canonical `V1_HIDDEN_MODULES` list (`@keyflow/shared`) and judges
 * it with the business's `KeyToolSight` using the exact same rule as FLOW tools:
 *   - core v1 commands -> allowed (no hidden module);
 *   - hidden module with sight `full` -> allowed;
 *   - hidden module with sight `read` -> declared reads allowed, writes refused;
 *   - hidden module with sight `off` -> refused.
 */
import { V1_HIDDEN_MODULES, type V1HiddenModule } from '@keyflow/shared';
import { V1_TOOL_UNAVAILABLE_MESSAGE } from '../ai/v1-tool-allowlist';
import type { KeyToolSight } from '../ai/key-tool-sight';
import { KEY_CORTEX_MODULE_CAPABILITIES } from './capabilities';
import type { ConnectorCommand, ModuleCapability, ModuleName } from './key-cortex-connector.types';

const HIDDEN_MODULE_BY_KEY: ReadonlyMap<string, V1HiddenModule> = new Map(
  V1_HIDDEN_MODULES.map((m) => [m.key, m]),
);

function requireHiddenModule(key: string): V1HiddenModule {
  const found = HIDDEN_MODULE_BY_KEY.get(key);
  if (!found) {
    throw new Error(`Unknown V1 hidden module key in connector sight map: ${key}`);
  }
  return found;
}

/** Connector modules whose entire surface maps to a single V1 hidden module. */
const WHOLE_HIDDEN_CONNECTOR_MODULES: Readonly<Partial<Record<ModuleName, string>>> = {
  projects: 'projects',
  social: 'social',
  inbox: 'inbox',
  intelligence: 'intelligence',
  flow: 'automations',
  autopilot: 'automations',
  keystore: 'community',
};

/** Actions inside `content` that belong to `marketing` rather than `content`. */
const CONTENT_MARKETING_ACTIONS: ReadonlySet<string> = new Set([
  'create_campaign',
  'send_campaign',
  'get_campaign_performance',
]);

/** Specific hidden-module actions inside mixed core+hidden connector modules. */
const MIXED_MODULE_ACTION_HIDDEN_KEY: Readonly<Partial<Record<ModuleName, Readonly<Record<string, string>>>>> = {
  commerce: {
    create_order: 'store',
  },
  finance: {
    create_budget: 'budgets',
    update_budget: 'budgets',
    get_budget_status: 'budgets',
  },
  settings: {
    configure_integration: 'connectors',
    get_integrations: 'connectors',
  },
  communications: {
    send_whatsapp: 'whatsapp',
    send_broadcast: 'marketing',
  },
};

/**
 * Actions declared in `actions` (rather than `queries`) that are strictly
 * read-only (no state mutation). Everything else outside `queries` defaults to
 * write (fail-closed under `read` sight).
 */
const READ_ONLY_ACTION_NAMES: ReadonlySet<string> = new Set([
  'inbox.get_threads',
  'inbox.get_intelligence_report',
  'autopilot.get_tasks',
  'communications.get_conversation',
  'crm.get_contact',
  'crm.list_contacts',
  'commerce.get_invoice',
  'commerce.list_invoices',
  'commerce.get_product',
  'genome.get_dna',
  'genome.get_stage',
  'genome.get_readiness',
]);

const DECLARED_QUERY_KEYS: ReadonlySet<string> = (() => {
  const set = new Set<string>();
  for (const cap of KEY_CORTEX_MODULE_CAPABILITIES) {
    for (const q of cap.queries) {
      set.add(`${cap.module}.${q.name}`);
    }
  }
  return set;
})();

/**
 * Returns the canonical `V1HiddenModule` governing `(module, action, parameters)`,
 * or `null` when the command belongs to v1 core.
 */
export function connectorCommandHiddenModule(
  module: ModuleName,
  action: string,
  parameters?: Record<string, unknown>,
): V1HiddenModule | null {
  const wholeKey = WHOLE_HIDDEN_CONNECTOR_MODULES[module];
  if (wholeKey) {
    return requireHiddenModule(wholeKey);
  }
  if (module === 'content') {
    return requireHiddenModule(CONTENT_MARKETING_ACTIONS.has(action) ? 'marketing' : 'content');
  }
  const mixed = MIXED_MODULE_ACTION_HIDDEN_KEY[module]?.[action];
  if (mixed) {
    return requireHiddenModule(mixed);
  }
  if (
    module === 'communications' &&
    action === 'send_message' &&
    typeof parameters?.channel === 'string' &&
    parameters.channel.trim().toLowerCase() === 'whatsapp'
  ) {
    return requireHiddenModule('whatsapp');
  }
  return null;
}

/**
 * Whether `(module, action)` is a declared read-only connector command.
 * Unknown actions default to `false` (fail-closed as write).
 */
export function isConnectorCommandReadOnly(module: ModuleName, action: string): boolean {
  const key = `${module}.${action}`;
  return DECLARED_QUERY_KEYS.has(key) || READ_ONLY_ACTION_NAMES.has(key);
}

/**
 * Evaluates a connector command against a resolved `KeyToolSight`.
 * Returns `null` if permitted, or `V1_TOOL_UNAVAILABLE_MESSAGE` if refused.
 */
export function connectorCommandSightRefusal(
  command: Pick<ConnectorCommand, 'module' | 'action' | 'parameters'>,
  sight: KeyToolSight,
): string | null {
  const hiddenModule = connectorCommandHiddenModule(
    command.module,
    command.action,
    command.parameters,
  );
  if (!hiddenModule) return null;
  const level = sight.moduleSight(hiddenModule);
  if (level === 'full') return null;
  if (level === 'read' && isConnectorCommandReadOnly(command.module, command.action)) {
    return null;
  }
  return V1_TOOL_UNAVAILABLE_MESSAGE;
}

/**
 * Filters a capability list so prompt menus only advertise connector actions
 * and queries visible under `sight`.
 */
export function filterCapabilitiesBySight(
  capabilities: readonly ModuleCapability[],
  sight: KeyToolSight,
): ModuleCapability[] {
  const filtered: ModuleCapability[] = [];
  for (const cap of capabilities) {
    const actions = cap.actions.filter(
      (a) => connectorCommandSightRefusal({ module: cap.module, action: a.name, parameters: {} }, sight) === null,
    );
    const queries = cap.queries.filter(
      (q) => connectorCommandSightRefusal({ module: cap.module, action: q.name, parameters: {} }, sight) === null,
    );
    if (actions.length > 0 || queries.length > 0) {
      filtered.push({ ...cap, actions, queries });
    }
  }
  return filtered;
}
