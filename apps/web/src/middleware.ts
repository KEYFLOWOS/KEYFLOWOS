import { NextRequest, NextResponse } from "next/server";
import { ADMIN_LOGIN_PATH, isAdminLoginPath, isAdminTokenUsable } from "./lib/admin-session";

const TOKEN_COOKIE = "kf_token";
const LOGIN_PATH = "/auth/login";
/**
 * The admin session's cookies, as admin/login/page.tsx writes them and
 * clearAdminSession (lib/workspace.ts ADMIN_SESSION_KEYS) clears them. A refusal
 * clears all three.
 */
const ADMIN_TOKEN_COOKIE = "kf_admin_token";
const ADMIN_SESSION_COOKIES = [ADMIN_TOKEN_COOKIE, "kf_admin_user_cache", "kf_auth_mode"] as const;

/**
 * Decode a base64url-encoded JWT segment. Edge middleware has atob but not
 * Buffer, so we do the base64url → base64 conversion manually.
 */
function base64UrlDecode(segment: string): string {
  const padding = "=".repeat((4 - (segment.length % 4)) % 4);
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/") + padding;
  return atob(base64);
}

/**
 * Lightweight sanity check on the session cookie. We cannot verify the
 * signature in the edge runtime without the Supabase JWT secret/JWKS, but
 * we can reject malformed or expired tokens immediately so users with stale
 * cookies are sent to sign-in instead of hitting API 401s.
 */
