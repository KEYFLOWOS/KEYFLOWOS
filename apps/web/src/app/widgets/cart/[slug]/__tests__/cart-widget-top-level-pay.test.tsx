/**
 * SWP-STORE-FRAME (BUG-056, D-186): other websites may frame /widgets/cart/<slug>, but a payment provider's step
 * never runs inside that frame. Providers refuse to be framed (and a card form inside a stranger's page is what
 * framing rules exist to stop), so a framed widget hands the customer to the provider at the top level, by their own
 * click, instead of navigating its own frame.
 *
 *   SSF-W1 framed: an order that answers a provider redirect does not navigate the frame; the widget offers
 *          "Continue to payment", a link to the provider that targets the top-level window.
 *   SSF-W2 not framed (the widget opened on its own): the widget goes to the provider as before.
 *   SSF-W3 a redirect that is not an http(s) address is never followed or linked.
 *   SSF-W4 a relative redirect (resolved against the widget's own address) is followed as before when not framed,
 *          and offered at the top level when framed (review finding: it was dropped).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "ssf-shop" }),
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

import CartWidgetPage from "../page";

const PRODUCT = { id: "prod_ssf_pepper", name: "Pepper sauce", price: 35 };
const PROVIDER = "https://checkout.provider.test/c/pay/cs_ssf_1";
const realTop = Object.getOwnPropertyDescriptor(window, "top");

function setFramed(framed: boolean) {
  Object.defineProperty(window, "top", { configurable: true, get: () => (framed ? ({} as Window) : window) });
}

async function placeOrder(redirectUrl: string) {
  api.apiPost.mockImplementation(async () => ({
    data: { order: { id: "ord_ssf_1" }, payment: { redirectUrl, status: "PENDING" } },
    error: null,
  }));
  const { container } = render(<CartWidgetPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Add" }));
  fireEvent.click(await screen.findByRole("button", { name: "Checkout" }));
  const [name, email] = Array.from(container.querySelectorAll("input"));
  fireEvent.change(name, { target: { value: "Ana Ali" } });
  fireEvent.change(email, { target: { value: "ana@ssf.test" } });
  fireEvent.click(screen.getByRole("button", { name: /^pay /i }));
  expect(await screen.findByText("Order placed!")).toBeTruthy();
}

beforeEach(() => {
  nav.push.mockReset();
  api.apiPost.mockReset();
  api.apiGet.mockReset();
  api.apiGet.mockImplementation(async () => ({ data: { products: [PRODUCT], storeCheckout: true }, error: null }));
});
afterEach(() => {
  cleanup();
  if (realTop) Object.defineProperty(window, "top", realTop);
});

describe("SWP-STORE-FRAME: the cart widget's payment step opens at the top level", () => {
  it("SSF-W1 framed: the frame is not navigated; 'Continue to payment' links to the provider at the top level", async () => {
    setFramed(true);
    await placeOrder(PROVIDER);
    expect(nav.push).not.toHaveBeenCalled();
    const link = screen.getByRole("link", { name: /continue to payment/i });
    expect(link.getAttribute("href")).toBe(PROVIDER);
    expect(link.getAttribute("target")).toBe("_top");
  });

  it("SSF-W2 not framed: the widget goes to the provider itself", async () => {
    setFramed(false);
    await placeOrder(PROVIDER);
    expect(nav.push).toHaveBeenCalledWith(PROVIDER);
    expect(screen.queryByRole("link", { name: /continue to payment/i })).toBeNull();
  });

  for (const framed of [true, false]) {
    it(`SSF-W3 ${framed ? "framed" : "not framed"}: a non-http(s) redirect is neither followed nor linked`, async () => {
      setFramed(framed);
      await placeOrder("javascript:alert(1)");
      expect(nav.push).not.toHaveBeenCalled();
      expect(screen.queryByRole("link", { name: /continue to payment/i })).toBeNull();
    });
  }

  it("SSF-W4 not framed: a relative redirect is followed as before", async () => {
    setFramed(false);
    await placeOrder("/pay/return?order=ord_ssf_1");
    expect(nav.push).toHaveBeenCalledWith("/pay/return?order=ord_ssf_1");
  });

  it("SSF-W4 framed: a relative redirect is offered at the top level", async () => {
    setFramed(true);
    await placeOrder("/pay/return?order=ord_ssf_1");
    expect(nav.push).not.toHaveBeenCalled();
    const link = screen.getByRole("link", { name: /continue to payment/i });
    expect(link.getAttribute("href")).toBe("/pay/return?order=ord_ssf_1");
    expect(link.getAttribute("target")).toBe("_top");
  });

  for (const [label, badUrl] of [
    ["cleartext http:// non-localhost", "http://checkout.provider.test/c/pay/cs_ssf_1"],
    ["protocol-relative //", "//checkout.provider.test/c/pay/cs_ssf_1"],
    ["embedded userinfo", `${"https://"}acct${"@"}checkout.provider.test/c/pay/cs_ssf_1`],
  ] as const) {
    it(`SSF-W5 (FU-SSF-WIDGET-REDIRECT-HTTPS): refuses ${label} redirect`, async () => {
      setFramed(true);
      await placeOrder(badUrl);
      expect(nav.push).not.toHaveBeenCalled();
      expect(screen.queryByRole("link", { name: /continue to payment/i })).toBeNull();
    });
  }
});
