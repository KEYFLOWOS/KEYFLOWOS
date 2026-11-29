/**
 * SWP-PUBLIC-SITE-MINOR (board P371; sweep BUG-076; journey A), the onboarding half: the currency picked on /pricing
 * and carried through sign-up (localStorage kf_signup_choice, signup/page.tsx) is the manual setup form's currency.
 * A business is created in the server's default currency (Business.currency @default("TTD")), and the form takes
 * what the server holds, so a carried USD was overwritten as soon as the form loaded. Ruling (A), web only: in the
 * manual step the carried TTD or USD wins over the server's value; the owner still sees it in the select and can
 * change it (D-242); it is cleared once the profile is saved and when setup finishes.
 *
 *   MC-01  RED-BEFORE  a carried USD is what the select shows, though the server answers the business's TTD
 *   MC-02  RED-BEFORE  ... and finishing without touching it saves USD
 *   MC-03  control     the owner changes it to TTD: TTD is what is sent, never the carried USD
 *   MC-04  RED-BEFORE  after a successful save the carried choice is gone: the form loads the server's currency again
 *   MC-04b RED-BEFORE  a finished setup clears it too, when finishing saves no profile (the complete-first path, for a
 *                      business that already holds the profile shown)
 *   MC-05  control     nothing carried: the form is as it was (the server's TTD shown; a business with no currency
 *                      has nothing chosen)
 *   MC-06  control     a carried value that is not TTD or USD, or not JSON, is ignored
 *   MC-08  control     the owner picks TTD before the server's answer lands: the late answer (and the carried USD)
 *                      does not overwrite it
 *   MC-07  pin         end to end in the page code: sign-up opened from /pricing's Flow in USD and completed (the
 *                      email to verify), then the manual step of that person's business, held in TTD, shows USD
 * Round 1 (review A, W11: one device, two people): the carried choice is kept with the email of the sign-up that
 * made it, and applied only when the signed-in member (GET /identity/me) has that email.
 *   MC-09  RED-BEFORE  another person's choice left on the device is not applied (the server's TTD shows; finishing
 *                      saves TTD) and is cleared
 *   MC-11  pin         GET /identity/me answers before the business does: the server's TTD, landing after, does not
 *                      overwrite the carried USD
 *   MC-12  pin         the owner picks TTD before GET /identity/me answers: the late answer does not put USD back
 *   MC-10  pin         the same person's choice survives verify-then-sign-in, whatever the email's case or spacing
 *
 * The form renders for real on the real api client; fetch and the Next router are stubbed (as
 * manual-setup-currency.test.tsx does).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { ManualSetupStep, useManualSetup } from "../components/manual-setup-step";
import { signUpThrough } from "@/app/auth/signup/__tests__/signup-flow";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }));
const nav = vi.hoisted(() => ({ searchParams: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/auth/signup",
  useSearchParams: () => nav.searchParams,
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));


const BIZ = "biz_bsw_onb";
const OWNER = "user_bsw_owner";
const BUSINESS_PATH = `/identity/businesses/${BIZ}`;
const COMPLETE_PATH = `/onboarding-concierge/businesses/${BIZ}/complete`;

type Sent = { method: string; path: string; body: Record<string, unknown> | null };
type Answer = { status: number; body: unknown; bare?: boolean };
type Routes = Record<string, Answer | ((body: Record<string, unknown> | null) => Answer)>;

/** fetch answering by "METHOD /path"; an unlisted route is a 500 so nothing passes by accident. */
function stubRoutes(routes: Routes): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      const pathname = new URL(url, "http://localhost").pathname;
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      sent.push({ method, path: pathname, body });
      const route = routes[`${method} ${pathname}`];
      const answer = route ? (typeof route === "function" ? route(body) : route) : { status: 500, body: { message: `no route ${method} ${pathname}` } };
      return new Response(JSON.stringify(answer.body), {
        status: answer.status,
        statusText: answer.bare ? "" : answer.status === 403 ? "Forbidden" : answer.status >= 400 ? "Error" : "OK",
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return sent;
}

const STORED = { id: BIZ, ownerId: OWNER, name: "", currency: null, timezone: null, sells: "both", advancedCrm: false };

/** The routes of an owner finishing setup; `business` is what GET answers, `over` replaces routes. */
function ownerRoutes(business: Record<string, unknown> = STORED, over: Routes = {}): Routes {
  return {
    [`GET ${BUSINESS_PATH}`]: { status: 200, body: business },
    "GET /identity/me": { status: 200, body: { id: OWNER, email: "owner@example.test", role: "USER" } },
    // As the server answers a profile PATCH: the business as it now is, a sells it was sent included.
    [`PATCH ${BUSINESS_PATH}`]: (body) => ({ status: 200, body: { sells: "both", ...business, ...(body ?? {}) } }),
    [`POST ${COMPLETE_PATH}`]: { status: 201, body: { complete: true } },
    ...over,
  };
}

function Harness() {
  const setup = useManualSetup();
  return <ManualSetupStep setup={setup} />;
}

/** Mounts the form and waits for the prefill read to land. */
async function mount(sent: Sent[]) {
  render(<Harness />);
  await waitFor(() => expect(sent.some((s) => s.method === "GET" && s.path === BUSINESS_PATH)).toBe(true));
  // Let the prefill settle into the form before it is driven.
  await waitFor(() => expect(screen.getByLabelText("Business name")).toBeInTheDocument());
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const form = () => screen.getByRole("region", { name: /set up manually/i });
const currency = () => within(form()).getByLabelText("Currency") as HTMLInputElement | HTMLSelectElement;
const finish = () => within(form()).getByRole("button", { name: /finish setup/i });
const patches = (sent: Sent[]) => sent.filter((s) => s.method === "PATCH");

function fill(values: { name?: string; currency?: string; timezone?: string }) {
  if (values.name !== undefined) fireEvent.change(within(form()).getByLabelText("Business name"), { target: { value: values.name } });
  if (values.currency !== undefined) fireEvent.change(currency(), { target: { value: values.currency } });
  if (values.timezone !== undefined) fireEvent.change(within(form()).getByLabelText("Timezone"), { target: { value: values.timezone } });
}

const VALID = { name: "Point Fortin Pastries", timezone: "America/Port_of_Spain" };

const KEY = "kf_signup_choice";
const FRESH = { ...STORED, currency: "TTD" };

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("kf_business_id", BIZ);
  router.replace.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A choice left by a sign-up: by default the owner's (GET /identity/me answers owner@example.test). */
const carry = (value: unknown, email = "owner@example.test") =>
  window.localStorage.setItem(KEY, typeof value === "string" ? value : JSON.stringify({ ...(value as object), email }));
/** The carried currency is applied once GET /identity/me has answered: wait for what the select shows. */
const shows = (currency: string) => waitFor(() => expect(select().value).toBe(currency));
const select = () => currency() as HTMLSelectElement;
const sentCurrency = (sent: Sent[]) => patches(sent).map((p) => p.body?.currency);

describe("SWP-PUBLIC-SITE-MINOR (BUG-076): the currency picked on /pricing is the manual setup's currency", () => {
  it("MC-01 RED-BEFORE: a carried USD is what the select shows, though the server answers TTD", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH));
    await mount(sent);
    await shows("USD");
    // Still the real select of exactly TTD and USD (D-242), so the owner can change it.
    expect(Array.from(select().options).map((o) => o.value)).toEqual(["", "TTD", "USD"]);
  });

  it("MC-02 RED-BEFORE: finishing without touching it saves USD", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH));
    await mount(sent);
    await shows("USD");
    fill(VALID);
    fireEvent.click(finish());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/command-center"));
    expect(sentCurrency(sent)).toEqual(["USD"]);
  });

  it("MC-03 control: the owner changes it to TTD, and TTD is what is sent", async () => {
    carry({ plan: "KEYFLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes({ ...STORED, currency: "USD" }));
    await mount(sent);
    fill({ ...VALID, currency: "TTD" });
    expect(select().value).toBe("TTD");
    fireEvent.click(finish());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/command-center"));
    expect(sentCurrency(sent)).toEqual(["TTD"]);
  });

  it("MC-04 RED-BEFORE: after a successful save the carried choice is gone, and the form loads the server's currency", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH, { [`POST ${COMPLETE_PATH}`]: { status: 500, body: { message: "Internal server error" } } }));
    await mount(sent);
    await shows("USD");
    fill(VALID);
    fireEvent.click(finish());
    // The profile PATCH succeeds (USD saved); setup's completion is refused, so the form stays.
    await waitFor(() => expect(sentCurrency(sent)).toEqual(["USD"]));
    await waitFor(() => expect(sent.some((s) => s.method === "POST" && s.path === COMPLETE_PATH)).toBe(true));
    expect(window.localStorage.getItem(KEY), "cleared once the profile is saved").toBeNull();
    cleanup();
    // A later visit to the step shows what the server holds (TTD here), not the old carried USD.
    const again = stubRoutes(ownerRoutes(FRESH));
    await mount(again);
    expect(select().value).toBe("TTD");
  });

  it("MC-04b RED-BEFORE: a finished setup clears the carried choice, with no profile save in between", async () => {
    carry({ plan: "FLOW", currency: "USD" }, "member@example.test");
    // Finishing on the complete-first path (an actor this form does not know as the owner: completeManualSetup), for
    // a business that already holds the profile the form shows: setup completes and no profile is saved.
    const sent = stubRoutes(ownerRoutes({ ...STORED, ...VALID, currency: "USD" }, {
      "GET /identity/me": { status: 200, body: { id: "user_bsw_member", email: "member@example.test", role: "USER" } },
    }));
    await mount(sent);
    await shows("USD");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(window.localStorage.getItem(KEY), "the member's own choice is kept until setup finishes").not.toBeNull();
    fireEvent.click(finish());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/command-center"));
    expect(patches(sent), "no profile save").toEqual([]);
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it.each([
    ["the server's TTD", FRESH, "TTD"],
    ["nothing chosen for a business with no currency", STORED, ""],
  ])("MC-05 control: nothing carried: %s", async (_label, business, shown) => {
    const sent = stubRoutes(ownerRoutes(business));
    await mount(sent);
    expect(select().value).toBe(shown);
  });

  it.each([
    ["EUR", { plan: "FLOW", currency: "EUR" }],
    ["lower-case usd", { plan: "FLOW", currency: "usd" }],
    ["no currency", { plan: "FLOW" }],
    ["not JSON", "USD"],
  ])("MC-06 control: a carried %s is ignored", async (_label, value) => {
    carry(value);
    const sent = stubRoutes(ownerRoutes(FRESH));
    await mount(sent);
    expect(select().value).toBe("TTD");
  });

  it("MC-07 pin: sign-up from /pricing's Flow in USD, completed, then that person's manual step shows USD", async () => {
    const flow = await signUpThrough("plan=FLOW&currency=USD", "owner@example.test", (q) => { nav.searchParams = q; });
    expect(screen.getByText("Plan picked on the pricing page: Flow, in USD.")).toBeInTheDocument();
    await flow.submit();
    flow.view.unmount();
    vi.unstubAllGlobals();
    const sent = stubRoutes(ownerRoutes(FRESH));
    await mount(sent);
    await shows("USD");
  });

  it("MC-08 control: the owner picks TTD before the server answers; the late answer and the carried USD do not overwrite it", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH));
    // Hold GET of the business until the owner has chosen.
    const answer = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if ((init?.method ?? "GET").toUpperCase() === "GET" && new URL(url, "http://localhost").pathname === BUSINESS_PATH) await held;
      return answer(input, init);
    }));
    render(<Harness />);
    await waitFor(() => expect(screen.getByLabelText("Business name")).toBeInTheDocument());
    await waitFor(() => expect(select().value, "the carried USD before the server answers").toBe("USD"));
    fill({ currency: "TTD" });
    release();
    await waitFor(() => expect(sent.some((x) => x.method === "GET" && x.path === BUSINESS_PATH)).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(select().value).toBe("TTD");
  });

  it("MC-09 RED-BEFORE: another person's choice left on the device is not applied, and is cleared", async () => {
    carry({ plan: "FLOW", currency: "USD" }, "someone.else@example.test");
    const sent = stubRoutes(ownerRoutes(FRESH));
    await mount(sent);
    await waitFor(() => expect(window.localStorage.getItem(KEY), "cleared").toBeNull());
    expect(select().value).toBe("TTD");
    fill(VALID);
    fireEvent.click(finish());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/command-center"));
    expect(sentCurrency(sent)).not.toContain("USD");
  });

  it("MC-10 pin: the same person's choice survives verify-then-sign-in, whatever the email's case or spacing", async () => {
    carry({ plan: "FLOW", currency: "USD" }, "owner@example.test");
    const sent = stubRoutes(ownerRoutes(FRESH, { "GET /identity/me": { status: 200, body: { id: OWNER, email: "  Owner@Example.TEST ", role: "USER" } } }));
    await mount(sent);
    await shows("USD");
  });

  /** Holds every GET of `path` until the returned release is called (the order the answers land in is the case). */
  function holdGet(path: string) {
    const answer = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if ((init?.method ?? "GET").toUpperCase() === "GET" && new URL(url, "http://localhost").pathname === path) await held;
      return answer(input, init);
    }));
    return release;
  }

  it("MC-11 pin: /identity/me answers first; the server's TTD, landing after, does not overwrite the carried USD", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH));
    const release = holdGet(BUSINESS_PATH);
    render(<Harness />);
    await shows("USD");
    release();
    await waitFor(() => expect(sent.some((x) => x.method === "GET" && x.path === BUSINESS_PATH)).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(select().value).toBe("USD");
  });

  it("MC-12 pin: the owner picks TTD before /identity/me answers; the late answer does not put USD back", async () => {
    carry({ plan: "FLOW", currency: "USD" });
    const sent = stubRoutes(ownerRoutes(FRESH));
    const release = holdGet("/identity/me");
    render(<Harness />);
    await shows("TTD");
    fill({ currency: "TTD" });
    release();
    await waitFor(() => expect(sent.some((x) => x.method === "GET" && x.path === "/identity/me")).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(select().value).toBe("TTD");
  });
});

