/**
 * NAV-B-LINKS / NAV-B-LINKS-KEY (Step 7, D-152): single canonical map from hidden/deferred
 * `/app/...` routes to their live V1 hub destinations.
 *
 * Read by:
 *   - `apps/server/src/core/navigation/app-link-census.spec.ts` (server emitter census)
 *   - `apps/web/src/lib/v1-link-map.ts` (web resolver for stored notifications, KEY messages, nudges)
 *   - server emitters remapped onto V1 hub paths.
 */
import { V1_HIDDEN_MODULES, v1HiddenModuleForPath } from "./v1-modules";

const DELIVERY_OPS_ROUTES: Record<string, string> = Object.fromEntries(
  (V1_HIDDEN_MODULES.find((m) => m.tables.some((t) => t.table === "delivery_notes"))?.routes ?? []).map((r) => [
    r,
    "/app/inventory",
  ]),
);

/**
 * Prefix map: hidden route prefix -> canonical V1 hub path.
 * Longest-prefix match wins (exact page matches handled for `/app/key` so `/app/key/chat` stays intact).
 */
export const V1_LINK_REMAP: Readonly<Record<string, string>> = Object.freeze({
  ...DELIVERY_OPS_ROUTES,
  // Customers
  "/app/crm/deals": "/app/crm/contacts",
  "/app/crm/accounts": "/app/crm/contacts",
  "/app/crm/sequences": "/app/crm/contacts",
  "/app/crm/intelligence": "/app/crm/contacts",
  "/app/crm/network": "/app/crm/contacts",
  "/app/crm/pipeline": "/app/commerce?tab=quotes",
  "/app/sales-team": "/app/crm/contacts",
  "/app/call-tasks": "/app/crm/contacts",
  "/app/helpdesk": "/app/crm/contacts",
  "/app/people-flow": "/app/crm/contacts",

  // Sales
  "/app/retainers": "/app/commerce",
  "/app/contracts": "/app/commerce",

  // Schedule
  "/app/events": "/app/bookings",
  "/app/time-tracking": "/app/bookings",
  "/app/temporal-flow": "/app/bookings",

  // Money
  "/app/payroll": "/app/money",
  "/app/budgeting": "/app/money",
  "/app/accounting": "/app/money",
  "/app/money/books": "/app/money",
  "/app/finance/fixed-assets": "/app/money",
  "/app/finance/accounting-periods": "/app/money",
  "/app/finance/recurring-journals": "/app/money",
  "/app/finance/exchange-rates": "/app/money",

  // Inventory
  "/app/procurement": "/app/inventory",

  // Your page / Storefront
  "/app/presence/pages": "/app/store",
  "/app/seo": "/app/store",
  "/app/marketing": "/app/store",
  "/app/communicate": "/app/store",
  "/app/content-ops": "/app/store",
  "/app/social": "/app/store",
  "/app/marketing-flow": "/app/store",
  "/app/market": "/app/store",
  "/app/assets": "/app/store",
  "/app/portal": "/app/store",
  "/app/marketplace": "/app/store",
  "/me/refer": "/app/store",

  // Settings & Compliance
  "/app/settings/developers": "/app/settings",
  "/app/settings/webhooks": "/app/settings",
  "/app/settings/insights": "/app/settings",
  "/app/settings/conversion": "/app/settings",
  "/app/structure": "/app/settings/team",
  "/app/performance": "/app/settings/team",
  "/app/legal": "/app/settings/compliance",
  "/app/evidence": "/app/settings/compliance",
  "/app/governance-flow": "/app/settings/compliance",
  "/app/whatsapp": "/app/key-connect",

  // Today / Command Center
  "/app/projects": "/app/command-center",
  "/app/work/projects": "/app/command-center",
  "/app/plans": "/app/command-center",
  "/app/change-orders": "/app/command-center",
  "/app/operations": "/app/command-center",
  "/app/operations-flow": "/app/command-center",
  "/app/goals": "/app/command-center",
  "/app/intelligence": "/app/command-center",
  "/app/community": "/app/command-center",
  "/app/learn": "/app/command-center",

  // KEY & Automations
  "/app/inbox": "/app/key/chat",
  "/app/key-inbox": "/app/key/chat",
  "/app/capture": "/app/key/chat",
  "/app/data-inbox": "/app/key/chat",
  "/app/key-modes": "/app/key/chat",
  "/app/key/voice-sessions": "/app/key/chat",
  "/app/key/voice-settings": "/app/key/chat",
  "/app/flows": "/app/key-autonomy",
  "/app/automations": "/app/key-autonomy",
  "/app/workflows": "/app/key-autonomy",
  "/app/key-flows": "/app/key-autonomy",
});

