import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installInMemoryBroadcastChannel,
  type BroadcastChannelHarness,
} from "./helpers/in-memory-broadcast-channel";
import {
  PENDING_WRITE_KEY_PREFIX,
  PENDING_WRITE_LIVENESS_CHANNEL,
  PENDING_WRITE_LIVENESS_WAIT_MS,
  PENDING_WRITE_TTL_MS,
  checkPendingWrites,
  recordPendingWrite,
} from "@/lib/pending-writes";
import { clearAdminSession, clearStoredBusinessId, selectBusiness } from "@/lib/workspace";
import { apiPost } from "@/lib/api";

const BIZ_A = "11111111-1111-4111-8111-111111111111";
const BIZ_B = "22222222-2222-4222-8222-222222222222";
const PROD_1 = "33333333-3333-4333-8333-333333333333";
const FOREIGN_TAB = "44444444-4444-4444-8444-444444444444";
const OTHER_TAB = "55555555-5555-4555-8555-555555555555";

function makeJwt(sub: string): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/=+$/, "");
  const payload = btoa(JSON.stringify({ sub })).replace(/=+$/, "");
  return `${header}.${payload}.sig`;
}

function pendingKeys(): string[] {
  const out: string[] = [];
  const rawMap = window.localStorage.getItem("kf_pending_writes");
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        out.push(...Object.keys(parsed));
      }
    } catch {
      // ignore
    }
  }
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (k?.startsWith(PENDING_WRITE_KEY_PREFIX)) out.push(k);
  }
  return out;
}

