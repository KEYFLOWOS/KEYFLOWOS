/**
 * The admin session's token, as the web sees it. Edge-safe: no window, no Buffer
 * (atob only), so both the edge middleware and the browser use it.
 *
 * buildAdminToken (apps/server/src/core/auth/admin-token.util.ts) issues
 * `header.payload.signature` with payload.type "admin" and payload.exp in
 * MILLISECONDS (Date.now() + 24h). The HMAC cannot be checked here (the secret
 * stays on the server), so a usable shape grants nothing: it only decides
 * whether the admin shell is served (middleware.ts) and whether the Owner
 * Console link is offered (useAppLayout). Every admin read still goes to the
 * API, where AuthGuard + AdminGuard decide.
 */
import { verifyHmacSha256Base64Url } from "./auth/edge-hmac-sha256";

export const ADMIN_LOGIN_PATH = "/admin/login";

function base64UrlDecode(segment: string): string {
  const padding = "=".repeat((4 - (segment.length % 4)) % 4);
  return atob(segment.replace(/-/g, "+").replace(/_/g, "/") + padding);
}

/**
 * Three parts, payload.type "admin", numeric payload.exp (ms) still ahead of `now`.
 * Under R31, when `ADMIN_JWT_SECRET` (or explicit `options.secret`) is configured in the
 * Edge/Node runtime, also cryptographically verifies the HS256 signature synchronously
 * using constant-time HMAC-SHA256 (matching `apps/server/src/core/auth/admin-token.util.ts`).
 */
export function isAdminTokenUsable(
  token: string | null | undefined,
  now: number = Date.now(),
  options?: { secret?: string },
): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const [headerSeg, payloadSeg, sigSeg] = parts;
    if (!headerSeg || !payloadSeg || !sigSeg?.trim()) return false;

    const secret =
      options?.secret ??
      (typeof process !== "undefined" ? process.env?.ADMIN_JWT_SECRET?.trim() : "");
    if (secret) {
      if (!verifyHmacSha256Base64Url(`${headerSeg}.${payloadSeg}`, sigSeg, secret)) {
        return false;
      }
    }

    const payload = JSON.parse(base64UrlDecode(payloadSeg)) as Record<string, unknown>;
    if (payload.type !== "admin") return false;
    return typeof payload.exp === "number" && payload.exp > now;
  } catch (__nfErr) { console.warn(`[admin-session] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return false;
  }
}

/** /admin/login or /admin/login/: the one admin page served without an admin session. */
export function isAdminLoginPath(pathname: string): boolean {
  return pathname === ADMIN_LOGIN_PATH || pathname === `${ADMIN_LOGIN_PATH}/`;
}
