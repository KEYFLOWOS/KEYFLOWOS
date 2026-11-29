/**
 * P415 (FU-MIC-PERMISSIONS-POLICY-BLOCKS-VOICE, D-303, Owner Ruling Option A #273 7257301298):
 *
 * Ensures `apps/web/next.config.ts` allows `microphone=(self)` and `camera=(self)`
 * ONLY on authenticated `/app` and `/app/:path*` routes (for KEY voice input and
 * contact/receipt camera capture), while keeping `camera=(), microphone=(), geolocation=()`
 * locked down on all public routes (including look-alike prefixes such as `/apple`
 * and `/app-public`), in both production and development modes.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { createRequire } from "node:module";
import type { NextConfig } from "next";

const require = createRequire(import.meta.url);
const { match: pathMatch } = require("next/dist/compiled/path-to-regexp") as {
  match: (pattern: string) => (pathname: string) => false | object;
};

type HeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

async function loadHeadersForEnv(nodeEnv: "production" | "development"): Promise<HeaderRule[]> {
  vi.resetModules();
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSkip = process.env.SKIP_ENV_VALIDATION;
  const prevApi = process.env.NEXT_PUBLIC_API_BASE_URL;
  const prevSupaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSupaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NODE_ENV = nodeEnv;
  process.env.SKIP_ENV_VALIDATION = "1";
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.keyflowos.test";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.keyflowos.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test";
  try {
    const mod = (await import("../../next.config")) as { default: NextConfig };
    const rules = (await mod.default.headers?.()) ?? [];
    return rules as HeaderRule[];
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevSkip === undefined) delete process.env.SKIP_ENV_VALIDATION;
    else process.env.SKIP_ENV_VALIDATION = prevSkip;
    if (prevApi === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = prevApi;
    if (prevSupaUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupaUrl;
    if (prevSupaKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevSupaKey;
  }
}

/**
 * Evaluate Next.js header rules in declaration order: later matching rules
 * override earlier values for the same case-insensitive header key.
 */
function resolveHeaders(rules: HeaderRule[], pathname: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of rules) {
    const matcher = pathMatch(rule.source);
    if (matcher(pathname)) {
      for (const h of rule.headers) {
        out[h.key.toLowerCase()] = h.value;
      }
    }
  }
  return out;
}

const APP_ROUTES = [
  "/app",
  "/app/command-center",
  "/app/key/chat",
  "/app/crm/contacts",
  "/app/keyflow-command",
];

const PUBLIC_ROUTES = [
  "/",
  "/pricing",
  "/auth/login",
  "/auth/signup",
  "/pay/link/tok_123",
  "/store/demo-shop",
  "/book/demo-shop",
  "/apple",
  "/app-public",
  "/app2/foo",
];

describe("P415: Permissions-Policy allows mic+camera=(self) on /app* only", () => {
  afterEach(() => {
    vi.resetModules();
  });

  for (const env of ["production", "development"] as const) {
    it(`allows camera=(self) and microphone=(self) on authenticated /app routes in ${env}`, async () => {
      const rules = await loadHeadersForEnv(env);
      for (const route of APP_ROUTES) {
        const headers = resolveHeaders(rules, route);
        expect(headers["permissions-policy"], `${env} ${route}`).toBe(
          "camera=(self), microphone=(self), geolocation=()",
        );
        expect(headers["x-frame-options"], `${env} ${route} keeps X-Frame-Options`).toBe("DENY");
        expect(headers["x-content-type-options"], `${env} ${route} keeps nosniff`).toBe("nosniff");
        expect(headers["referrer-policy"], `${env} ${route} keeps Referrer-Policy`).toBe(
          "strict-origin-when-cross-origin",
        );
      }
    });

    it(`keeps camera=(), microphone=(), geolocation=() denied on all public routes in ${env}`, async () => {
      const rules = await loadHeadersForEnv(env);
      for (const route of PUBLIC_ROUTES) {
        const headers = resolveHeaders(rules, route);
        expect(headers["permissions-policy"], `${env} ${route}`).toBe(
          "camera=(), microphone=(), geolocation=()",
        );
      }
    });
  }
});
