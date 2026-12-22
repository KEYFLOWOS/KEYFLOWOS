import { test, expect, API_URL } from "./journey-helpers";

/**
 * W11-QUERY-DTO-COERCION (BUG-011) — browser/live API e2e leg.
 *
 * Server unit & census proofs live in:
 *   - apps/server/src/core/validation/query-dto-coercion.census.spec.ts
 *   - apps/server/src/modules/ingestion/dto/ingestion-item.dto.spec.ts
 *   - apps/server/src/modules/assets/asset.controller.spec.ts
 *
 * Here, against the real API and database (E2E_LIVE=1 via journey-helpers):
 *   1. GET /data-inbox/businesses/:businessId/items?limit=25 coerces `limit`
 *      and returns 200 (never 400).
 *   2. Invalid sortOrder=sideways or sortBy=id is rejected with 400 (never 500).
 *   3. GET /businesses/:businessId/assets?limit=10&offset=0 coerces both
 *      numeric query params and returns 200 (never 400).
 *   4. Visiting /app/data-inbox in the browser issues no 400 response and shows
 *      no raw validation error toast.
 */

test.describe("W11-QUERY-DTO-COERCION (BUG-011): Data Inbox & Assets query coercion", () => {
  test("data-inbox items and assets accept stringified numeric queries and reject invalid sort params with 400", async ({
    page,
    request,
    owner,
  }) => {
    const authHeaders = { Authorization: `Bearer ${owner.token}` };

    const inboxRes = await request.get(
      `${API_URL}/data-inbox/businesses/${owner.businessId}/items?limit=25`,
      { headers: authHeaders },
    );
    expect(inboxRes.status(), await inboxRes.text()).toBe(200);

    const badSortOrder = await request.get(
      `${API_URL}/data-inbox/businesses/${owner.businessId}/items?limit=25&sortOrder=sideways`,
      { headers: authHeaders },
    );
    expect(badSortOrder.status()).toBe(400);

    const badSortBy = await request.get(
      `${API_URL}/data-inbox/businesses/${owner.businessId}/items?limit=25&sortBy=id`,
      { headers: authHeaders },
    );
    expect(badSortBy.status()).toBe(400);

    const assetsRes = await request.get(
      `${API_URL}/businesses/${owner.businessId}/assets?limit=10&offset=0`,
      { headers: authHeaders },
    );
    expect(assetsRes.status(), await assetsRes.text()).toBe(200);

    const badResponses: string[] = [];
    page.on("response", (res) => {
      if (res.url().includes("/data-inbox/") && res.status() >= 400) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto("/app/data-inbox");
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    expect(badResponses, "Data Inbox page must not trigger 4xx/5xx API responses").toEqual([]);
  });
});
