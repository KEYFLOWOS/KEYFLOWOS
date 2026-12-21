/**
 * FU-SSF-WIDGET-RETURN-URL: when `/widgets/cart/[slug]` is embedded in an iframe on the same origin,
 * checkout sends the embedding page's URL (explicit same-origin `?returnUrl=` or same-origin
 * `document.referrer`) as `returnUrl` instead of the bare widget URL, while rejecting cross-origin
 * and non-http(s) return URLs so the server's `PUBLIC_URL_ALLOWLIST` never rejects checkout.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));
const queryState = vi.hoisted(() => ({ params: "" }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "ssf-shop" }),
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(queryState.params),
}));

import CartWidgetPage from "../page";

const PRODUCT = { id: "prod_ssf_ret", name: "Sea Moss", price: 50 };
const realTop = Object.getOwnPropertyDescriptor(window, "top");
const realReferrer = Object.getOwnPropertyDescriptor(Document.prototype, "referrer");

function setFramed(framed: boolean) {
  Object.defineProperty(window, "top", { configurable: true, get: () => (framed ? ({} as Window) : window) });
}

function setReferrer(ref: string) {
  Object.defineProperty(document, "referrer", { configurable: true, get: () => ref });
}

async function submitCheckout(): Promise<string> {
  api.apiPost.mockImplementation(async () => ({
    data: { order: { id: "ord_ssf_ret" }, payment: { redirectUrl: "https://checkout.provider.test/p/1", status: "PENDING" } },
    error: null,
  }));
  const { container } = render(<CartWidgetPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Add" }));
  fireEvent.click(await screen.findByRole("button", { name: "Checkout" }));
  const [name, email] = Array.from(container.querySelectorAll("input"));
  fireEvent.change(name, { target: { value: "Ria Singh" } });
  fireEvent.change(email, { target: { value: "ria@ssf.test" } });
  fireEvent.click(screen.getByRole("button", { name: /^pay /i }));
  expect(await screen.findByText("Order placed!")).toBeTruthy();
  const call = api.apiPost.mock.calls.find(([arg]) => String((arg as { path?: string })?.path ?? "").endsWith("/checkout"));
  expect(call).toBeTruthy();
  return ((call?.[0] as { body?: { returnUrl?: string } })?.body?.returnUrl) ?? "";
}

beforeEach(() => {
  queryState.params = "";
  nav.push.mockReset();
  api.apiPost.mockReset();
  api.apiGet.mockReset();
  api.apiGet.mockImplementation(async () => ({ data: { products: [PRODUCT], storeCheckout: true }, error: null }));
  setReferrer("");
});

afterEach(() => {
  cleanup();
  if (realTop) Object.defineProperty(window, "top", realTop);
  if (realReferrer) Object.defineProperty(Document.prototype, "referrer", realReferrer);
});

describe("FU-SSF-WIDGET-RETURN-URL: framed cart widget returns to the embedding page safely", () => {
  it("SSF-RET-01 framed with same-origin referrer: uses the embedding page URL instead of the bare widget URL", async () => {
    setFramed(true);
    const hostPage = `${window.location.origin}/book/ssf-shop?tab=products`;
    setReferrer(hostPage);
    const returnUrl = await submitCheckout();
    expect(returnUrl).toBe(hostPage);
  });

  it("SSF-RET-02 framed with explicit same-origin ?returnUrl= query param: honors the explicit return path", async () => {
    setFramed(true);
    queryState.params = `returnUrl=${encodeURIComponent("/book/ssf-shop/thanks")}`;
    setReferrer(`${window.location.origin}/book/ssf-shop`);
    const returnUrl = await submitCheckout();
    expect(returnUrl).toBe(`${window.location.origin}/book/ssf-shop/thanks`);
  });

  it("SSF-RET-03 framed with cross-origin referrer or javascript: returnUrl: falls back safely to window.location.href", async () => {
    setFramed(true);
    queryState.params = `returnUrl=${encodeURIComponent("javascript:alert(1)")}`;
    setReferrer("https://evil.example.com/shop");
    const returnUrl = await submitCheckout();
    expect(returnUrl).toBe(window.location.href);
  });

  it("SSF-RET-04 not framed: keeps window.location.href even when referrer or returnUrl param is set", async () => {
    setFramed(false);
    queryState.params = `returnUrl=${encodeURIComponent("/book/ssf-shop/thanks")}`;
    setReferrer(`${window.location.origin}/book/ssf-shop`);
    const returnUrl = await submitCheckout();
    expect(returnUrl).toBe(window.location.href);
  });
});
