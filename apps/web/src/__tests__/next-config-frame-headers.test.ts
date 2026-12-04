/**
 * SWP-STORE-FRAME (BUG-056, owner ruling D-186 "framing"): who may show a KeyFlowOS page inside a frame.
 *
 * D-186: other websites may embed the booking and store widgets; the full booking page shows only inside the app.
 * Before this packet next.config.ts headers() sent X-Frame-Options: DENY on every route in production, which blanked
 * the in-app preview of /book/<slug> (store/components/launch-mode.tsx) and both embeddable widgets.
 *
 *   SSF-01 /widgets/cart/<slug> and /widgets/booking/<slug>: CSP frame-ancestors * and no X-Frame-Options.
 *   SSF-02 /book/<slug>: CSP frame-ancestors 'self' (X-Frame-Options SAMEORIGIN for browsers without CSP 3).
 *   SSF-03 everything else (the app, sign-in, payment links, look-alike prefixes such as /widgetsx and /bookings):
 *          X-Frame-Options DENY, and no CSP frame-ancestors that would override it.
 *   SSF-04 the other security headers (nosniff, Referrer-Policy, Permissions-Policy) are kept on the framable routes.
 *   SSF-05 production still sets no Cache-Control on /_next/static (Next owns it; converge-final's removal is kept).
 *
 * The rules are read from the real config and matched as Next matches them: each source compiled by Next's own
 * buildCustomRoute (path-to-regexp, strict, case-insensitive), every matching rule applied in order, a later value
 * replacing an earlier one for the same header. The browser half is e2e/sweep-store-frame.spec.ts.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { createRequire } from "node:module";
import type { NextConfig } from "next";

const require = createRequire(import.meta.url);
const { buildCustomRoute } = require("next/dist/lib/build-custom-route") as {
  buildCustomRoute: (type: "header", route: HeaderRule) => HeaderRule & { regex: string };
};

type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> };

async function loadHeaders(nodeEnv: "production" | "development"): Promise<HeaderRule[]> {
  vi.resetModules();
  const env = process.env as Record<string, string | undefined>;
  const keys = ["NODE_ENV", "SKIP_ENV_VALIDATION", "NEXT_PUBLIC_API_BASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"];
  const prev = Object.fromEntries(keys.map((k) => [k, env[k]]));
  env.NODE_ENV = nodeEnv;
  env.SKIP_ENV_VALIDATION = "1";
  env.NEXT_PUBLIC_API_BASE_URL = "https://api.keyflowos.test";
  env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.keyflowos.test";
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-test";
  try {
    const mod = (await import("../../next.config")) as { default: NextConfig };
    return ((await mod.default.headers?.()) ?? []) as HeaderRule[];
  } finally {
    for (const k of keys) {
      if (prev[k] === undefined) delete env[k];
      else env[k] = prev[k];
    }
  }
}

function resolve(rules: HeaderRule[], pathname: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of rules) {
    const { regex } = buildCustomRoute("header", rule);
    if (new RegExp(regex, "i").test(pathname)) {
      for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
    }
  }
  return out;
}

const frameAncestors = (h: Record<string, string>): string | undefined =>
  h["content-security-policy"]
    ?.split(";")
    .map((d) => d.trim())
    .find((d) => /^frame-ancestors(\s|$)/i.test(d));

const WIDGETS = ["/widgets/cart/demo-shop", "/widgets/booking/demo-shop", "/widgets/cart/demo-shop?theme=light", "/widgets/pay/inv_1"];
const BOOK = ["/book/demo-shop", "/book/x"];
const DENIED = [
  "/",
  "/app",
  "/app/x",
  "/app/store",
  "/app/settings/business",
  "/auth/login",
  "/pay/link/tok_123",
  "/store/demo-shop",
  "/widgetsx",
  "/widgets-evil/cart",
  "/bookings",
  "/booking/x",
  "/app/widgets/cart/x",
  "/app/book/x",
];

describe("SWP-STORE-FRAME: framing headers per route (D-186)", () => {
  afterEach(() => {
    vi.resetModules();
  });

  for (const env of ["production", "development"] as const) {
    it(`SSF-01 ${env}: the widgets may be framed by any site (frame-ancestors *, no X-Frame-Options)`, async () => {
      const rules = await loadHeaders(env);
      for (const route of WIDGETS) {
        const h = resolve(rules, route.split("?")[0]);
        expect(h["x-frame-options"], `${env} ${route} sends no X-Frame-Options`).toBeUndefined();
        expect(frameAncestors(h), `${env} ${route}`).toBe("frame-ancestors *");
      }
    });

    it(`SSF-02 ${env}: the full booking page frames only inside the app (frame-ancestors 'self')`, async () => {
      const rules = await loadHeaders(env);
      for (const route of BOOK) {
        const h = resolve(rules, route);
        expect(frameAncestors(h), `${env} ${route}`).toBe("frame-ancestors 'self'");
        expect(h["x-frame-options"], `${env} ${route}`).toBe("SAMEORIGIN");
      }
    });

    it(`SSF-03 ${env}: every other route keeps X-Frame-Options DENY`, async () => {
      const rules = await loadHeaders(env);
      for (const route of DENIED) {
        const h = resolve(rules, route);
        expect(h["x-frame-options"], `${env} ${route}`).toBe("DENY");
        const fa = frameAncestors(h);
        expect(fa === undefined || fa === "frame-ancestors 'none'", `${env} ${route} has no looser frame-ancestors (${fa})`).toBe(true);
      }
    });

    it(`SSF-04 ${env}: the framable routes keep the other security headers`, async () => {
      const rules = await loadHeaders(env);
      for (const route of [...WIDGETS.map((r) => r.split("?")[0]), ...BOOK]) {
        const h = resolve(rules, route);
        expect(h["x-content-type-options"], `${env} ${route}`).toBe("nosniff");
        expect(h["referrer-policy"], `${env} ${route}`).toBe("strict-origin-when-cross-origin");
        expect(h["permissions-policy"], `${env} ${route}`).toBe("camera=(), microphone=(), geolocation=()");
      }
    });
  }

  it("SSF-05 production sets no Cache-Control on /_next/static or anywhere else", async () => {
    const rules = await loadHeaders("production");
    for (const route of ["/_next/static/chunks/main.js", "/widgets/cart/x", "/book/x", "/app/x"]) {
      expect(resolve(rules, route)["cache-control"], route).toBeUndefined();
    }
  });
});