/** Single-page remaps (exact pathname match only; sub-routes like /app/key/chat stay live). */
export const V1_EXACT_PAGE_REMAP: Readonly<Record<string, string>> = Object.freeze({
  "/app/key": "/app/key/chat",
});

function stripTrailingSlashes(pathname: string): string {
  let end = pathname.length;
  while (end > 1 && pathname.charCodeAt(end - 1) === 47) end--;
  return pathname.slice(0, end) || "/";
}

/** True when `rawPath` targets a hidden v1+ route or retired `?tab=pipeline` tab. */
export function isHiddenV1AppLink(rawPath: string): boolean {
  if (!rawPath || typeof rawPath !== "string") return false;
  const trimmed = rawPath.trim();
  const [pathOnly, queryAndHash = ""] = trimmed.split(/[?#]/, 2);
  const clean = stripTrailingSlashes(pathOnly);

  if (queryAndHash.includes("tab=pipeline")) return true;
  if (clean === "/app/work/projects" || clean.startsWith("/app/work/projects/")) return true;
  if (clean === "/app/money/books" || clean.startsWith("/app/money/books/")) return true;
  if (clean === "/app/crm/pipeline" || clean.startsWith("/app/crm/pipeline/")) return true;
  return v1HiddenModuleForPath(clean) !== undefined;
}

/**
 * Remap any hidden/deferred `/app/...` (or `/me/refer`) link to its canonical V1 hub path.
 * Live V1 routes (like `/app/commerce`, `/app/bookings`, `/app/key/chat`) pass through unchanged,
 * except `?tab=pipeline` which remaps to `/app/commerce?tab=quotes`.
 */
export function resolveV1AppLink(rawPath: string): string {
  if (!rawPath || typeof rawPath !== "string") return rawPath;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/app") && !trimmed.startsWith("/me/")) return rawPath;

  const qIdx = trimmed.indexOf("?");
  const hIdx = trimmed.indexOf("#");
  const splitIdx =
    qIdx >= 0 && hIdx >= 0 ? Math.min(qIdx, hIdx) : qIdx >= 0 ? qIdx : hIdx;
  const pathOnly = splitIdx >= 0 ? trimmed.slice(0, splitIdx) : trimmed;
  const suffix = splitIdx >= 0 ? trimmed.slice(splitIdx) : "";
  const clean = stripTrailingSlashes(pathOnly);

  // Remap legacy ?tab=pipeline onto Sales > Quotes
  if (suffix.includes("tab=pipeline") && (clean === "/app/commerce" || clean === "/app/crm/pipeline")) {
    return "/app/commerce?tab=quotes";
  }

  // Exact single-page remap (e.g. /app/key -> /app/key/chat without touching /app/key/chat)
  if (Object.prototype.hasOwnProperty.call(V1_EXACT_PAGE_REMAP, clean)) {
    return V1_EXACT_PAGE_REMAP[clean];
  }

  // Longest-prefix match in V1_LINK_REMAP
  let bestPrefix = "";
  let bestTarget: string | null = null;
  for (const [prefix, target] of Object.entries(V1_LINK_REMAP)) {
    if ((clean === prefix || clean.startsWith(`${prefix}/`)) && prefix.length > bestPrefix.length) {
      bestPrefix = prefix;
      bestTarget = target;
    }
  }

  if (bestTarget) {
    // Preserve ?mode=... when remapping /app/key-modes to /app/key/chat
    if (bestPrefix === "/app/key-modes" && suffix.startsWith("?mode=")) {
      return `${bestTarget}${suffix}`;
    }
    return bestTarget;
  }

  return rawPath;
}
