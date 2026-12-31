import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  FOUNDER_COOKIE_NAME,
  authorizeFounderRequest,
  resolveSafeRepoFile,
  signFounderSessionToken,
} from "@/lib/founder-chamber/founder-gate";
import {
  extractBearerHeader,
  isKeyEgressDisabled,
  verifyAuthenticatedApiRequest,
} from "@/lib/auth/verify-api-request";
import { GET as dummyAccountsGet, POST as dummyAccountsPost, DELETE as dummyAccountsDelete } from "../founder-chamber/dummy-accounts/route";
import { POST as founderUnlockPost } from "../founder-chamber/unlock/route";
import { GET as voidJournalGet, POST as voidJournalPost } from "../key/void-journal/route";
import { POST as voidLocalPost } from "../key/void-local/route";
import { POST as voidSttPost } from "../key/void-stt/route";
import { POST as voidTtsPost } from "../key/void-tts/route";
import { GET as keyForgeGet, POST as keyForgePost } from "../key-forge/generate/route";
import { GET as keyMeshStatusGet } from "../key-mesh/status/route";
import { GET as keyMeshDevicesGet, POST as keyMeshDevicesPost } from "../key-mesh/devices/route";
import { GET as keyMeshSyncGet, POST as keyMeshSyncPost } from "../key-mesh/sync/route";
import { GET as keyMeshStreamGet } from "../key-mesh/stream/route";
import { GET as keyMeshBundleGet } from "../key-mesh/bundle/route";
import { POST as keyMeshOrchestratePost } from "../key-mesh/orchestrate/route";

const API_ROOT = path.resolve(__dirname, "..");

function walkRouteFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      walkRouteFiles(full, out);
    } else if (entry.name === "route.ts") {
      out.push(path.relative(API_ROOT, full).replace(/\\/g, "/"));
    }
  }
  return out.sort();
}

/**
 * Explicit, shrink-only allowlist of Next.js API routes that do not require an
 * existing authenticated session before running. Every other route under
 * `apps/web/src/app/api/**\/route.ts` MUST enforce auth fail-closed.
 */
const PUBLIC_NEXT_API_ALLOWLIST: Readonly<Record<string, string>> = Object.freeze({
  "actions/route.ts": "410 Gone tombstone",
  "admin/session/route.ts": "R31 BFF HttpOnly admin cookie gate (validates admin JWT + HMAC before setting HttpOnly cookie)",
  "ai/suggest/route.ts": "410 Gone tombstone",
  "auth/refresh/route.ts": "R31 BFF HttpOnly refresh proxy (exchanges HttpOnly kf_refresh_token cookie server-side)",
  "auth/session/route.ts": "R31 BFF HttpOnly session cookie gate (validates JWT shape, sets HttpOnly cookies, never echoes tokens)",
  "bookings/calendar/callback/route.ts": "OAuth callback (verifies provider state)",
  "commerce/gmail/callback/route.ts": "OAuth callback (verifies provider state)",
  "crm/google/callback/route.ts": "OAuth callback (verifies provider state)",
  "drive/callback/route.ts": "OAuth callback (verifies provider state)",
  "founder-chamber/lock/route.ts": "Session logout (clears HttpOnly founder cookie)",
  "founder-chamber/unlock/route.ts": "Credential verification gate (rate-limited + sets HttpOnly cookie)",
  "healthz/route.ts": "Liveness probe (zero secrets or tenant data)",
});