describe("FU-PRODUCT-FORM-LEAVE-WHILE-SAVING: pending-writes scoping, purge, and liveness (items 7 & 7b)", () => {
  let bc: BroadcastChannelHarness;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/app/commerce/products");
    bc = installInMemoryBroadcastChannel();
  });

  afterEach(() => {
    vi.useRealTimers();
    bc.cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("drops unread entries belonging to another member or business, expired entries, and malformed entries", async () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    const now = Date.now();

    // Entry for member B
    const otherMemberKey = `${PENDING_WRITE_KEY_PREFIX}member-b:${BIZ_A}:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
    window.localStorage.setItem(
      otherMemberKey,
      JSON.stringify({ op: "product.update", ids: { businessId: BIZ_A, productId: PROD_1 }, startedAt: now, tab: FOREIGN_TAB }),
    );
    // Entry for business B
    const otherBizKey = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_B}:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`;
    window.localStorage.setItem(
      otherBizKey,
      JSON.stringify({ op: "product.update", ids: { businessId: BIZ_B, productId: PROD_1 }, startedAt: now, tab: FOREIGN_TAB }),
    );
    // Expired entry
    const expiredKey = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_A}:cccccccc-cccc-4ccc-8ccc-cccccccccccc`;
    window.localStorage.setItem(
      expiredKey,
      JSON.stringify({
        op: "product.update",
        ids: { businessId: BIZ_A, productId: PROD_1 },
        startedAt: now - PENDING_WRITE_TTL_MS - 1_000,
        tab: FOREIGN_TAB,
      }),
    );
    // Malformed entry
    const malformedKey = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_A}:dddddddd-dddd-4ddd-8ddd-dddddddddddd`;
    window.localStorage.setItem(malformedKey, "{not-valid-json");

    const reported = await checkPendingWrites(BIZ_A);
    expect(reported).toEqual([]);
    expect(pendingKeys()).toEqual([]);
  });

  it("purges every entry in clearStoredBusinessId()", () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys().length).toBe(1);

    clearStoredBusinessId();
    expect(pendingKeys()).toEqual([]);
  });

  it("purges every entry in clearAdminSession()", () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys().length).toBe(1);

    clearAdminSession();
    expect(pendingKeys()).toEqual([]);
  });

  it("purges every entry in selectBusiness(other)", () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys().length).toBe(1);

    selectBusiness(BIZ_B);
    expect(pendingKeys()).toEqual([]);
  });

  it("records nothing for unlisted writes, non-UUID ids, missing member sub, admin token, or public pages (and never stores / or ?)", async () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));

    // Valid allow-listed write stores no '/' or '?'
    const clearValid = recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys().length).toBe(1);
    const storedVal = window.localStorage.getItem("kf_pending_writes") ?? "";
    expect(storedVal).not.toContain("/");
    expect(storedVal).not.toContain("?");
    clearValid();
    expect(pendingKeys()).toEqual([]);

    // Unlisted route
    recordPendingWrite("POST", `/commerce/businesses/${BIZ_A}/invoices`);
    expect(pendingKeys()).toEqual([]);

    // Non-UUID id
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/not-a-uuid-id`);
    expect(pendingKeys()).toEqual([]);

    // Query string present
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}?secret=1`);
    expect(pendingKeys()).toEqual([]);

    // Missing or malformed member token
    window.localStorage.setItem("kf_token", "not-a-jwt");
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys()).toEqual([]);

    // Admin token present
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    window.localStorage.setItem("kf_admin_token", makeJwt("admin-1"));
    recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys()).toEqual([]);
    window.localStorage.removeItem("kf_admin_token");

    // Public pay-page write with a token-shaped fixture value: assert fetch received it AND zero trace in all storage!
    window.history.replaceState({}, "", "/pay/link/secret-token-fixture-991");
    const payTokenFixture = "pay_tok_fixture_9918273645";
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    await apiPost({
      path: `/commerce/public/pay/${payTokenFixture}/confirm`,
      body: { method: "card" },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0]?.[0] ?? "")).toContain(payTokenFixture);

    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i) ?? "";
        const v = store.getItem(k) ?? "";
        expect(k).not.toContain(payTokenFixture);
        expect(v).not.toContain(payTokenFixture);
      }
    }
  });

  it("7b (i)-(iii): live tab suppresses notice, dead tab reports only after wait, duplicated tab does not report live write", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("kf_token", makeJwt("member-a"));

    // Document 1 starts a write (remains alive on BroadcastChannel)
    vi.resetModules();
    const doc1 = await import("@/lib/pending-writes");
    doc1.recordPendingWrite("PATCH", `/commerce/businesses/${BIZ_A}/products/${PROD_1}`);
    expect(pendingKeys().length).toBe(1);

    // (i) & (iii) Document 2 (fresh module instance = fresh tab id, like a duplicated or second tab) checks while doc1 is alive
    vi.resetModules();
    const doc2 = await import("@/lib/pending-writes");
    const checkLivePromise = doc2.checkPendingWrites(BIZ_A);
    await vi.advanceTimersByTimeAsync(PENDING_WRITE_LIVENESS_WAIT_MS + 10);
    const liveReported = await checkLivePromise;
    expect(liveReported).toEqual([]);
    // Entry still untouched in storage while doc1 is alive
    expect(pendingKeys().length).toBe(1);

    // (ii) Close doc1's BroadcastChannel endpoint to simulate doc1 closing; doc3 checks.
    // Just before wait expires, nothing has resolved yet; once wait expires, entry is reported.
    bc.endpoints[0]?.close();
    vi.resetModules();
    const doc3 = await import("@/lib/pending-writes");
    let settled = false;
    const checkDeadPromise = doc3.checkPendingWrites(BIZ_A).then((res) => {
      settled = true;
      return res;
    });
    await vi.advanceTimersByTimeAsync(PENDING_WRITE_LIVENESS_WAIT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    const deadReported = await checkDeadPromise;
    expect(settled).toBe(true);
    expect(deadReported.length).toBe(1);
    expect(deadReported[0].record.op).toBe("product.update");
    expect(deadReported[0].record.ids.productId).toBe(PROD_1);
  });

  it("7b (iv): when BroadcastChannel is absent, foreign-tab entry is reported", async () => {
    window.localStorage.setItem("kf_token", makeJwt("member-a"));
    const key = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_A}:eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee`;
    window.localStorage.setItem(
      key,
      JSON.stringify({
        op: "product.archive",
        ids: { businessId: BIZ_A, productId: PROD_1 },
        startedAt: Date.now(),
        tab: FOREIGN_TAB,
      }),
    );

    vi.stubGlobal("BroadcastChannel", undefined);
    const reported = await checkPendingWrites(BIZ_A);
    expect(reported.length).toBe(1);
    expect(reported[0].storageKey).toBe(key);
  });

  it("7b (v)-(vi): invalid raw answers are ignored while valid raw answer suppresses notice and never deletes storage entry", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("kf_token", makeJwt("member-a"));

    const keyInvalid = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_A}:11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
    const keyControl = `${PENDING_WRITE_KEY_PREFIX}member-a:${BIZ_A}:22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb`;
    const controlVal = JSON.stringify({
      op: "product.update",
      ids: { businessId: BIZ_A, productId: PROD_1 },
      startedAt: Date.now(),
      tab: OTHER_TAB,
    });
    window.localStorage.setItem(
      keyInvalid,
      JSON.stringify({
        op: "product.update",
        ids: { businessId: BIZ_A, productId: PROD_1 },
        startedAt: Date.now(),
        tab: FOREIGN_TAB,
      }),
    );
    window.localStorage.setItem(keyControl, controlVal);

    // Raw test endpoint: sends malformed / wrong-tab / wrong-shape answers for FOREIGN_TAB,
    // AND a valid answer for OTHER_TAB (positive control proving timely delivery).
    const raw = bc.openRaw(PENDING_WRITE_LIVENESS_CHANNEL);
    raw.addEventListener("message", (ev: Event) => {
      const msg = (ev as MessageEvent).data as { type?: string; tab?: string };
      if (msg?.type !== "ping") return;
      if (msg.tab === FOREIGN_TAB) {
        raw.postMessage({ type: "alive", tab: "not-a-uuid" });
        raw.postMessage({ type: "alive", tab: FOREIGN_TAB, extra: true });
        raw.postMessage({ type: "pong", tab: FOREIGN_TAB });
        raw.postMessage("malformed");
      } else if (msg.tab === OTHER_TAB) {
        raw.postMessage({ type: "alive", tab: OTHER_TAB });
      }
    });

    vi.resetModules();
    const doc = await import("@/lib/pending-writes");
    const promise = doc.checkPendingWrites(BIZ_A);
    await vi.advanceTimersByTimeAsync(PENDING_WRITE_LIVENESS_WAIT_MS + 10);
    const reported = await promise;

    // FOREIGN_TAB reported despite invalid answers; OTHER_TAB suppressed by valid answer
    expect(reported.map((r) => r.storageKey)).toEqual([keyInvalid]);
    // (vi) Valid answer never deletes or modifies the stored entry
    expect(window.localStorage.getItem(keyControl)).toBe(controlVal);
  });

  it("7b (vii): pinged document ignores pings for other tabs and answers pings for its own tab", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("kf_token", makeJwt("member-a"));

    vi.resetModules();
    const doc = await import("@/lib/pending-writes");
    doc.ensurePendingWriteLivenessListener();
    const ownTab = doc.getDocumentTabId();

    const received: unknown[] = [];
    const raw = bc.openRaw(PENDING_WRITE_LIVENESS_CHANNEL);
    raw.addEventListener("message", (ev: Event) => {
      received.push((ev as MessageEvent).data);
    });

    // Ping for another tab -> no answer
    raw.postMessage({ type: "ping", tab: FOREIGN_TAB });
    await Promise.resolve();
    await Promise.resolve();
    expect(received).toEqual([]);

    // Positive control: ping for ownTab -> valid alive reply
    raw.postMessage({ type: "ping", tab: ownTab });
    await Promise.resolve();
    await Promise.resolve();
    expect(received).toEqual([{ type: "alive", tab: ownTab }]);
  });
});
