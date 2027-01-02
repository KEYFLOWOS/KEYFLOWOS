/**
 * Server-only authentication, tenant-membership, and kill-switch guard for
 * Next.js App Router API routes (`apps/web/src/app/api/**`).
 *
 * Pure Node/Web APIs only (never imports `'use client'` modules — CULTURE-001).
 * Fails closed on missing credentials, invalid tokens, or unreachable NestJS API.
 */

export interface VerifiedApiUser {
  id: string;
  email?: string;
  role?: string;
}

export type VerifiedApiAuthResult =
  | { authenticated: true; user: VerifiedApiUser; bearerHeader: string }
  | { authenticated: false; status: 401 | 503; error: string };

export type VerifiedTenantResult =
  | { authorized: true; user: VerifiedApiUser; businessId: string; bearerHeader: string }
  | { authorized: false; status: 401 | 403 | 503; error: string };

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function extractBearerHeader(req: Request): string | null {
  const authHeader = req.headers.get("authorization")?.trim();
  if (authHeader && /^Bearer\s+\S+$/i.test(authHeader)) {
    return authHeader;
  }
  const cookieHeader = req.headers.get("cookie");
  const adminCookie = parseCookieValue(cookieHeader, "kf_admin_token");
  if (adminCookie) return `Bearer ${adminCookie}`;
  const userCookie = parseCookieValue(cookieHeader, "kf_token");
  if (userCookie) return `Bearer ${userCookie}`;
  return null;
}

export function resolveInternalApiBase(): string {
  return (
    process.env.KEYFLOW_API_INTERNAL_URL?.trim() ||
    process.env.KEYFLOW_INTERNAL_API_URL?.trim() ||
    "http://127.0.0.1:3001"
  ).replace(/\/+$/, "");
}

function internalApiBase(): string {
  return resolveInternalApiBase();
}

function isTruthyFlag(val: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes((val ?? "").trim().toLowerCase());
}

/**
 * Enforces KEY global & modality kill-switches inside Next.js server routes so
 * web-tier proxies can never bypass U05-R1 egress switches.
 */
export function isKeyEgressDisabled(kind: "llm" | "speech" | "any" = "any"): string | null {
  if (isTruthyFlag(process.env.KEY_DISABLED)) return "KEY_DISABLED";
  if (isTruthyFlag(process.env.ALL_MODEL_EGRESS_DISABLED)) return "ALL_MODEL_EGRESS_DISABLED";
  if (kind === "llm" && isTruthyFlag(process.env.LLM_DISABLED)) return "LLM_DISABLED";
  if (kind === "speech" && isTruthyFlag(process.env.SPEECH_MODELS_DISABLED)) {
    return "SPEECH_MODELS_DISABLED";
  }
  return null;
}

/**
 * Cryptographically verifies the caller's bearer token against the canonical
 * NestJS backend (`/identity/me` or `/api/admin/auth/me`). Fails closed.
 */
export async function verifyAuthenticatedApiRequest(req: Request): Promise<VerifiedApiAuthResult> {
  const bearerHeader = extractBearerHeader(req);
  if (!bearerHeader) {
    return { authenticated: false, status: 401, error: "Authentication required." };
  }

  const base = internalApiBase();
  let reachable = false;

  for (const endpoint of ["/identity/me", "/api/admin/auth/me"]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${base}${endpoint}`, {
        headers: { Authorization: bearerHeader },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      reachable = true;
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          id?: string;
          email?: string;
          role?: string;
          user?: { id?: string; email?: string; role?: string };
        } | null;
        const userId = data?.id ?? data?.user?.id;
        if (typeof userId === "string" && userId.length > 0) {
          return {
            authenticated: true,
            user: {
              id: userId,
              email: data?.email ?? data?.user?.email,
              role: data?.role ?? data?.user?.role,
            },
            bearerHeader,
          };
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  if (!reachable) {
    return { authenticated: false, status: 503, error: "Authentication service unavailable." };
  }
  return { authenticated: false, status: 401, error: "Invalid or expired session token." };
}

/**
 * Verifies BOTH caller authentication AND explicit business membership against
 * NestJS `/identity/businesses` so a caller can never read or inject another
 * tenant's `businessId` data. Fails closed.
 */
export async function verifyTenantAccessForApiRequest(
  req: Request,
  requestedBusinessId?: string | null,
): Promise<VerifiedTenantResult> {
  const auth = await verifyAuthenticatedApiRequest(req);
  if (!auth.authenticated) {
    return { authorized: false, status: auth.status, error: auth.error };
  }

  const base = internalApiBase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${base}/identity/businesses`, {
      headers: { Authorization: auth.bearerHeader },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { authorized: false, status: 403, error: "Unable to verify business membership." };
    }
    const businesses = (await res.json().catch(() => null)) as Array<{ id?: string }> | null;
    if (!Array.isArray(businesses) || businesses.length === 0) {
      return { authorized: false, status: 403, error: "No authorized workspace found." };
    }

    const allowedIds = new Set(
      businesses
        .map((b) => b?.id)
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0),
    );

    const requested = typeof requestedBusinessId === "string" ? requestedBusinessId.trim() : "";
    if (requested) {
      if (!allowedIds.has(requested)) {
        return { authorized: false, status: 403, error: "Tenant access denied." };
      }
      return {
        authorized: true,
        user: auth.user,
        businessId: requested,
        bearerHeader: auth.bearerHeader,
      };
    }

    const fallbackId = [...allowedIds][0];
    if (!fallbackId) {
      return { authorized: false, status: 403, error: "No authorized workspace found." };
    }
    return {
      authorized: true,
      user: auth.user,
      businessId: fallbackId,
      bearerHeader: auth.bearerHeader,
    };
  } catch {
    clearTimeout(timer);
    return { authorized: false, status: 503, error: "Workspace verification unavailable." };
  }
}
