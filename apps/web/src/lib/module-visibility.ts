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
import { isFeatureEnabled } from "./feature-flags";

/** The modules v1 hides behind a flag. */
export type HiddenModuleKey = "procurement";

export function useModuleVisible(module: HiddenModuleKey): boolean {
  return isFeatureEnabled(module);
}
