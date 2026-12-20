import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("@/lib/workspace", () => ({
  refreshAccessToken: vi.fn().mockResolvedValue(false),
}));

import {
  API_BASE,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPostOnce,
  apiPostSimple,
  apiPut,
  fetchWithAuthRetry,
} from "@/lib/api";
import { getWritesInFlightCount } from "@/lib/in-flight-writes";
import { refreshAccessToken } from "@/lib/workspace";

const BIZ_ID = "11111111-1111-4111-8111-111111111111";
const PROD_ID = "22222222-2222-4222-8222-222222222222";

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function dispatchBeforeUnload(): boolean {
  const ev = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

describe("FU-PRODUCT-FORM-LEAVE-WHILE-SAVING: transport in-flight write count & census", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    expect(getWritesInFlightCount()).toBe(0);
  });

  const countedCases: Array<{
    name: string;
    invoke: () => Promise<unknown>;
    hasTimeout: boolean;
  }> = [
    {
      name: "apiPost",
      invoke: () => apiPost({ path: `/commerce/businesses/${BIZ_ID}/products`, body: { name: "A" } }),
      hasTimeout: true,
    },
    {
      name: "apiPostSimple",
      invoke: () => apiPostSimple(`/commerce/businesses/${BIZ_ID}/products`, { name: "A" }),
      hasTimeout: true,
    },
    {
      name: "apiPatch",
      invoke: () => apiPatch(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`, { name: "B" }),
      hasTimeout: true,
    },
    {
      name: "apiPut",
      invoke: () => apiPut(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`, { name: "C" }),
      hasTimeout: true,
    },
    {
      name: "apiDelete",
      invoke: () => apiDelete(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`),
      hasTimeout: true,
    },
    {
      name: "fetchWithAuthRetry (POST)",
      invoke: () =>
        fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${BIZ_ID}/products`, {
          method: "POST",
          body: JSON.stringify({ name: "D" }),
        }),
      hasTimeout: false,
    },
  ];

  for (const tc of countedCases) {
    it(`${tc.name} increments count while pending (including across 401 refresh re-send) and drops on settle`, async () => {
      const first = deferred<Response>();
      const second = deferred<Response>();
      let attempt = 0;
      vi.mocked(refreshAccessToken).mockResolvedValueOnce(true);
      vi.stubGlobal(
        "fetch",
        vi.fn(() => {
          attempt += 1;
          return attempt === 1 ? first.promise : second.promise;
        }),
      );

      const pending = tc.invoke();
      expect(getWritesInFlightCount()).toBe(1);
      expect(dispatchBeforeUnload()).toBe(true);

      // 401 triggers refresh + retry: count stays 1 throughout.
      first.resolve(jsonRes({ message: "Unauthorized" }, 401));
      await vi.waitFor(() => expect(attempt).toBe(2));
      expect(getWritesInFlightCount()).toBe(1);
      expect(dispatchBeforeUnload()).toBe(true);

      second.resolve(jsonRes({ ok: true }, 200));
      await pending;
      expect(getWritesInFlightCount()).toBe(0);
      expect(dispatchBeforeUnload()).toBe(false);
    });

    it(`${tc.name} releases count when fetch rejects or throws synchronously`, async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));
      await tc.invoke().catch(() => {});
      expect(getWritesInFlightCount()).toBe(0);

      vi.stubGlobal(
        "fetch",
        vi.fn(() => {
          throw new Error("sync boom");
        }),
      );
      await tc.invoke().catch(() => {});
      expect(getWritesInFlightCount()).toBe(0);
    });

    if (tc.hasTimeout) {
      it(`${tc.name} releases count when the 30s attempt timeout aborts fetch`, async () => {
        vi.useFakeTimers();
        vi.stubGlobal(
          "fetch",
          vi.fn((_url: string, init?: RequestInit) => {
            return new Promise<Response>((_res, rej) => {
              init?.signal?.addEventListener("abort", () => {
                rej(new DOMException("Aborted", "AbortError"));
              });
            });
          }),
        );

        const pending = tc.invoke();
        expect(getWritesInFlightCount()).toBe(1);
        await vi.advanceTimersByTimeAsync(31_000);
        await pending;
        expect(getWritesInFlightCount()).toBe(0);
      });
    }
  }

  it("refused unsendableRequest never counts, apiGet never counts, and opt-outs never count", async () => {
    const gate = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => gate.promise));

    // Unsendable request refused before network
    const refused = await apiPost({ path: "/commerce/businesses//products", body: {} });
    expect(refused.error).toBe("No business selected");
    expect(getWritesInFlightCount()).toBe(0);

    // apiGet never counts
    const getPending = apiGet(`/commerce/businesses/${BIZ_ID}/products`);
    expect(getWritesInFlightCount()).toBe(0);

    // apiPost with nonMutating: true never counts
    const nonMutatingPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/ai/suggest`,
      body: { prompt: "x" },
      nonMutating: true,
    });
    expect(getWritesInFlightCount()).toBe(0);

    // apiPost with init.method GET never counts (FU-PRODUCT-FORM-LEAVE-NOTES)
    const getViaPostPending = apiPost({
      path: `/commerce/businesses/${BIZ_ID}/products`,
      init: { method: "GET" },
    });
    expect(getWritesInFlightCount()).toBe(0);

    // apiPostOnce never counts (sign-out push release, SEC-PFL-4)
    const oncePending = apiPostOnce({
      path: `/identity/businesses/${BIZ_ID}/push/release`,
      body: {},
      authorization: "Bearer tok",
    });
    expect(getWritesInFlightCount()).toBe(0);

    // fetchWithAuthRetry with GET or nonMutating never counts
    const authGetPending = fetchWithAuthRetry(`${API_BASE}/commerce/businesses/${BIZ_ID}/products`, {
      method: "GET",
    });
    const authOptOutPending = fetchWithAuthRetry(
      `${API_BASE}/commerce/businesses/${BIZ_ID}/ai/suggest`,
      { method: "POST", body: "{}" },
      { nonMutating: true },
    );
    expect(getWritesInFlightCount()).toBe(0);

    gate.resolve(jsonRes({ ok: true }, 200));
    await Promise.all([
      getPending,
      nonMutatingPending,
      getViaPostPending,
      oncePending,
      authGetPending,
      authOptOutPending,
    ]);
    expect(getWritesInFlightCount()).toBe(0);
  });

  it("Guard 1 transport census: every request-sending export in lib/api.ts is explicitly classified", () => {
    const apiSource = fs.readFileSync(path.resolve(__dirname, "..", "api.ts"), "utf8");
    const exportedFunctions = [...apiSource.matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/gm)].map(
      (m) => m[1],
    );

    const COUNTED_WRITE_TRANSPORTS = new Set([
      "apiPost",
      "apiPostSimple",
      "apiPatch",
      "apiPut",
      "apiDelete",
      "fetchWithAuthRetry",
    ]);

    const UNCOUNTED_EXPORTS: Record<string, string> = {
      apiGet: "Read-only GET transport.",
      apiPostOnce: "Deliberately uncounted sign-out/push-release one-shot POST (SEC-PFL-4).",
      emitUnauthorizedEvent: "Event helper, sends no network request.",
      isPlanLimitError: "Type guard helper, sends no network request.",
      providerUnavailableOf: "Response inspector helper, sends no network request.",
    };

    const unclassified = exportedFunctions.filter(
      (fn) => !COUNTED_WRITE_TRANSPORTS.has(fn) && !(fn in UNCOUNTED_EXPORTS),
    );
    expect(unclassified).toEqual([]);
  });
});
