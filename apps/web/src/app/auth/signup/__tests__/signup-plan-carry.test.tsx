/**
 * SWP-PUBLIC-SITE-MINOR (board P371; sweep BUG-076; journey A): the plan and currency picked on /pricing carry into
 * sign-up. /pricing's "Start Free Trial" links /auth/signup?plan=<FLOW|KEYFLOW>&currency=<TTD|USD> (pricing/page.tsx),
 * and the sign-up page read neither: the visitor's choice was dropped at the door.
 *
 *   SPC-01  RED-BEFORE  ?plan=FLOW&currency=USD: the sign-up form says the plan and currency picked on the pricing page
 *   SPC-02  RED-BEFORE  ... and keeps them for onboarding (localStorage kf_signup_choice) once the sign-up succeeds,
 *                      keyed to the email it was made with (P371 R1: not before, so it never waits on a shared
 *                      device for someone else's setup)
 *   SPC-03  RED-BEFORE  ?plan=KEYFLOW&currency=TTD: the same, for the other plan and currency
 *   SPC-04  control     a plan or currency the pricing page does not offer (growth, FREE, EUR, a lower-case id), or
 *                       either missing, is ignored: nothing said, nothing kept
 *   SPC-05  RED-BEFORE  a choice kept from an earlier visit is dropped when sign-up opens without one, so it never
 *                       carries into someone else's onboarding on a shared device
 *   SPC-06  RED-BEFORE  end to end in the page code: the pricing page's Flow "Start Free Trial" in USD, followed to
 *                       sign-up, is said, and kept once the account is created
 * Round 1 (review A, W11):
 *   SPC-07  RED-BEFORE  opening sign-up with a choice keeps nothing until the account is created
 *   SPC-08  RED-BEFORE  a refused sign-up keeps nothing
 *   SPC-09  pin         once a sign-up needs the email verified ("Check your inbox"), the plan line is gone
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
import { signUpThrough } from "./signup-flow";
import { PLANS } from "../../../../../../server/src/modules/subscriptions/plans";

const KEY = "kf_signup_choice";
const LINE = /^Plan picked on the pricing page: /;

function openSignup(query: string) {
  nav.searchParams = new URLSearchParams(query);
  window.history.replaceState(null, "", `/auth/signup${query ? `?${query}` : ""}`);
  return render(<AuthSignup />);
}
const setQuery = (q: URLSearchParams) => { nav.searchParams = q; };
const kept = () => {
  const raw = window.localStorage.getItem(KEY);
  return raw === null ? null : JSON.parse(raw);
};

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "not stubbed" }), { status: 404, headers: { "content-type": "application/json" } })));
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
    expect(await screen.findByText("Plan picked on the pricing page: Flow, in USD.")).toBeInTheDocument();
    // Still the sign-up form, at its first step.
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
  });

  it("SPC-02 RED-BEFORE: ?plan=FLOW&currency=USD is kept for onboarding once the sign-up succeeds, keyed to its email", async () => {
    const flow = await signUpThrough("plan=FLOW&currency=USD", "Ada.Byron@Example.test ", setQuery);
    await flow.submit();
    expect(kept()).toEqual({ plan: "FLOW", currency: "USD", email: "ada.byron@example.test" });
  });

  it("SPC-03 RED-BEFORE: ?plan=KEYFLOW&currency=TTD is said, and kept once the sign-up succeeds", async () => {
    const flow = await signUpThrough("plan=KEYFLOW&currency=TTD", "grace@example.test", setQuery);
    // PLAN-TABLE round 2 (review PTW-3): the KEYFLOW tier is "KEY Assistant" (D-161), the name /pricing gives it.
    expect(screen.getByText("Plan picked on the pricing page: KEY Assistant, in TTD.")).toBeInTheDocument();
    await flow.submit();
    expect(kept()).toEqual({ plan: "KEYFLOW", currency: "TTD", email: "grace@example.test" });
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
    const flow = await signUpThrough(new URL(href!, "http://localhost").search.slice(1), "ada@example.test", setQuery);
    expect(screen.getByText("Plan picked on the pricing page: Flow, in USD.")).toBeInTheDocument();
    expect(kept(), "nothing kept before the account exists").toBeNull();
    await flow.submit();
    expect(kept()).toEqual({ plan: "FLOW", currency: "USD", email: "ada@example.test" });
  });

  it("SPC-07 RED-BEFORE: opening sign-up with a choice keeps nothing until the account is created", async () => {
    openSignup("plan=FLOW&currency=USD");
    await screen.findByText(LINE);
    await new Promise((r) => setTimeout(r, 50));
    expect(kept()).toBeNull();
  });

  it("SPC-08 RED-BEFORE: a refused sign-up keeps nothing", async () => {
    const flow = await signUpThrough("plan=FLOW&currency=USD", "ada@example.test", setQuery, { refuse: true });
    await flow.submit();
    expect(kept()).toBeNull();
  });

  it("SPC-09 pin: once the sign-up needs the email verified, the plan line is gone", async () => {
    const flow = await signUpThrough("plan=FLOW&currency=USD", "ada@example.test", setQuery);
    expect(screen.getByText(LINE)).toBeInTheDocument();
    await flow.submit();
    expect(screen.getByText("Check your inbox")).toBeInTheDocument();
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

/**
 * PLAN-TABLE round 2 (review PTW-3, D-161): the sign-up page names the plan
 * picked on /pricing with the plan table's own name, the one the pricing card
 * the visitor just clicked carries, not a hand-typed one ("KeyFlow").
 */
describe("PLAN-TABLE web: sign-up names the picked plan as the plan table does", () => {
  it.each(["FLOW", "KEYFLOW"] as const)("SPC-10 RED-BEFORE: ?plan=%s is said with the plan table's name", async (plan) => {
    openSignup(`plan=${plan}&currency=TTD`);
    expect(await screen.findByText(`Plan picked on the pricing page: ${PLANS[plan].name}, in TTD.`)).toBeInTheDocument();
  });
});