describe("AUDIT-P0-WAVE-1: Next.js App Router API Authentication & Founder Boundary Gate", () => {
  const savedEnv = {
    NODE_ENV: process.env.NODE_ENV,
    KEY_DISABLED: process.env.KEY_DISABLED,
    ALL_MODEL_EGRESS_DISABLED: process.env.ALL_MODEL_EGRESS_DISABLED,
    LLM_DISABLED: process.env.LLM_DISABLED,
    SPEECH_MODELS_DISABLED: process.env.SPEECH_MODELS_DISABLED,
    KEYFLOW_FOUNDER_CHAMBER_KEY: process.env.KEYFLOW_FOUNDER_CHAMBER_KEY,
  };

  afterEach(() => {
    const env = process.env as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
  });

  it("STATIC SURFACE GATE: every non-allowlisted Next.js API route enforces authentication or Founder Chamber authorization", () => {
    const routes = walkRouteFiles(API_ROOT);
    expect(routes.length).toBeGreaterThanOrEqual(30);

    // Shrink-only check: no stale entries in PUBLIC_NEXT_API_ALLOWLIST
    for (const rel of Object.keys(PUBLIC_NEXT_API_ALLOWLIST)) {
      expect(routes, `Stale PUBLIC_NEXT_API_ALLOWLIST entry: ${rel}`).toContain(rel);
    }

    const violations: string[] = [];
    for (const rel of routes) {
      const src = fs.readFileSync(path.join(API_ROOT, rel), "utf8");
      if (rel in PUBLIC_NEXT_API_ALLOWLIST) {
        if (rel === "actions/route.ts" || rel === "ai/suggest/route.ts") {
          expect(src, `${rel} must remain a 410 tombstone`).toContain("status: 410");
        }
        if (rel === "auth/session/route.ts" || rel === "auth/refresh/route.ts" || rel === "admin/session/route.ts") {
          expect(src, `${rel} must enforce httpOnly: true cookies under R31`).toMatch(/httpOnly:\s*true/);
        }
        continue;
      }

      if (rel.startsWith("founder-chamber/") || rel.startsWith("key-mesh/")) {
        if (!src.includes("authorizeFounderRequest(")) {
          violations.push(`${rel}: Founder/Mesh route missing authorizeFounderRequest()`);
        }
      } else {
        const hasAuth =
          src.includes("verifyAuthenticatedApiRequest(") ||
          src.includes("verifyTenantAccessForApiRequest(") ||
          src.includes("authorizeFounderRequest(");
        if (!hasAuth) {
          violations.push(`${rel}: API route missing server-side authentication guard`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("NEGATIVE CONTROL: unauthenticated requests to /api/key/* and /api/key-forge/* fail closed with 401", async () => {
    const unauthReq = (url: string, method = "POST") =>
      new Request(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify({ prompt: "hi", text: "hi" }) : undefined,
      });

    expect((await voidJournalGet(unauthReq("http://localhost/api/key/void-journal", "GET"))).status).toBe(401);
    expect((await voidJournalPost(unauthReq("http://localhost/api/key/void-journal", "POST"))).status).toBe(401);
    expect((await voidLocalPost(unauthReq("http://localhost/api/key/void-local", "POST"))).status).toBe(401);
    expect((await voidSttPost(unauthReq("http://localhost/api/key/void-stt", "POST"))).status).toBe(401);
    expect((await voidTtsPost(unauthReq("http://localhost/api/key/void-tts", "POST"))).status).toBe(401);
    expect((await keyForgeGet(unauthReq("http://localhost/api/key-forge/generate", "GET"))).status).toBe(401);
    expect((await keyForgePost(unauthReq("http://localhost/api/key-forge/generate", "POST"))).status).toBe(401);
  });

  it("NEGATIVE CONTROL: unauthenticated requests to all 6 /api/key-mesh/* routes fail closed with 403", async () => {
    const mk = (url: string, method = "GET") =>
      new Request(url, {
        method,
        headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
        body: method === "POST" ? JSON.stringify({}) : undefined,
      });

    expect((await keyMeshStatusGet(mk("http://localhost/api/key-mesh/status"))).status).toBe(403);
    expect((await keyMeshDevicesGet(mk("http://localhost/api/key-mesh/devices"))).status).toBe(403);
    expect((await keyMeshDevicesPost(mk("http://localhost/api/key-mesh/devices", "POST"))).status).toBe(403);
    expect((await keyMeshSyncGet(mk("http://localhost/api/key-mesh/sync"))).status).toBe(403);
    expect((await keyMeshSyncPost(mk("http://localhost/api/key-mesh/sync", "POST"))).status).toBe(403);
    expect((await keyMeshStreamGet(mk("http://localhost/api/key-mesh/stream"))).status).toBe(403);
    expect((await keyMeshBundleGet(mk("http://localhost/api/key-mesh/bundle"))).status).toBe(403);
    expect((await keyMeshOrchestratePost(mk("http://localhost/api/key-mesh/orchestrate", "POST"))).status).toBe(403);
  });

  it("NEGATIVE CONTROL: /api/founder-chamber/dummy-accounts fails closed with 403 in production on GET, POST, and DELETE", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.KEYFLOW_FOUNDER_CHAMBER_KEY = "prod-founder-test-key-1234";
    const validToken = signFounderSessionToken("founder")!;
    const headers = { "x-founder-session": validToken, "Content-Type": "application/json" };

    expect(
      (await dummyAccountsGet(new Request("http://localhost/api/founder-chamber/dummy-accounts", { headers }))).status,
    ).toBe(403);
    expect(
      (
        await dummyAccountsPost(
          new Request("http://localhost/api/founder-chamber/dummy-accounts", {
            method: "POST",
            headers,
            body: JSON.stringify({ action: "seed" }),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await dummyAccountsDelete(
          new Request("http://localhost/api/founder-chamber/dummy-accounts", {
            method: "DELETE",
            headers,
          }),
        )
      ).status,
    ).toBe(403);
  });

  it("NEGATIVE CONTROL: founder-gate rejects ?founderToken= URL query parameter and accepts HttpOnly cookie or header", async () => {
    process.env.KEYFLOW_FOUNDER_CHAMBER_KEY = "test-founder-secret-9999";
    const validToken = signFounderSessionToken("founder")!;
    expect(validToken).toBeTruthy();

    // URL query token MUST be rejected (prevents proxy/history/Referer leakage)
    const viaQuery = await authorizeFounderRequest(
      new Request(`http://localhost/api/founder-chamber/stream?founderToken=${encodeURIComponent(validToken)}`),
    );
    expect(viaQuery.authorized).toBe(false);

    // HttpOnly cookie MUST succeed
    const viaCookie = await authorizeFounderRequest(
      new Request("http://localhost/api/founder-chamber/stream", {
        headers: { cookie: `${FOUNDER_COOKIE_NAME}=${encodeURIComponent(validToken)}` },
      }),
    );
    expect(viaCookie).toEqual({ authorized: true, via: "passkey-cookie" });

    // Header token MUST succeed
    const viaHeader = await authorizeFounderRequest(
      new Request("http://localhost/api/founder-chamber/graph", {
        headers: { "x-founder-session": validToken },
      }),
    );
    expect(viaHeader).toEqual({ authorized: true, via: "passkey-header" });
  });

  it("SECURITY: resolveSafeRepoFile rejects symlinks escaping repository root", () => {
    const tmpParent = fs.mkdtempSync(path.join(os.tmpdir(), "kf-symlink-test-"));
    try {
      const repoDir = path.join(tmpParent, "repo");
      const outsideFile = path.join(tmpParent, "outside-secret.txt");
      fs.mkdirSync(repoDir, { recursive: true });
      fs.writeFileSync(outsideFile, "TOP_SECRET", "utf8");
      const insideFile = path.join(repoDir, "ok.ts");
      fs.writeFileSync(insideFile, "export const x = 1;\n", "utf8");

      expect(resolveSafeRepoFile("ok.ts", repoDir).ok).toBe(true);

      const linkPath = path.join(repoDir, "escape.ts");
      let symlinkCreated = false;
      try {
        fs.symlinkSync(outsideFile, linkPath);
        symlinkCreated = true;
      } catch {
        // Windows without Developer Mode / SeCreateSymbolicLinkPrivilege cannot create symlinks;
        // verify non-symlink containment still holds and skip only the OS symlink creation step.
      }
      if (symlinkCreated) {
        const res = resolveSafeRepoFile("escape.ts", repoDir);
        expect(res.ok).toBe(false);
      }
    } finally {
      fs.rmSync(tmpParent, { recursive: true, force: true });
    }
  });

  it("SECURITY (R31): /api/founder-chamber/unlock sets HttpOnly SameSite=Strict cookie + ephemeral token and rate-limits brute force at 10 failures", async () => {
    process.env.KEYFLOW_FOUNDER_CHAMBER_KEY = "unlock-secret-key-8888";

    // Valid passkey unlock emits HttpOnly SameSite=Strict kf_founder_chamber cookie under R31
    const okRes = await founderUnlockPost(
      new Request("http://localhost/api/founder-chamber/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.10" },
        body: JSON.stringify({ passkey: "unlock-secret-key-8888" }),
      }),
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${FOUNDER_COOKIE_NAME}=`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=strict/i);
    const okBody = (await okRes.json()) as { ok?: boolean; unlocked?: boolean; sessionToken?: string };
    expect(okBody.ok).toBe(true);
    expect(okBody.unlocked).toBe(true);
    expect(typeof okBody.sessionToken).toBe("string");

    // Verify the client state hook never passes founderToken in URL query strings
    const hookSrc = fs.readFileSync(
      path.resolve(API_ROOT, "../../components/founder-chamber/use-founder-chamber-state.ts"),
      "utf8",
    );
    expect(hookSrc).not.toContain("founderToken=");

    // 10 failed attempts from a distinct IP trigger 429 on attempt 11
    for (let i = 0; i < 10; i++) {
      const failRes = await founderUnlockPost(
        new Request("http://localhost/api/founder-chamber/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.99" },
          body: JSON.stringify({ passkey: "wrong-passkey" }),
        }),
      );
      expect(failRes.status).toBe(403);
    }
    const throttled = await founderUnlockPost(
      new Request("http://localhost/api/founder-chamber/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.99" },
        body: JSON.stringify({ passkey: "unlock-secret-key-8888" }),
      }),
    );
    expect(throttled.status).toBe(429);
  });

  it("SECURITY: verify-api-request enforces all KEY/LLM/Speech kill switches and fails closed with no token", async () => {
    expect(isKeyEgressDisabled("llm")).toBeNull();
    process.env.KEY_DISABLED = "1";
    expect(isKeyEgressDisabled("llm")).toBe("KEY_DISABLED");
    delete process.env.KEY_DISABLED;

    process.env.ALL_MODEL_EGRESS_DISABLED = "true";
    expect(isKeyEgressDisabled("speech")).toBe("ALL_MODEL_EGRESS_DISABLED");
    delete process.env.ALL_MODEL_EGRESS_DISABLED;

    process.env.LLM_DISABLED = "1";
    expect(isKeyEgressDisabled("llm")).toBe("LLM_DISABLED");
    expect(isKeyEgressDisabled("speech")).toBeNull();
    delete process.env.LLM_DISABLED;

    process.env.SPEECH_MODELS_DISABLED = "1";
    expect(isKeyEgressDisabled("speech")).toBe("SPEECH_MODELS_DISABLED");
    expect(isKeyEgressDisabled("llm")).toBeNull();
    delete process.env.SPEECH_MODELS_DISABLED;

    expect(extractBearerHeader(new Request("http://localhost/api/x"))).toBeNull();
    expect(
      extractBearerHeader(new Request("http://localhost/api/x", { headers: { cookie: "kf_token=tok123" } })),
    ).toBe("Bearer tok123");

    const res = await verifyAuthenticatedApiRequest(new Request("http://localhost/api/x"));
    expect(res).toEqual({ authenticated: false, status: 401, error: "Authentication required." });
  });
});
