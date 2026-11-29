/**
 * SWP-PUBLIC-SITE-MINOR (board P371; sweep BUG-076; journey A): the plan and currency picked on /pricing carry into
 * sign-up. /pricing's "Start Free Trial" links /auth/signup?plan=<FLOW|KEYFLOW>&currency=<TTD|USD> (pricing/page.tsx),
 * and the sign-up page read neither: the visitor's choice was dropped at the door.
 *
 *   SPC-01  RED-BEFORE  ?plan=FLOW&currency=USD: the sign-up form says the plan and currency picked on the pricing page
 *   SPC-02  RED-BEFORE  ... and keeps them for onboarding (localStorage kf_signup_choice)
 *   SPC-03  RED-BEFORE  ?plan=KEYFLOW&currency=TTD: the same, for the other plan and currency
 *   SPC-04  control     a plan or currency the pricing page does not offer (growth, FREE, EUR, a lower-case id), or
 *                       either missing, is ignored: nothing said, nothing kept
 *   SPC-05  RED-BEFORE  a choice kept from an earlier visit is dropped when sign-up opens without one, so it never
 *                       carries into someone else's onboarding on a shared device
 *   SPC-06  RED-BEFORE  end to end in the page code: the pricing page's Flow "Start Free Trial" in USD, followed to
 *                       sign-up, is said and kept
 *
 * The pages render for real; only the Next router, fetch and the toaster are stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  searchParams: new URLSearchParams(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/auth/signup",
  useSearchParams: () => nav.searchParams,
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

import AuthSignup from "../page";
import PricingPage from "../../../pricing/page";

const KEY = "kf_signup_choice";
const LINE = /^Plan picked on the pricing page: /;

function openSignup(query: string) {
  nav.searchParams = new URLSearchParams(query);
  window.history.replaceState(null, "", `/auth/signup${query ? `?${query}` : ""}`);
  return render(<AuthSignup />);
}
const kept = () => {
  const raw = window.localStorage.getItem(KEY);
  return raw === null ? null : JSON.parse(raw);
};

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "not stubbed" }), { status: 404, headers: { "content-type": "application/json" } })));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("SWP-PUBLIC-SITE-MINOR (BUG-076): the plan and currency picked on /pricing carry into sign-up", () => {
  it("SPC-01 RED-BEFORE: ?plan=FLOW&currency=USD is said on the sign-up form", async () => {
    openSignup("plan=FLOW&currency=USD");
    expect(await screen.findByText("Plan picked on the pricing page: Flow, in US dollars.")).toBeInTheDocument();
    // Still the sign-up form, at its first step.
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  });

  it("SPC-02 RED-BEFORE: ?plan=FLOW&currency=USD is kept for onboarding", async () => {
    openSignup("plan=FLOW&currency=USD");
    await screen.findByText(LINE);
    expect(kept()).toEqual({ plan: "FLOW", currency: "USD" });
  });

  it("SPC-03 RED-BEFORE: ?plan=KEYFLOW&currency=TTD is said and kept", async () => {
    openSignup("plan=KEYFLOW&currency=TTD");
    expect(await screen.findByText("Plan picked on the pricing page: KeyFlow, in Trinidad & Tobago dollars.")).toBeInTheDocument();
    expect(kept()).toEqual({ plan: "KEYFLOW", currency: "TTD" });
  });

  it.each([
    ["an unknown plan", "plan=growth&currency=USD"],
    ["the free plan (its button carries no choice)", "plan=FREE&currency=USD"],
    ["a currency not offered", "plan=FLOW&currency=EUR"],
    ["a lower-case plan id", "plan=flow&currency=USD"],
    ["no currency", "plan=FLOW"],
    ["no plan", "currency=USD"],
    ["nothing", ""],
  ])("SPC-04 control: %s is ignored: nothing said, nothing kept", async (_label, query) => {
    openSignup(query);
    await screen.findByRole("heading", { name: "Create your account" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(LINE)).toBeNull();
    expect(kept()).toBeNull();
  });

  it("SPC-05 RED-BEFORE: a choice kept from an earlier visit is dropped when sign-up opens without one", async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ plan: "FLOW", currency: "USD" }));
    openSignup("");
    await screen.findByRole("heading", { name: "Create your account" });
    await new Promise((r) => setTimeout(r, 50));
    expect(kept()).toBeNull();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("SPC-06 RED-BEFORE: the pricing page's Flow Start Free Trial in USD, followed to sign-up, is said and kept", async () => {
    const { unmount } = render(<PricingPage />);
    fireEvent.click(screen.getByRole("button", { name: /^usd \$$/i }));
    const trials = screen.getAllByRole("link", { name: /start free trial/i });
    const href = trials.map((a) => a.getAttribute("href") ?? "").find((h) => h.includes("plan=FLOW"));
    expect(href, "the Flow plan's trial link").toBe("/auth/signup?plan=FLOW&currency=USD");
    unmount();
    openSignup(new URL(href!, "http://localhost").search.slice(1));
    expect(await screen.findByText("Plan picked on the pricing page: Flow, in US dollars.")).toBeInTheDocument();
    expect(kept()).toEqual({ plan: "FLOW", currency: "USD" });
  });
});
