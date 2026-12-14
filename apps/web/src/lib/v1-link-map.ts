/**
 * NAV-B-LINKS (Step 7, D-152): web resolver for stored app links (notifications, KEY messages,
 * nudges, saved bookmarks) so clicking an old link to a hidden v1+ screen lands cleanly on its
 * canonical V1 hub instead of a hidden placeholder — unless the module is enabled for this
 * build or business.
 */
import { isHiddenV1AppLink, resolveV1AppLink, v1HiddenModuleForPath, type V1HiddenModuleKey } from "@keyflow/shared";
import { DORMANT_FEATURE_FLAG_KEYS, isFeatureEnabled, type DormantFeatureFlagKey } from "./feature-flags";

export { isHiddenV1AppLink, resolveV1AppLink };

export interface ResolveWebAppLinkOptions {
  /** Legacy module keys the current business already has rows in (optional). */
  legacyModules?: ReadonlyArray<string> | ReadonlySet<string>;
  /** True when the business turned on its per-business Advanced CRM switch. */
  advancedCrm?: boolean;
}

const KNOWN_FLAGS = new Set<string>(DORMANT_FEATURE_FLAG_KEYS);

/**
 * Resolve a stored `/app/...` (or `/me/...`) URL for the current browser environment.
 * If the target belongs to a hidden module that is OFF in this build and not unlocked by
 * legacy records or `advancedCrm`, returns its canonical V1 hub path.
 */
export function resolveWebAppLink(rawPath: string | null | undefined, options?: ResolveWebAppLinkOptions): string {
  if (!rawPath) return "/app/command-center";
  if (!isHiddenV1AppLink(rawPath)) return rawPath;

  const clean = rawPath.trim().split(/[?#]/)[0];
  const hiddenMod = v1HiddenModuleForPath(clean);
  if (hiddenMod) {
    const key = hiddenMod.key as V1HiddenModuleKey;
    if (KNOWN_FLAGS.has(key) && isFeatureEnabled(key as DormantFeatureFlagKey)) {
      return rawPath;
    }
    // Check if development defaults enable dormant modules (non-production build with no explicit disable).
    if (!KNOWN_FLAGS.has(key) && isFeatureEnabled("community")) {
      return rawPath;
    }
    if (hiddenMod.switch === "advancedCrm" && options?.advancedCrm) {
      return rawPath;
    }
    if (options?.legacyModules) {
      const hasLegacy = Array.isArray(options.legacyModules)
        ? options.legacyModules.includes(key)
        : (options.legacyModules as ReadonlySet<string>).has(key);
      if (hasLegacy) return rawPath;
    }
  }

  return resolveV1AppLink(rawPath);
}