function isTokenExpiredOrInvalid(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    // Reject empty header, payload, or signature segments.
    if (!parts[0] || !parts[1] || !parts[2] || parts[2].trim().length === 0) return true;
    const header = JSON.parse(base64UrlDecode(parts[0])) as Record<string, unknown>;
    if (!header || typeof header !== "object") return true;
    const payload = JSON.parse(base64UrlDecode(parts[1])) as Record<string, unknown>;
    if (!payload || typeof payload !== "object") return true;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return true;
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.nbf === "number" && Number.isFinite(payload.nbf) && payload.nbf > now + 60) {
      return true;
    }
    return payload.exp < now - 60; // 60 second clock-skew leeway
  } catch (__nfErr) { console.warn(`[middleware] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return true;
  }
}

/**
 * Navigation Overhaul Redirects
 *
 * Maps reorganized URLs to their new counterparts.
 * Only URLs that have been MOVED (not pages with real existing content) are redirected.
 */
const REDIRECTS: Record<string, string> = {
  // The /app/build/* tree was eleven ModuleShell pages — tab strips with no
  // content and no data source — and settings redirected into it. So
  // /app/settings/ai sent a 793-line AI preferences screen to a 25-line empty
  // frame, /app/settings/compliance sent 218 lines to another, and
  // /app/settings sent the whole area to a third.
  //
  // An earlier fix here removed the blanket prefix rule and kept these three
  // because their targets EXISTED. Existing was the wrong test: a shell passes
  // it. The tree is deleted and the redirects with it; the real screens live
  // under /app/settings and are served there.
  //
  // Money hub consolidation — finance merged into /app/money
  "/app/finance": "/app/money",
  "/app/finance/cashflow": "/app/money",
  "/app/accounting": "/app/money/books",
};
/**
 * Prefix redirects — only for paths that have truly moved.
 *
 * EMPTY, deliberately, and it should stay that way.
 *
 * It used to contain `"/app/settings/": "/app/build/system/"`. There are 21
 * screens under /app/settings and exactly five under /app/build/system, so
 * seventeen of them redirected to a URL with no page and returned a hard 404 —
 * including by typing the address, because middleware runs before routing.
 * 5,438 lines of finished settings code, unreachable by any means:
 *
 *   team 1014 · output-templates 680 · webhooks 626 · custom-fields 528
 *   ai-control 479 · notifications 466 · templates 314 · insights 225
 *   autonomy 213 · privacy 206 · conversion 168 · invite 161 · security 158
 *   catalog 103 · business 65 · billing 18 · profile 14
 *
 * Two of them were linked from the main nav — "Account" (/app/settings/profile)
 * and "Team" (/app/settings/team) — and "Account" is in the startup disclosure
 * allowlist, so a brand-new user clicking it landed on a 404.
 *
 * A prefix rule cannot express "these three moved and those seventeen did not",
 * which is exactly the shape of this migration. Per-path entries in REDIRECTS
 * can, and middleware-redirect-targets.spec.ts now asserts every destination
 * resolves to a real page — so a half-finished move fails a test instead of
 * deleting a third of the settings area.
 */
const PREFIX_REDIRECTS: Record<string, string> = {};

function getRedirect(pathname: string, search: string): string | null {
  const exactDest = REDIRECTS[pathname];
  if (exactDest) {
    return exactDest + search;
  }

  for (const [prefix, dest] of Object.entries(PREFIX_REDIRECTS)) {
    if (pathname.startsWith(prefix)) {
      const remainder = pathname.slice(prefix.length);
      return dest + remainder + search;
    }
  }

  return null;
}

/**
 * Edge middleware that gates `/app/*` routes and handles navigation redirects.
 *
 * Redirects run first (so moved URLs map to new URLs), then auth gating applies
 * to the destination.
 *
 * `/admin/*` (except /admin/login) is gated separately, on the admin session
 * cookie rather than the user's (RR-ADMIN-SHELL-SERVER-GATE).
 */
/** The pathname with only its valid ASCII escapes (%00-%7F) decoded; never throws. */
function decodeAsciiEscapes(pathname: string): string {
  return pathname.replace(/%([0-7][0-9A-Fa-f])/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * R31: Generate a 128-bit cryptographic per-request CSP nonce synchronously
 * using Web Crypto (`crypto.getRandomValues`), compatible with Edge & Node.
 */
function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * R31: Build a strict per-request nonce Content-Security-Policy for authenticated
 * `/app/*` and `/admin/*` shells — removing `'unsafe-inline'` from `script-src`
 * in production in favor of `'nonce-<random>' 'strict-dynamic'`.
 */
function buildNonceCsp(nonce: string): string {
  const isProd = process.env.NODE_ENV === "production";
  const configuredApiOrigin = (() => {
    try {
      const raw = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
      if (!raw || raw.startsWith("/")) return "";
      return new URL(raw).origin;
    } catch {
      return "";
    }
  })();
  const allowLoopbackHttp =
    !isProd ||
    configuredApiOrigin.startsWith("http://localhost") ||
    configuredApiOrigin.startsWith("http://127.0.0.1") ||
    configuredApiOrigin.endsWith(".test.local");
  const extraConnect = [
    configuredApiOrigin,
    ...(allowLoopbackHttp
      ? ["http://localhost:*", "http://127.0.0.1:*", "ws://localhost:*", "ws://127.0.0.1:*"]
      : []),
  ]
    .filter(Boolean)
    .join(" ");
  const extraImg = [
    configuredApiOrigin,
    ...(allowLoopbackHttp ? ["http://localhost:*", "http://127.0.0.1:*"] : []),
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    isProd
      ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`,
    "style-src 'self' 'unsafe-inline'",
    extraImg ? `img-src 'self' data: blob: https: ${extraImg}` : "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "media-src 'self' blob: https:",
    "worker-src 'self' blob:",
    extraConnect ? `connect-src 'self' https: wss: ${extraConnect}` : "connect-src 'self' https: wss:",
    "frame-src 'self' https:",
    "frame-ancestors 'none'",
    ...(isProd && !allowLoopbackHttp ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function nextWithNonceCsp(req: NextRequest): NextResponse {
  const nonce = generateCspNonce();
  const csp = buildNonceCsp(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("x-nonce", nonce);
  return res;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // 0. Admin shell gating runs first, on the DECODED pathname: Next routes
  // /%61dmin/users and /admin%2Fusers to the admin pages too, so a raw-path
  // check would let them fall through to the /app rules (where a user's
  // kf_token passes). A pathname that cannot be decoded is refused, closed,
  // when it is an /admin path, judged with its valid ASCII escapes decoded
  // (so /%61dmin/%ZZ counts); any other keeps its own rules (COR-2).
  // Every /admin page except the login page requires an unexpired
  // admin-shaped (and HMAC-verified when ADMIN_JWT_SECRET is set)
  // kf_admin_token cookie (lib/admin-session.ts); otherwise the shell's HTML
  // is not served: redirect to /admin/login and clear the admin session's cookies.
  let decoded: string | null;
  try {
    decoded = decodeURIComponent(pathname);
  } catch (__nfErr) { console.warn(`[middleware] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    decoded = null;
  }
  const underAdmin = (p: string) => p === "/admin" || p.startsWith("/admin/");
  if (underAdmin(decoded ?? decodeAsciiEscapes(pathname))) {
    if (decoded !== null && isAdminLoginPath(decoded)) {
      return nextWithNonceCsp(req);
    }
    if (decoded !== null && isAdminTokenUsable(req.cookies.get(ADMIN_TOKEN_COOKIE)?.value)) {
      return nextWithNonceCsp(req);
    }
    const adminLogin = req.nextUrl.clone();
    adminLogin.pathname = ADMIN_LOGIN_PATH;
    adminLogin.search = "";
    const refused = NextResponse.redirect(adminLogin);
    const secure = process.env.NODE_ENV === "production" || req.nextUrl.protocol === "https:";
    for (const name of ADMIN_SESSION_COOKIES) {
      refused.cookies.set(name, "", {
        maxAge: 0,
        path: "/",
        httpOnly: name === ADMIN_TOKEN_COOKIE,
        sameSite: "lax",
        secure,
      });
    }
    return refused;
  }

  // 0b. Public /auth/* routes (login, signup, reset, callback) pass straight
  // through with a per-request 128-bit cryptographic Nonce CSP so login/signup
  // pages never fall back to static `'unsafe-inline'` scripts.
  const underAuth = (p: string) => p === "/auth" || p.startsWith("/auth/");
  if (underAuth(decoded ?? decodeAsciiEscapes(pathname))) {
    return nextWithNonceCsp(req);
  }

  // Skip Next.js internal routes and known static assets. A broad `.` check
  // would let dotted application routes (e.g. /app/reports.v2) bypass auth,
  // so we only allow-list specific file extensions.
  const PUBLIC_FILE_EXTENSION = /\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|json|woff|woff2|ttf|otf|eot|mp4|webm|pdf)$/i;
  if (pathname.startsWith("/app/_next") || PUBLIC_FILE_EXTENSION.test(pathname)) {
    return NextResponse.next();
  }

  // 1. Navigation redirects (overhaul) — only for truly moved pages
  const redirectDest = getRedirect(pathname, search);
  if (redirectDest) {
    return NextResponse.redirect(new URL(redirectDest, req.url), 308);
  }

  // 2. Auth gating — all /app/* routes require authentication.
  // Onboarding is part of the authenticated app shell; sign-up/sign-in flows
  // redirect authenticated users into it.
  const tokenCookie = req.cookies.get(TOKEN_COOKIE)?.value;
  if (tokenCookie && !isTokenExpiredOrInvalid(tokenCookie)) {
    return nextWithNonceCsp(req);
  }

  const url = req.nextUrl.clone();
  url.pathname = LOGIN_PATH;
  url.search = "";
  url.searchParams.set("from", pathname + (search || ""));
  const response = NextResponse.redirect(url);
  // Prevent Next.js App Router / browser caches from replaying a stale 307 redirect
  // back to /auth/login on the first navigation after signing in.
  response.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  response.headers.set("Vary", "Cookie");
  // Clear the stale/malformed cookie so the next request doesn't carry it.
  response.cookies.set(TOKEN_COOKIE, "", {
    maxAge: 0,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
  });
  return response;
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*", "/auth/:path*"],
};
