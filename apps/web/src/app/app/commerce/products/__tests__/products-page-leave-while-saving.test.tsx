/**
 * FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (RND-PRODUCT-FORM-LEAVE-WHILE-SAVING §5.1 items 1-6 + double-save guard).
 *
 * Uses the REAL `@/lib/api` and `@/lib/client` over a signal-aware stubbed global `fetch`.
 * Only `@/lib/workspace`, `next/navigation`, and `sonner` are mocked so option C's real
 * transport counter and option D's real pending-write store run end-to-end.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  installInMemoryBroadcastChannel,
  type BroadcastChannelHarness,
} from "@/lib/__tests__/helpers/in-memory-broadcast-channel";

const { BIZ_ID, PROD_ID, makeJwt } = vi.hoisted(() => {
  const bizId = "11111111-1111-4111-8111-111111111111";
  const prodId = "22222222-2222-4222-8222-222222222222";
  const jwt = (sub: string): string => {
    const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/=+$/, "");
    const payload = btoa(JSON.stringify({ sub })).replace(/=+$/, "");
    return `${header}.${payload}.sig`;
  };
  return { BIZ_ID: bizId, PROD_ID: prodId, makeJwt: jwt };
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/app/commerce/products",
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), dismiss: vi.fn() },
}));

vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: vi.fn().mockResolvedValue(BIZ_ID),
  getStoredBusinessId: vi.fn().mockReturnValue(BIZ_ID),
  getCachedBusiness: vi.fn().mockReturnValue({ id: BIZ_ID, currency: "TTD" }),
  getStoredToken: vi.fn(() => makeJwt("member-pfl")),
  refreshAccessToken: vi.fn().mockResolvedValue(false),
  BUSINESS_CHANGED_EVENT: "kf:business-changed",
}));

vi.mock("@/hooks/use-app-layout", () => ({
  useMemberModuleLevels: () => ({ revenue: "write" }),
}));

vi.mock("@/lib/image-store", () => ({
  hadBrowserOnlyPhotos: vi.fn().mockResolvedValue(false),
}));

import ProductsPage from "../page";
import { getWritesInFlightCount } from "@/lib/in-flight-writes";
import { PENDING_WRITE_LIVENESS_WAIT_MS } from "@/lib/pending-writes";

const BASE_PRODUCT = {
  id: PROD_ID,
  name: "Hearing Aid Battery Pack",
  description: "Pack of 6",
  price: 45,
  currency: "TTD",
  category: "PRODUCT",
  isActive: true,
  sku: "BAT-6",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface HeldFetch {
  resolve: (res: Response) => void;
  reject: (err: unknown) => void;
  url: string;
  method: string;
}

function installFetchStub(options?: { holdGetProducts?: boolean }) {
  const heldWrites: HeldFetch[] = [];
  let heldGet: HeldFetch | null = null;
  let products = [{ ...BASE_PRODUCT }];

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();

    if (method === "GET") {
      if (options?.holdGetProducts && url.includes("/products")) {
        return new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
          heldGet = { resolve, reject, url, method };
        });
      }
      if (url.includes("/products")) {
        return Promise.resolve(jsonResponse({ data: products, total: products.length, page: 1, pageSize: 100, totalPages: 1 }));
      }
      if (url.includes(`/identity/businesses/${BIZ_ID}`)) {
        return Promise.resolve(jsonResponse({ id: BIZ_ID, currency: "TTD" }));
      }
      if (url.includes("/invoices") || url.includes("/quotes")) {
        return Promise.resolve(jsonResponse({ data: [], total: 0, page: 1, pageSize: 100, totalPages: 1 }));
      }
      return Promise.resolve(jsonResponse({}));
    }

    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("Aborted", "AbortError"));
      });
      heldWrites.push({ resolve, reject, url, method });
    });
  });

  vi.stubGlobal("fetch", fetchMock);
  return {
    fetchMock,
    heldWrites,
    getHeldGet: () => heldGet,
    setProducts: (next: typeof products) => {
      products = next;
    },
  };
}

function fireBeforeUnload(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function rowOf(name: string): HTMLElement {
  const rowEl = screen.getAllByRole("article").find((a) => within(a).queryByText(name));
  if (!rowEl) throw new Error(`no row names '${name}'`);
  return rowEl;
}

async function rowAction(name: string, action: RegExp) {
  const row = rowOf(name);
  const direct = within(row).queryAllByRole("button", { name: action });
  if (direct.length) return direct[0];
  fireEvent.click(within(row).getByRole("button", { name: /more actions/i }));
  return screen.findByRole("menuitem", { name: action });
}

describe("ProductsPage leave-while-saving (FU-PRODUCT-FORM-LEAVE-WHILE-SAVING)", () => {
  let bc: BroadcastChannelHarness;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/app/commerce/products");
    window.localStorage.setItem("kf_token", makeJwt("member-pfl"));
    window.localStorage.setItem("kf_business_id", BIZ_ID);
    window.localStorage.setItem("kf-products-view", "list");
    bc = installInMemoryBroadcastChannel();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    bc.cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("1. edit holds beforeunload while PATCH is in flight and releases once settled", async () => {
    const stub = installFetchStub();
    render(<ProductsPage />);

    await screen.findByText("Hearing Aid Battery Pack");
    expect(fireBeforeUnload()).toBe(false);

    fireEvent.click(await rowAction("Hearing Aid Battery Pack", /^edit/i));
    const priceInput = await screen.findByLabelText(/price/i);
    fireEvent.change(priceInput, { target: { value: "55" } });

    const saveBtn = screen.getByRole("button", { name: /^update product$/i });
    fireEvent.click(saveBtn);

    await waitFor(() => expect(stub.heldWrites.length).toBe(1));
    expect(stub.heldWrites[0].method).toBe("PATCH");
    expect(fireBeforeUnload()).toBe(true);

    // Double-click / Cmd+Enter while saving sends no second write (single-flight guard)
    fireEvent.keyDown(window, { key: "Enter", ctrlKey: true });
    expect(stub.heldWrites.length).toBe(1);

    stub.heldWrites[0].resolve(jsonResponse({ ...BASE_PRODUCT, price: 55 }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^update product$/i })).toBeNull());
    expect(fireBeforeUnload()).toBe(false);
    expect(getWritesInFlightCount()).toBe(0);
  });

  it("2. archive holds beforeunload while DELETE is in flight and releases once settled", async () => {
    const stub = installFetchStub();
    render(<ProductsPage />);

    await screen.findByText("Hearing Aid Battery Pack");
    fireEvent.click(await rowAction("Hearing Aid Battery Pack", /^archive/i));

    const dialog = await screen.findByRole("alertdialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /^archive$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(stub.heldWrites.length).toBe(1));
    expect(stub.heldWrites[0].method).toBe("DELETE");
    expect(fireBeforeUnload()).toBe(true);

    stub.heldWrites[0].resolve(jsonResponse({ ok: true }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(fireBeforeUnload()).toBe(false);
  });

  it("3. bulk activate/deactivate holds beforeunload while PATCH is in flight and releases once settled", async () => {
    const stub = installFetchStub();
    render(<ProductsPage />);

    await screen.findByText("Hearing Aid Battery Pack");
    fireEvent.click(screen.getByRole("button", { name: /^bulk select$/i }));
    const row = rowOf("Hearing Aid Battery Pack");
    const rowButtons = within(row).getAllByRole("button");
    fireEvent.click(rowButtons[0]);

    const deactivateBtn = await screen.findByRole("button", { name: /^deactivate$/i });
    fireEvent.click(deactivateBtn);

    await waitFor(() => expect(stub.heldWrites.length).toBe(1));
    expect(stub.heldWrites[0].method).toBe("PATCH");
    expect(stub.heldWrites[0].url).toContain("/products/bulk");
    expect(fireBeforeUnload()).toBe(true);

    stub.heldWrites[0].resolve(jsonResponse({ updated: 1 }));
    await waitFor(() => expect(getWritesInFlightCount()).toBe(0));
    expect(fireBeforeUnload()).toBe(false);
  });

  it("4. control: idle page and held GET never prevent beforeunload", async () => {
    const stub = installFetchStub({ holdGetProducts: true });
    render(<ProductsPage />);

    await waitFor(() => expect(stub.getHeldGet()).not.toBeNull());
    expect(fireBeforeUnload()).toBe(false);

    stub.getHeldGet()!.resolve(jsonResponse({ data: [BASE_PRODUCT], total: 1, page: 1, pageSize: 100, totalPages: 1 }));
    await screen.findByText("Hearing Aid Battery Pack");
    expect(fireBeforeUnload()).toBe(false);
  });

  it("5. refusal (400/403), network error, and 30s timeout all release the beforeunload hold", async () => {
    const stub = installFetchStub();
    render(<ProductsPage />);

    await screen.findByText("Hearing Aid Battery Pack");
    fireEvent.click(await rowAction("Hearing Aid Battery Pack", /^edit/i));
    const priceInput = await screen.findByLabelText(/price/i);
    fireEvent.change(priceInput, { target: { value: "60" } });

    // 403 refusal releases hold
    fireEvent.click(screen.getByRole("button", { name: /^update product$/i }));
    await waitFor(() => expect(stub.heldWrites.length).toBe(1));
    expect(fireBeforeUnload()).toBe(true);
    stub.heldWrites[0].resolve(jsonResponse({ message: "Forbidden" }, 403));
    await waitFor(() => expect(getWritesInFlightCount()).toBe(0));
    expect(fireBeforeUnload()).toBe(false);

    // Network error releases hold
    fireEvent.click(screen.getByRole("button", { name: /^update product$/i }));
    await waitFor(() => expect(stub.heldWrites.length).toBe(2));
    expect(fireBeforeUnload()).toBe(true);
    stub.heldWrites[1].reject(new TypeError("Network down"));
    await waitFor(() => expect(getWritesInFlightCount()).toBe(0));
    expect(fireBeforeUnload()).toBe(false);

    // 30s timeout releases hold under fake timers
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /^update product$/i }));
    expect(stub.heldWrites.length).toBe(3);
    expect(fireBeforeUnload()).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });
    expect(getWritesInFlightCount()).toBe(0);
    expect(fireBeforeUnload()).toBe(false);
  });

  it("6. interrupted write shows 'may not have been saved' notice on next document naming the product and clears on dismiss", async () => {
    vi.useFakeTimers();
    const stub = installFetchStub();

    // Document 1: start an edit write and leave it permanently unsettled (do NOT resolve).
    vi.resetModules();
    const { apiPatch } = await import("@/lib/api");
    void apiPatch(`/commerce/businesses/${BIZ_ID}/products/${PROD_ID}`, { price: 77 });
    expect(stub.heldWrites.length).toBe(1);

    // End document 1 by closing its BroadcastChannel endpoint (storage is untouched).
    for (const ep of [...bc.endpoints]) ep.close();

    // Document 2: fresh module graph mounts ProductsPage; flush effects then advance timers past liveness wait (< 30s).
    vi.resetModules();
    const { default: NextDocProductsPage } = await import("../page");
    await act(async () => {
      render(<NextDocProductsPage />);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_WRITE_LIVENESS_WAIT_MS + 50);
    });

    const statusBanner = screen.getByRole("status", { name: /interrupted save notice/i });
    expect(statusBanner.textContent).toContain("Hearing Aid Battery Pack");
    expect(statusBanner.textContent).toContain("may not have been saved");

    // Dismiss clears the banner and removes the entry from storage
    fireEvent.click(screen.getByRole("button", { name: /dismiss interrupted save notice/i }));
    expect(screen.queryByRole("status", { name: /interrupted save notice/i })).toBeNull();

    // Re-mounting shows nothing once dismissed
    cleanup();
    await act(async () => {
      render(<NextDocProductsPage />);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PENDING_WRITE_LIVENESS_WAIT_MS + 50);
    });
    expect(screen.queryByRole("status", { name: /interrupted save notice/i })).toBeNull();
  });
});
