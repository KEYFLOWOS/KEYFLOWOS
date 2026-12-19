import { test, expect, API_URL } from "./journeys/journey-helpers";
import { e2eBaseURL } from "./helpers/workspace";

/**
 * SWP-QUERY-CORS-HEADERS (BUG-071) — browser/live API e2e leg.
 *
 * Server unit proofs live in apps/server/src/app-bootstrap.spec.ts (SWP-CORS-01..04).
 * Here, against the real API (E2E_LIVE=1 via journey-helpers):
 *   1. OPTIONS preflight to /public/events from the web origin requesting
 *      X-Visitor-Id and X-Session-Id succeeds and allows both headers.
 *   2. An unlisted header is NOT echoed back in Access-Control-Allow-Headers.
 *   3. A browser fetch() to POST /public/events carrying X-Visitor-Id and
 *      X-Session-Id completes without a CORS failure.
 */

test.describe("SWP-QUERY-CORS-HEADERS (BUG-071): /public/events CORS preflight", () => {
  test("allows X-Visitor-Id and X-Session-Id without widening to unlisted headers", async ({ request }) => {
    const origin = new URL(e2eBaseURL()).origin;

    const preflight = await request.fetch(`${API_URL}/public/events`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, X-Visitor-Id, X-Session-Id",
      },
    });
    expect([200, 204]).toContain(preflight.status());
    const allowHeaders = (preflight.headers()["access-control-allow-headers"] ?? "").toLowerCase();
    expect(allowHeaders).toContain("x-visitor-id");
    expect(allowHeaders).toContain("x-session-id");

    const widened = await request.fetch(`${API_URL}/public/events`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "X-Visitor-Id, X-Session-Id, X-Unlisted-Probe-Header",
      },
    });
    const widenedAllow = (widened.headers()["access-control-allow-headers"] ?? "").toLowerCase();
    expect(widenedAllow).not.toContain("x-unlisted-probe-header");
  });

  test("browser POST /public/events with X-Visitor-Id and X-Session-Id does not fail CORS", async ({ page }) => {
    await page.goto("/");
    const result = await page.evaluate(async (apiUrl) => {
      try {
        const res = await fetch(`${apiUrl}/public/events`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Visitor-Id": "vis_e2e_cors_probe",
            "X-Session-Id": "sess_e2e_cors_probe",
          },
          body: JSON.stringify({
            visitorId: "vis_e2e_cors_probe",
            sessionId: "sess_e2e_cors_probe",
            events: [{ type: "page_view", path: "/" }],
          }),
        });
        return { ok: true, status: res.status };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }, API_URL);

    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(result.status).toBeLessThan(500);
  });
});
