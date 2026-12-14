/**
 * NAV-B-HIDE (D-152, D-150): whether a module v1 hides is shown, and whether it is read-only.
 *
 * Reads:
 *   1. The build-time dormant flag in lib/feature-flags.ts (off in production, on in development,
 *      overridable via NEXT_PUBLIC_FF_<KEY>). When ON, the module is fully visible (`readOnly: false`).
 *   2. For `hide-advanced` modules with a per-business switch (currently `advanced_crm` -> `advancedCrm`),
 *      reads useBusinessSettings(). When the business turned the switch ON, the module is fully visible.
 *   3. Otherwise, reads the per-business legacy-modules answer (GET /identity/businesses/:id/legacy-modules
 *      via lib/api/legacy-modules.ts, fail-closed). A business that already has records in the module sees
 *      it read-only (or read-write when `legacyAccess === 'read-write'`, e.g. `store`); any other business
 *      does not see it at all.
 */
import { V1_HIDDEN_MODULES, v1HiddenModule, type V1HiddenModuleKey } from "@keyflow/shared";
import { isFeatureEnabled, type DormantFeatureFlagKey } from "./feature-flags";
import { useLegacyModules } from "./api/legacy-modules";
import { useBusinessSettings } from "./business-settings";

/** Every hidden module declared in packages/shared/src/v1-modules.ts. */
export type HiddenModuleKey = V1HiddenModuleKey;

const EXPLICIT_MODULE_FLAGS: Partial<Record<V1HiddenModuleKey, DormantFeatureFlagKey>> = {
  advanced_crm: "salesPack",
  sequences: "salesPack",
  crm_intelligence: "salesPack",
  crm_network: "salesPack",
  sales_team: "salesPack",
  call_tasks: "salesPack",
  helpdesk: "salesPack",
  inbox: "inboxPack",
  retainers: "salesPack",
  events: "growthPack",
  time_tracking: "agencyPack",
  waitlist: "waitlist",
  payroll: "financePack",
  budgets: "financePack",
  accounting_sync: "financePack",
  fixed_assets: "financePack",
  accounting_periods: "financePack",
  recurring_journals: "financePack",
  exchange_rates: "financePack",
  store: "marketplaceBrowsing",
  presence_pages: "webPresencePack",
  seo: "webPresencePack",
  api_keys: "api_keys",
  webhooks: "webhooks",
  settings_insights: "growthPack",
  referrals: "growthPack",
  structure: "compliancePack",
  connectors: "growthPack",
  projects: "agencyPack",
  performance: "agencyPack",
  operations: "agencyPack",
  contracts: "compliancePack",
  legal: "compliancePack",
  evidence: "compliancePack",
  governance: "compliancePack",
  market: "growthPack",
  goals: "growthPack",
  intelligence: "growthPack",
  procurement: "procurement",
  suppliers: "procurement",
  assets: "agencyPack",
  portal: "agencyPack",
  capture: "agencyPack",
  data_inbox: "agencyPack",
  marketing: "contentScheduler",
  content: "growthPack",
  social: "contentScheduler",
  community: "community",
  whatsapp: "inboxPack",
  key_inbox: "inboxPack",
  automations: "automationPack",
  key_flows: "automationPack",
  flow_hubs: "automationPack",
  key_voice: "automationPack",
  key_extras: "automationPack",
};

/** Exhaustive map from every V1HiddenModuleKey to its build-time DormantFeatureFlagKey. */
export const V1_MODULE_FLAG_MAP: Readonly<Record<V1HiddenModuleKey, DormantFeatureFlagKey>> = Object.freeze(
  Object.fromEntries(
    V1_HIDDEN_MODULES.map((m) => [m.key, EXPLICIT_MODULE_FLAGS[m.key as V1HiddenModuleKey] ?? "financePack"]),
  ) as Record<V1HiddenModuleKey, DormantFeatureFlagKey>,
);

export interface ModuleAccessState {
  /** True if the module surface should be shown at all (flag on, switch on, or business has legacy rows). */
  visible: boolean;
  /** True when shown ONLY because the business has legacy rows (read-only view; server enforces writes). */
  readOnly: boolean;
  /** True while waiting for the per-business legacy answer (fail closed: visible is false). */
  loading: boolean;
  /** Release string when the module returns (e.g. "V1.2" or "V1.x"). */
  returnsIn: string;
}

/**
 * Resolve visibility + read-only access for a v1 hidden module.
 * Fail-closed when the build-time flag is off and legacy/settings answers are not yet known.
 */
export function useModuleAccess(module: HiddenModuleKey): ModuleAccessState {
  const flag = V1_MODULE_FLAG_MAP[module];
  const flagOn = isFeatureEnabled(flag);
  const spec = v1HiddenModule(module);
  const returnsIn = spec?.returnsIn ?? "V1.x";
  const hasSwitch = spec?.switch === "advancedCrm";

  // Avoid network calls when the build-time flag already enables the module (dev or explicit flag override).
  const legacy = useLegacyModules(!flagOn);
  const settings = useBusinessSettings(hasSwitch && !flagOn ? undefined : null);

  if (flagOn) {
    return { visible: true, readOnly: false, loading: false, returnsIn };
  }

  if (hasSwitch && settings.status === "ready" && settings.advancedCrm) {
    return { visible: true, readOnly: false, loading: false, returnsIn };
  }

  if (!legacy.known) {
    return { visible: false, readOnly: false, loading: true, returnsIn };
  }

  if (legacy.modules.includes(module)) {
    const readOnly = spec?.legacyAccess !== "read-write";
    return { visible: true, readOnly, loading: false, returnsIn };
  }

  return { visible: false, readOnly: false, loading: false, returnsIn };
}

/** Boolean shorthand for doors that only need to know whether a hidden module should render. */
export function useModuleVisible(module: HiddenModuleKey): boolean {
  return useModuleAccess(module).visible;
}
