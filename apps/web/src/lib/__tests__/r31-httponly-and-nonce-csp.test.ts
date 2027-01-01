/**
 * Owner Ruling R31 Verification Suite:
 *   1. Pure synchronous Edge HMAC-SHA256 byte-for-byte parity with Node crypto (`admin-token.util.ts`)
 *   2. Cryptographic Edge Admin Gate (rejects forged/tampered `kf_admin_token` when `ADMIN_JWT_SECRET` is set)
 *   3. Per-request 128-bit cryptographic Nonce CSP (`'nonce-...' 'strict-dynamic'`, zero `'unsafe-inline'` in prod `script-src`)
 *   4. Next.js BFF `HttpOnly` session routes (`/api/auth/session`, `/api/auth/refresh`, `/api/admin/session`, `/api/founder-chamber/unlock`)
 *   5. Service worker (`public/sw.js`) strips Authorization/Cookie headers from IndexedDB `kf-sync-queue`
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hmacSha256Base64Url, verifyHmacSha256Base64Url } from "../auth/edge-hmac-sha256";
import { middleware } from "../../middleware";
import { DELETE as clearAuthSession, GET as getAuthSession, POST as setAuthSession } from "../../app/api/auth/session/route";
import { POST as refreshAuthSession } from "../../app/api/auth/refresh/route";
import { DELETE as clearAdminSessionRoute, POST as setAdminSessionRoute } from "../../app/api/admin/session/route";
import { DELETE as lockFounderChamber, POST as unlockFounderChamber } from "../../app/api/founder-chamber/unlock/route";

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

function signAdminJwt(payload: Record<string, unknown>, secret: string): string {
  const header = b64url({ alg: "HS256", typ: "JWT" });
  const body = b64url(payload);
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function makeUserJwt(sub: string): string {
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
    sub,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig_placeholder`;
}

describe("R31: Edge HMAC-SHA256, Nonce CSP & HttpOnly BFF Cookies", () => {
  const prevEnv = {
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET,
    NODE_ENV: process.env.NODE_ENV,
    KEYFLOW_FOUNDER_CHAMBER_KEY: process.env.KEYFLOW_FOUNDER_CHAMBER_KEY,
  };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (prevEnv.ADMIN_JWT_SECRET === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = prevEnv.ADMIN_JWT_SECRET;
    if (prevEnv.NODE_ENV === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv.NODE_ENV;
    if (prevEnv.KEYFLOW_FOUNDER_CHAMBER_KEY === undefined) delete process.env.KEYFLOW_FOUNDER_CHAMBER_KEY;
    else process.env.KEYFLOW_FOUNDER_CHAMBER_KEY = prevEnv.KEYFLOW_FOUNDER_CHAMBER_KEY;
  });

  it("Edge synchronous HMAC-SHA256 matches Node crypto byte-for-byte (short, long >64B, and Unicode keys)", () => {
    const cases: Array<[string, string]> = [
      ["header.payload", "short-secret"],
      ["a.b.c.d", "x".repeat(120)],
      ["utf8-✓-🚀-payload", "unicode-🔑-secret-key"],
      ["", "empty-message-secret"],
    ];
    for (const [msg, secret] of cases) {
      const nodeSig = crypto.createHmac("sha256", secret).update(msg).digest("base64url");
      const edgeSig = hmacSha256Base64Url(msg, secret);
      expect(edgeSig, msg).toBe(nodeSig);
      expect(verifyHmacSha256Base64Url(msg, nodeSig, secret)).toBe(true);
      expect(verifyHmacSha256Base64Url(msg, `${nodeSig.slice(0, -1)}X`, secret)).toBe(false);
    }
  });

  it("Edge middleware cryptographically verifies kf_admin_token when ADMIN_JWT_SECRET is set and rejects forged/tampered cookies", () => {
    const secret = "r31-edge-test-admin-secret-at-least-32-chars";
    process.env.ADMIN_JWT_SECRET = secret;

    const valid = signAdminJwt(
      { sub: "adm_1", email: "adm@test.local", role: "SUPER_ADMIN", type: "admin", exp: Date.now() + 3600_000 },
      secret,
    );
    const forged = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({
      sub: "adm_1",
      role: "SUPER_ADMIN",
      type: "admin",
      exp: Date.now() + 3600_000,
    })}.forged-signature`;
    const parts = valid.split(".");
    const tampered = `${parts[0]}.${b64url({
      sub: "attacker",
      role: "SUPER_ADMIN",
      type: "admin",
      exp: Date.now() + 3600_000,
    })}.${parts[2]}`;

    const okRes = middleware(
      new NextRequest("https://app.keyflowos.com/admin/users", { headers: { cookie: `kf_admin_token=${valid}` } }),
    );
    expect(okRes.headers.get("location")).toBeNull();
    expect(okRes.headers.get("x-middleware-next")).toBe("1");

    for (const badToken of [forged, tampered]) {
      const badRes = middleware(
        new NextRequest("https://app.keyflowos.com/admin/users", { headers: { cookie: `kf_admin_token=${badToken}` } }),
      );
      expect(badRes.status).toBe(307);
      expect(new URL(badRes.headers.get("location")!).pathname).toBe("/admin/login");
      const setCookie = badRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toMatch(/kf_admin_token=;/i);
      expect(setCookie).toMatch(/HttpOnly/i);
    }
  });

  it("Edge middleware emits unique per-request cryptographic nonces and removes unsafe-inline from production script-src", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const token = makeUserJwt("u_csp_1");

    const r1 = middleware(
      new NextRequest("https://app.keyflowos.com/app/command-center", { headers: { cookie: `kf_token=${token}` } }),
    );
    const r2 = middleware(
      new NextRequest("https://app.keyflowos.com/app/command-center", { headers: { cookie: `kf_token=${token}` } }),
    );

    const n1 = r1.headers.get("x-nonce");
    const n2 = r2.headers.get("x-nonce");
    expect(n1).toBeTruthy();
    expect(n2).toBeTruthy();
    expect(n1).not.toBe(n2);

    const csp = r1.headers.get("content-security-policy") ?? "";
    const scriptDirective = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src ")) ?? "";
    expect(scriptDirective).toContain(`'nonce-${n1}'`);
    expect(scriptDirective).toContain("'strict-dynamic'");
    expect(scriptDirective).not.toContain("'unsafe-inline'");
    expect(scriptDirective).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");

    // Wave 10: Public /auth/* routes also emit unique per-request Nonce CSP without redirecting.
    const authRes1 = middleware(new NextRequest("https://app.keyflowos.com/auth/login"));
    const authRes2 = middleware(new NextRequest("https://app.keyflowos.com/auth/signup"));
    expect(authRes1.headers.get("location")).toBeNull();
    expect(authRes1.headers.get("x-middleware-next")).toBe("1");
    expect(authRes2.headers.get("location")).toBeNull();
    const authNonce1 = authRes1.headers.get("x-nonce");
    const authNonce2 = authRes2.headers.get("x-nonce");
    expect(authNonce1).toBeTruthy();
    expect(authNonce2).toBeTruthy();
    expect(authNonce1).not.toBe(authNonce2);
    const authCsp = authRes1.headers.get("content-security-policy") ?? "";
    const authScript = authCsp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src ")) ?? "";
    expect(authScript).toContain(`'nonce-${authNonce1}'`);
    expect(authScript).toContain("'strict-dynamic'");
    expect(authScript).not.toContain("'unsafe-inline'");

    // Marketing homepage (outside middleware matcher) must use full-document <a> links into /auth/*
    // so navigating from `/` to `/auth/login` or `/auth/signup` replaces the static document CSP
    // with the edge middleware's per-request Nonce CSP instead of keeping `'unsafe-inline'`.
    const homeSrc = fs.readFileSync(path.resolve(__dirname, "../../app/page.tsx"), "utf8");
    expect(homeSrc).not.toMatch(/<Link\b[^>]*href=["']\/auth\//);
    expect(homeSrc).toMatch(/<a\b[^>]*href=["']\/auth\/login["']/);
    expect(homeSrc).toMatch(/<a\b[^>]*href=["']\/auth\/signup["']/);
  });

  it("BFF /api/auth/session stores HttpOnly cookies, never echoes raw tokens on GET, and clears on DELETE", async () => {
    const jwt = makeUserJwt("u_bff_1");
    const badRes = await setAuthSession(
      new NextRequest("https://app.keyflowos.com/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessToken: "not-a-jwt" }),
      }),
    );
    expect(badRes.status).toBe(400);

    const postRes = await setAuthSession(
      new NextRequest("https://app.keyflowos.com/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessToken: jwt, refreshToken: "secret_refresh_value" }),
      }),
    );
    expect(postRes.status).toBe(200);
    const setCookies = postRes.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith("kf_token=") && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c) && /Secure/i.test(c))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("kf_refresh_token=") && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c) && /Secure/i.test(c))).toBe(true);

    const getRes = await getAuthSession(
      new NextRequest("https://app.keyflowos.com/api/auth/session", {
        headers: { cookie: `kf_token=${jwt}; kf_refresh_token=secret_refresh_value` },
      }),
    );
    const meta = (await getRes.json()) as Record<string, unknown>;
    expect(meta).toMatchObject({ authenticated: true, mode: "user", hasRefresh: true, sub: "u_bff_1" });
    expect(JSON.stringify(meta)).not.toContain(jwt);
    expect(JSON.stringify(meta)).not.toContain("secret_refresh_value");

    const delRes = await clearAuthSession(
      new NextRequest("https://app.keyflowos.com/api/auth/session", { method: "DELETE" }),
    );
    expect(delRes.status).toBe(200);
    expect(delRes.headers.getSetCookie().filter((c) => /Max-Age=0/i.test(c) && /HttpOnly/i.test(c))).toHaveLength(3);
  });

  it("BFF /api/auth/refresh rotates HttpOnly cookies server-side without returning raw refreshToken to JS", async () => {
    const rotatedAccess = makeUserJwt("u_rot_1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ accessToken: rotatedAccess, refreshToken: "rotated_secret_refresh", expiresAt: 9999999999 }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const res = await refreshAuthSession(
      new NextRequest("https://app.keyflowos.com/api/auth/refresh", {
        method: "POST",
        headers: { cookie: "kf_refresh_token=old_secret_refresh" },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(JSON.stringify(body)).not.toContain("rotated_secret_refresh");
    expect(JSON.stringify(body)).not.toContain(rotatedAccess);

    const setCookies = res.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith("kf_token=") && /HttpOnly/i.test(c))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("kf_refresh_token=") && /HttpOnly/i.test(c))).toBe(true);
  });

  it("BFF /api/admin/session & /api/founder-chamber/unlock emit strict HttpOnly cookies", async () => {
    const secret = "r31-admin-session-route-secret-value";
    process.env.ADMIN_JWT_SECRET = secret;
    process.env.KEYFLOW_FOUNDER_CHAMBER_KEY = "r31-founder-passkey-1234";

    const forgedRes = await setAdminSessionRoute(
      new NextRequest("https://app.keyflowos.com/api/admin/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessToken: `${b64url({ alg: "HS256" })}.${b64url({ type: "admin", exp: Date.now() + 60_000 })}.bad` }),
      }),
    );
    expect(forgedRes.status).toBe(400);

    const signed = signAdminJwt({ sub: "a1", type: "admin", exp: Date.now() + 60_000 }, secret);
    const okAdmin = await setAdminSessionRoute(
      new NextRequest("https://app.keyflowos.com/api/admin/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accessToken: signed }),
      }),
    );
    expect(okAdmin.status).toBe(200);
    expect(okAdmin.headers.getSetCookie().some((c) => c.startsWith("kf_admin_token=") && /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c))).toBe(true);

    const clearedAdmin = await clearAdminSessionRoute(
      new NextRequest("https://app.keyflowos.com/api/admin/session", { method: "DELETE" }),
    );
    expect(clearedAdmin.headers.getSetCookie().some((c) => c.startsWith("kf_admin_token=;") && /Max-Age=0/i.test(c) && /HttpOnly/i.test(c))).toBe(true);

    const unlockRes = await unlockFounderChamber(
      new Request("https://app.keyflowos.com/api/founder-chamber/unlock", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-proto": "https" },
        body: JSON.stringify({ passkey: "r31-founder-passkey-1234" }),
      }),
    );
    expect(unlockRes.status).toBe(200);
    expect(unlockRes.headers.getSetCookie().some((c) => c.startsWith("kf_founder_chamber=") && /HttpOnly/i.test(c) && /SameSite=Strict/i.test(c) && /Secure/i.test(c))).toBe(true);

    const lockRes = await lockFounderChamber(
      new Request("https://app.keyflowos.com/api/founder-chamber/unlock", { method: "DELETE" }),
    );
    expect(lockRes.headers.getSetCookie().some((c) => c.startsWith("kf_founder_chamber=;") && /Max-Age=0/i.test(c) && /HttpOnly/i.test(c))).toBe(true);
  });

  it("public/sw.js strips Authorization, Cookie, and API-key headers before writing IndexedDB kf-sync-queue", () => {
    const sw = fs.readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
    expect(sw).toContain("SENSITIVE_SYNC_HEADERS");
    expect(sw).toContain("'authorization'");
    expect(sw).toContain("'cookie'");
    expect(sw).toContain("credentials: 'include'");
    expect(sw).not.toContain("headers: Array.from(request.headers.entries()),");
  });
});
