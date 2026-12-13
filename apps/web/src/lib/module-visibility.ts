/**
 * Whether a module v1 does not promise is shown at all (W11-WEB-INVENTORY-REFUSALS, BUG-057; owner ruling D-152,
 * "hide the screens v1 does not promise").
 *
 * Flag-only for now: a hidden module's doors render only when its build-time flag in lib/feature-flags.ts is on (off
 * in production, on in development, NEXT_PUBLIC_FF_<KEY> overrides). NAV-B-HIDE reuses the same flags for its
 * layouts and upgrades this hook to also read the per-business legacy-modules list, so a business that already has
 * records in a hidden module (purchase orders, say) still sees them read-only. Callers ask this hook, never the flag
 * map, so that upgrade reaches every door at once.
 */
import type { V1HiddenModuleKey } from "@keyflow/shared";
import { isFeatureEnabled } from "./feature-flags";

/** The v1 hidden modules (packages/shared v1-modules.ts) that have a build-time flag here so far; NAV-B-HIDE widens it. */
export type HiddenModuleKey = Extract<V1HiddenModuleKey, "procurement" | "waitlist" | "api_keys" | "webhooks">;

export function useModuleVisible(module: HiddenModuleKey): boolean {
  return isFeatureEnabled(module);
}
