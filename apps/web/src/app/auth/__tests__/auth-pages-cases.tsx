/**
 * P319 / P319 R1 (D-330 by extension, D-303, D-331, D-337): the public auth pages make no claim the product does not
 * back, in any state a visitor can reach. Shared by auth-pages-true-only.test.tsx (served over http) and
 * auth-pages-true-only-https.test.tsx (the same cases, the document served over https): each file sets its jsdom URL.
 *
 * Every screen is driven to its state and anchored by a line it must show (so a state not reached fails), then read:
 * its shown text, its shown text with word boundaries kept, and every attribute that is not markup (helpers/
 * claim-classes, P238 R5's classes). Read too: each route's error.tsx and loading.tsx, the dev-only credentials banner
 * (NODE_ENV stubbed to development), and the head (the root layout's metadata, viewport and <meta> tags; no auth route
 * has metadata or a layout of its own, pinned by the census below).
 *
 * Five lines no class reaches are pinned by name (NAMED). Three true instructions are allowed by exact template, by
 * name (ALLOWED): they say what to do next, and how long to wait, and claim nothing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import { join, relative } from "node:path";
import { render, cleanup, act, fireEvent, screen, waitFor } from "@testing-library/react";
import { CLAIM_CLASSES, B, E, MARKUP_ATTRIBUTES, claimIn, norm, readings } from "@/__tests__/helpers/claim-classes";
import { APPROVED_COPY, APPROVED_TEMPLATES } from "./auth-approved-copy";

import AuthSignup from "../signup/page";
import AuthLoginPage from "../login/page";
import AuthStartPage from "../start/page";
import ResetPasswordPage from "../reset-password/page";
import AuthCallbackPage from "../callback/page";

/** Lines no class reaches, pinned by name (with Unicode-aware boundaries, as the classes have). */
export const NAMED: Array<[string, RegExp]> = [
  ["operations automated", new RegExp(`${B}operations automated${E}`, "iu")],
  ["automating their businesses", new RegExp(`${B}automating (?:their|your) business(?:es)?${E}`, "iu")],
  ["automate, grow, and scale", new RegExp(`${B}automate,? grow,? and scale${E}`, "iu")],
  ["real-time business intelligence", new RegExp(`${B}real[- ]?time business intelligence${E}`, "iu")],
  ["create an account in minutes", new RegExp(`${B}in (?:a few |mere )?minutes${E}`, "iu")],
];

/**
 * P319 R1 (ruling on A F4): true instructions, allowed by exact template and only these. They tell the visitor what to
 * do and how long a cooldown lasts; they claim nothing about the product. Any other match of a class still fails.
 */
export const ALLOWED: Array<[string, RegExp]> = [
  ["the sign-in rate-limit instruction (login-form.tsx)", /Wait up to 15 minutes and try again\./g],
  ["the resend cooldown note (login-form.tsx, signup/page.tsx)", /Please wait \d+s before requesting another email\./g],
  ["the resend cooldown button (signup/page.tsx)", /Resend available in \d+s/g],
];
const withoutAllowed = (t: string) => ALLOWED.reduce((s, [, p]) => s.replace(p, " "), t);
/** The page's readings, with the allowed instructions taken out. */
const read = () => readings().map(withoutAllowed).map(norm);

/**
 * P319 R1 (ruling on WEDGE's P238 R5 review): each page's copy is an approved list (auth-approved-copy.ts). Every shown
 * text node and every non-markup attribute value, in every state, must be on it, and every entry on it must still be
 * shown somewhere; the classes stay as a second net. Not copy, so not on the list: what this spec typed or served
 * (FIXTURE_DATA), and the `value` attribute (what a visitor typed).
 */
const FIXTURE_DATA = new Set([
  "Ada", "Lovelace", "ada_lovelace", "AL", "ada@example.com", "owner@p319.test", "p319", "The sign-in was cancelled",
  // the server's own refusal, shown as the server words it (the callback's workspace-access view)
  "Your access to this workspace has to be restored by an administrator before you can sign in to it. Contact support.",
]);
export function copyOf(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest("script, style, noscript, template") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const out: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(norm(n.textContent ?? ""));
  for (const el of document.body.querySelectorAll("*")) {
    for (const a of el.attributes) if (!MARKUP_ATTRIBUTES.has(a.name.toLowerCase()) && a.name !== "value") out.push(norm(a.value));
  }
  return out.filter((t) => t !== "" && !FIXTURE_DATA.has(t));
}
const approved = (t: string) => APPROVED_COPY.includes(t) || APPROVED_TEMPLATES.some(([, p]) => p.test(t));
/** The copy shown now that is not on the approved list. */
export const unapproved = () => [...new Set(copyOf().filter((t) => !approved(t)))];

/** The server, as each state needs it. */
const srv = {
  available: true as boolean | "fails",
  holdSignup: null as null | Promise<void>,
  resend: "sent" as "sent" | "cooldown",
  login: "rate_limited" as string,
  bootstrap: null as null | { status: number; body: unknown },
};
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
async function serve(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
  const p = url.pathname;
  if (p.endsWith("/identity/check-username")) return srv.available === "fails" ? json(500, {}) : json(200, { available: srv.available });
  if (p.endsWith("/identity/signup") && init?.method === "POST") {
    if (srv.holdSignup) await srv.holdSignup;
    return json(201, { status: "verification_sent", userId: "u-p319", email: "ada@example.com", verificationRequired: true });
  }
  if (p.endsWith("/identity/resend-verification")) return json(200, srv.resend === "cooldown" ? { status: "ok", verificationRequired: true, cooldownRemainingMs: 42000 } : { status: "ok", verificationRequired: true });
  if (p.endsWith("/identity/login")) return json(srv.login === "rate_limited" ? 429 : 401, { code: srv.login, message: "refused" });
  if (p.endsWith("/identity/forgot-password")) return json(200, { status: "ok" });
  if (p.endsWith("/identity/reset-password")) return json(200, { status: "ok" });
  if (p === "/auth/v1/user") return json(200, { email: "owner@p319.test", user_metadata: { full_name: "Ada Owner" }, identities: [] });
  if (p.endsWith("/identity/bootstrap") && srv.bootstrap) return json(srv.bootstrap.status, srv.bootstrap.body);
  return json(503, {});
}

const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const type = (placeholder: string, value: string) => act(async () => { fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } }); });
const at = (path: string) => window.history.replaceState(null, "", path);
const WAIT = { timeout: 10_000 };

async function signupStepOne(username = "ada_lovelace") {
  at("/auth/signup");
  render(<AuthSignup />);
  await settle();
  await type("John", "Ada");
  await type("Doe", "Lovelace");
  await type("johndoe", username);
}
async function signupStepTwo() {
  await signupStepOne();
  await waitFor(() => expect(screen.getByRole("button", { name: /^continue$/i })).not.toBeDisabled(), WAIT);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^continue$/i })); });
  await type("you@example.com", "ada@example.com");
  await type("Create a strong password", "abc"); // the strength meter and the rules show
  await settle();
}
async function signupCreate() {
  await signupStepTwo();
  await type("Create a strong password", "AnalyticalEngine1843");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /create account/i })); });
}
async function loginWith(path: string) {
  at(path);
  render(<AuthLoginPage />);
  await settle(); // the form reads window.location.search in an effect
}
async function loginSubmit(code: string) {
  srv.login = code;
  await loginWith("/auth/login");
  await type("you@example.com", "ada@example.com");
  fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "not-the-password" } });
  await act(async () => { fireEvent.submit(document.querySelector("form")!); });
}

/** Every screen of every auth page: [name, how it is reached, a line the state must show]. */
type Screen = [string, () => Promise<void>, RegExp];
export const SCREENS: Screen[] = [
  ["signup", async () => { at("/auth/signup"); render(<AuthSignup />); await settle(); }, /Create your account/],
  // P371 SWP-PUBLIC-SITE-MINOR (BUG-076): sign-up reached from /pricing's Flow "Start Free Trial" in USD.
  ["signup: a plan picked on the pricing page", async () => { at("/auth/signup?plan=FLOW&currency=USD"); render(<AuthSignup />); await settle(); }, /Plan picked on the pricing page/],
  ["signup: username taken", async () => { srv.available = false; await signupStepOne(); await screen.findByText(/taken/i, undefined, WAIT); }, /taken/i],
  ["signup: username check failed", async () => { srv.available = "fails"; await signupStepOne(); await screen.findByText(/verify username/i, undefined, WAIT); }, /verify username/i],
  ["signup: credentials, rules shown", signupStepTwo, /12 or more characters/],
  ["signup: username taken when the account is created", async () => {
    await signupStepTwo();
    await type("Create a strong password", "AnalyticalEngine1843");
    srv.available = false; // taken meanwhile: the check made at Create account says so
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /create account/i })); });
    await screen.findByText(/That username is taken/, undefined, WAIT);
  }, /That username is taken/],
  ["signup: creating the account", async () => {
    let release = () => {};
    srv.holdSignup = new Promise<void>((r) => { release = r; });
    await signupCreate();
    await screen.findByText(/Creating account/, undefined, WAIT);
    after.push(release);
  }, /Creating account/],
  ["signup: check your inbox", async () => { await signupCreate(); await screen.findByText("Check your inbox", undefined, WAIT); }, /Check your inbox/],
  ["signup: resend sent", async () => {
    srv.resend = "sent";
    await signupCreate();
    await screen.findByText("Check your inbox", undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend/i })); });
    await screen.findByText(/Verification email sent/, undefined, WAIT);
  }, /Verification email sent/],
  ["signup: resend cooldown", async () => {
    srv.resend = "cooldown";
    await signupCreate();
    await screen.findByText("Check your inbox", undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend/i })); });
    await screen.findByText(/Please wait 42s/, undefined, WAIT);
  }, /Resend available in 42s/],
  ["login", () => loginWith("/auth/login"), /Welcome back/],
  // The banners these two links are for ("Email verified!", "Password updated.") are not shown: the form seeds its
  // banner state from searchParams on the first render, before the effect that reads the URL (a product bug outside
  // P319, reported for the board). The page is read as served at each link; the banners' own words are read below.
  ["login: ?verified=1", () => loginWith("/auth/login?verified=1"), /Welcome back/],
  ["login: ?reset=1", () => loginWith("/auth/login?reset=1"), /Welcome back/],
  ["login: forgot password", async () => {
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /forgot/i })[0]); });
  }, /Reset password/],
  ["login: reset email sent", async () => {
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /forgot/i })[0]); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Check your inbox", undefined, WAIT);
  }, /Check your inbox/],
  ["login: rate limited", async () => { await loginSubmit("rate_limited"); await screen.findByText(/Too many attempts/, undefined, WAIT); }, /Too many attempts/],
  ["login: wrong password", async () => { await loginSubmit("invalid_credentials"); await screen.findByText(/don't match/, undefined, WAIT); }, /don't match/],
  ["login: email not verified, resend cooldown", async () => {
    srv.resend = "cooldown";
    await loginSubmit("email_not_confirmed");
    await screen.findByText(/verify your email/i, undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend verification/i })); });
    await screen.findByText(/Please wait 42s/, undefined, WAIT);
  }, /verify your email/i],
  ["login: email not verified, resend sent", async () => {
    srv.resend = "sent";
    await loginSubmit("email_not_confirmed");
    await screen.findByText(/verify your email/i, undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend verification/i })); });
    await screen.findByText(/Verification email sent/, undefined, WAIT);
  }, /Verification email sent/],
  ["start", async () => { at("/auth/start"); render(<AuthStartPage />); await settle(); }, /Choose how you want to continue/],
  ["reset-password: no valid link", async () => { at("/auth/reset-password"); render(<ResetPasswordPage />); await settle(); }, /invalid|expired/i],
  ["reset-password: valid link", async () => { at("/auth/reset-password#access_token=p319-recovery&type=recovery"); render(<ResetPasswordPage />); await settle(); }, /Set a new password/],
  ["reset-password: updated", async () => {
    at("/auth/reset-password#access_token=p319-recovery&type=recovery");
    render(<ResetPasswordPage />);
    await settle();
    for (const el of document.querySelectorAll('input[type="password"]')) fireEvent.change(el, { target: { value: "AnalyticalEngine1843" } });
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Password updated/, undefined, WAIT);
  }, /Password updated/],
  ["callback: working", async () => { at("/auth/callback#access_token=p319&refresh_token=p319r&expires_in=3600"); srv.bootstrap = null; const never = new Promise<Response>(() => {}); vi.mocked(fetch).mockImplementation(() => never); render(<AuthCallbackPage />); }, /\S/],
  ["callback: provider error", async () => { at("/auth/callback?error=access_denied&error_description=The+sign-in+was+cancelled"); render(<AuthCallbackPage />); await screen.findByText(/cancelled/i, undefined, WAIT); }, /cancelled/i],
  ["callback: email already in use", async () => {
    at("/auth/callback#access_token=p319&refresh_token=p319r&expires_in=3600");
    srv.bootstrap = { status: 409, body: { statusCode: 409, code: "account_email_conflict", message: "An account with this email already exists." } };
    render(<AuthCallbackPage />);
    await screen.findByText(/already in use/i, undefined, WAIT);
  }, /already in use/i],
  ["callback: workspace access to restore", async () => {
    at("/auth/callback#access_token=p319&refresh_token=p319r&expires_in=3600");
    srv.bootstrap = { status: 403, body: { statusCode: 403, code: "OWNER_MEMBERSHIP_REQUIRED", message: "Your access to this workspace has to be restored by an administrator before you can sign in to it. Contact support." } };
    render(<AuthCallbackPage />);
    await screen.findByText(/needs restoring/i, undefined, WAIT);
  }, /needs restoring/i],
];
const after: Array<() => void> = [];

const AUTH = join(__dirname, "..");
const SRV_DEFAULTS = { available: true, holdSignup: null, resend: "sent", login: "rate_limited", bootstrap: null } as const;
function freshServer() {
  Object.assign(srv, SRV_DEFAULTS);
  vi.stubGlobal("fetch", vi.fn(serve));
  window.localStorage.clear();
  window.sessionStorage.clear();
}
/** The head's copy: every string of the root layout's metadata (its viewport is settings, not copy). */
export async function headCopy(): Promise<string[]> {
  const strings = (v: unknown): string[] =>
    typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Record<string, unknown>).flatMap(strings) : [];
  const { metadata } = await import("../../layout");
  return strings(metadata).map(norm).filter((t) => t !== "");
}
/**
 * Every string of copy the auth pages show, in every state this spec reaches, and the head's: what the approved list
 * is checked against for entries no longer shown.
 */
export async function collectAllCopy(): Promise<string[]> {
  const seen = new Set<string>();
  const take = () => copyOf().forEach((t) => seen.add(t));
  for (const [, reach] of SCREENS) {
    freshServer();
    await reach();
    take();
    cleanup();
    after.splice(0).forEach((f) => f());
    at("/");
  }
  freshServer();
  for (const route of ROUTES) {
    const { default: RouteError } = await import(`../${route}/error.tsx`);
    const { default: Loading } = await import(`../${route}/loading.tsx`);
    render(<RouteError error={Object.assign(new Error("p319"), { digest: "p319" })} reset={() => {}} />);
    take();
    cleanup();
    render(<Loading />);
    take();
    cleanup();
  }
  vi.stubEnv("NODE_ENV", "development");
  vi.resetModules();
  const fresh = await import("@testing-library/react");
  const { default: DevLogin } = await import("../login/page");
  at("/auth/login");
  fresh.render(<DevLogin />);
  await waitFor(() => expect(document.body.textContent ?? "").toMatch(/Dev mode/), WAIT);
  take();
  fresh.cleanup();
  vi.unstubAllEnvs();
  for (const t of await headCopy()) seen.add(t);
  return [...seen].sort();
}
const ROUTES = ["callback", "login", "reset-password", "signup", "start"];

export function defineAuthPageCases(scheme: "http:" | "https:") {
  beforeEach(() => {
    Object.assign(srv, { available: true, holdSignup: null, resend: "sent", login: "rate_limited", bootstrap: null });
    vi.stubGlobal("fetch", vi.fn(serve));
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    after.splice(0).forEach((f) => f());
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    at("/");
  });

  it(`the document is served over ${scheme}`, () => {
    expect(window.location.protocol).toBe(scheme);
  });

  describe(`P319 R1: every screen of every auth page makes no claim of any class (${scheme})`, () => {
    for (const [name, reach, shows] of SCREENS) {
      it(`${name}: no class, and none of the named lines, in the text or any attribute`, async () => {
        await reach();
        expect(document.body.textContent ?? "", `${name}: the state was not reached`).toMatch(shows);
        expect(unapproved(), `${name} shows copy that is not on the approved list (auth-approved-copy.ts)`).toEqual([]);
        expect(claimIn(read()) ?? null, `${name} says`).toBeNull();
        for (const [line, p] of NAMED) for (const t of read()) expect(t, `${name} says "${line}"`).not.toMatch(p);
      });
    }
    it("login: the dev-only credentials banner (NODE_ENV development; never in a production build)", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.resetModules();
      const { render: freshRender, cleanup: freshCleanup } = await import("@testing-library/react");
      const { default: DevLogin } = await import("../login/page");
      at("/auth/login");
      freshRender(<DevLogin />);
      try {
        await waitFor(() => expect(document.body.textContent ?? "").toMatch(/Dev mode/), WAIT);
        expect(unapproved(), "the dev banner shows copy that is not on the approved list").toEqual([]);
        expect(claimIn(read()) ?? null, "the dev banner says").toBeNull();
      } finally {
        freshCleanup();
      }
    });
    for (const route of ROUTES) {
      it(`${route}: its error.tsx and loading.tsx`, async () => {
        const { default: RouteError } = await import(`../${route}/error.tsx`);
        const { default: Loading } = await import(`../${route}/loading.tsx`);
        render(<RouteError error={Object.assign(new Error("p319"), { digest: "p319" })} reset={() => {}} />);
        expect(document.body.textContent ?? "", "the error screen rendered nothing").toMatch(/\S/);
        expect(unapproved(), `${route}/error.tsx shows copy that is not on the approved list`).toEqual([]);
        expect(claimIn(read()) ?? null, `${route}/error.tsx says`).toBeNull();
        cleanup();
        render(<Loading />);
        expect(unapproved(), `${route}/loading.tsx shows copy that is not on the approved list`).toEqual([]);
        expect(claimIn(read()) ?? null, `${route}/loading.tsx says`).toBeNull();
      });
    }
  });
}

/** The head every auth page is served with (the root layout: no auth route has metadata or a layout of its own). */
export function defineHeadCases() {
  const strings = (v: unknown): string[] =>
    typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Record<string, unknown>).flatMap(strings) : [];
  it("P319 R1: every string of the root layout's metadata is approved copy", async () => {
    expect((await headCopy()).filter((t) => !approved(t)), "head copy that is not on the approved list").toEqual([]);
  });
  it("P319 R1 (B N2): the root layout's metadata and viewport, and its <meta> tags, make no claim", async () => {
    const { metadata, viewport } = await import("../../layout");
    const head = [...strings(metadata), ...strings(viewport)];
    expect(head.length, "no head text was read").toBeGreaterThan(5);
    expect(claimIn(head.map(norm)) ?? null, "the head says").toBeNull();
    const source = fs.readFileSync(join(AUTH, "..", "layout.tsx"), "utf8");
    const metas = [...source.matchAll(/<meta\b[^>]*>/g)].flatMap((m) => [...m[0].matchAll(/(?:name|content|property)="([^"]*)"/g)].map((a) => a[1]));
    expect(claimIn(metas.map(norm)) ?? null, "a <meta> tag says").toBeNull();
  });
  it("P319 R1 census: every auth route file is read here, and no auth route has metadata or a layout of its own", () => {
    const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? (d.name === "__tests__" ? [] : files(join(dir, d.name))) : [join(dir, d.name)]);
    const routeFiles = files(AUTH).map((f) => relative(AUTH, f).replace(/\\/g, "/")).filter((f) => /\/(page|layout|error|loading|template|not-found)\.tsx?$/.test(f)).sort();
    const read = ROUTES.flatMap((r) => [`${r}/error.tsx`, `${r}/loading.tsx`, r === "login" ? "login/page.tsx" : `${r}/page.tsx`]).sort();
    expect(routeFiles, "an auth route file this spec does not read").toEqual(read);
    for (const f of files(AUTH)) {
      expect(fs.readFileSync(f, "utf8"), `${relative(AUTH, f)} has metadata of its own (read it in the head case)`).not.toMatch(/export\s+(?:const\s+metadata|(?:async\s+)?function\s+generateMetadata)/);
    }
  });
}

/** The lines P319 and P319 R1 reworded, the lines they removed, and the allow-list's exactness. */
export function defineCopyCases() {
  describe("P319 / R1: the reworded lines say what the product does", () => {
    it("signup: the features, the intro and the footer", async () => {
      await SCREENS[0][1]();
      const said = readings()[1];
      expect(said).toMatch(/AI Assistant Drafts replies and suggests next steps/);
      expect(said).toMatch(/Smart Analytics Revenue, expense and cash-flow reports/);
      expect(said).toMatch(/Full CRM Pipeline, contacts & engagement/);
      expect(said).toMatch(/Bookings, invoices, payments and customers in one place, with a guided setup\./);
      expect(said).toMatch(/KeyFlowOS — Your business, in one place\./);
    });
    it("signup, credentials: the password rule reads as a rule", async () => {
      await SCREENS.find(([n]) => n === "signup: credentials, rules shown")![1]();
      expect(readings()[1]).toMatch(/12 or more characters/);
    });
    it("login: the heading, the intro, the features and the footer", async () => {
      await loginWith("/auth/login");
      const said = readings()[1];
      expect(said).toMatch(/Your business, in one place\./);
      expect(said).toMatch(/The AI-powered operating system built for Caribbean businesses\./);
      expect(said).toMatch(/AI Assistant Drafts replies and suggests next steps/);
      expect(said).toMatch(/Smart Analytics Revenue, expense and cash-flow reports/);
      expect(said).toMatch(/Caribbean-Ready TTD currency & local payments/);
      expect(said).toMatch(/KeyFlowOS — Your business, in one place\./);
    });
    it("start: the invitation, with no time", async () => {
      at("/auth/start");
      render(<AuthStartPage />);
      expect(readings()[1]).toMatch(/New here\? Create an account\./);
    });
  });
  describe("P319 R2 (review A's NITs): three lines say only what is so", () => {
    /** auth-security.service.ts's sign-in throttle windows, in minutes (the server's own numbers, not a copy). */
    const loginWindowsMinutes = () => {
      const source = fs.readFileSync(join(__dirname, "..", "..", "..", "..", "..", "server", "src", "modules", "identity", "auth-security.service.ts"), "utf8");
      return ["LOGIN_IP", "LOGIN_EMAIL"].map((rule) => {
        const m = new RegExp(String.raw`${rule}: \{[^}]*windowMs: (\d+) \* 60_000`).exec(source);
        expect(m, `${rule}'s window in auth-security.service.ts`).not.toBeNull();
        return Number(m![1]);
      });
    };

    it("reset-password: the form asks for a new password, and claims no password history (the server keeps none)", async () => {
      await SCREENS.find(([n]) => n === "reset-password: valid link")![1]();
      const said = readings()[1];
      expect(said).toMatch(/Choose a new password\./);
      expect(said).not.toMatch(/used before/i);
    });

    it("login: the rate-limit error names the throttle's real window (up to 15 minutes)", async () => {
      const windows = loginWindowsMinutes();
      expect(new Set(windows).size, "both sign-in throttles share one window").toBe(1);
      await SCREENS.find(([n]) => n === "login: rate limited")![1]();
      expect(readings()[1]).toMatch(new RegExp(String.raw`Too many attempts\. Wait up to ${windows[0]} minutes and try again\.`));
      expect(readings()[1]).not.toMatch(/a few minutes/);
    });

    it("signup and login say the verification email was sent in the same words", async () => {
      const sentLine = (text: string) => /Verification email sent[^.]*\.[^.]*\./.exec(text)?.[0];
      await SCREENS.find(([n]) => n === "signup: resend sent")![1]();
      const signup = sentLine(readings()[1]);
      cleanup();
      await SCREENS.find(([n]) => n === "login: email not verified, resend sent")![1]();
      const login = sentLine(readings()[1]);
      expect(signup).toBe("Verification email sent. Check your inbox.");
      expect(login).toBe(signup);
    });
  });

  describe("P319 / R1: the readings, the classes, the named lines and the allow-list", () => {
    it("the login banners' own words (not shown today: see the ?verified=1 screen) make no claim", () => {
      const source = fs.readFileSync(join(AUTH, "login", "login-form.tsx"), "utf8");
      const banners = ["Email verified! Sign in to continue.", "Password updated. Sign in with your new password."];
      for (const b of banners) expect(source, `the banner "${b}" is no longer the form's`).toContain(b);
      expect(claimIn(banners.map(norm)) ?? null).toBeNull();
    });
    it("the approved list (auth-approved-copy.ts) has no entry that is no longer shown, and each template is used", async () => {
      const seen = await collectAllCopy();
      expect(APPROVED_COPY.filter((e) => !seen.includes(e)), "approved copy no auth page shows any more").toEqual([]);
      for (const [what, p] of APPROVED_TEMPLATES) expect(seen.some((t) => p.test(t)), `the template for ${what} matches nothing shown`).toBe(true);
      expect(new Set(APPROVED_COPY).size, "an entry is listed twice").toBe(APPROVED_COPY.length);
    }, 120_000);
    it("the approved list itself makes no claim of any class, and none of the named lines", () => {
      expect(claimIn(APPROVED_COPY.map(withoutAllowed).map(norm)) ?? null).toBeNull();
      for (const [line, p] of NAMED) for (const t of APPROVED_COPY) expect(t, `the list approves "${line}"`).not.toMatch(p);
    });
    it("every line P319 and R1 remove is caught, by a class or by name", () => {
      for (const line of [
        "80-90% operations automated", "Join Caribbean entrepreneurs automating their businesses with AI.", "Set up takes less than 2 minutes.",
        "12+ chars", "Real-time business intelligence", "Your business, on autopilot.", "KeyFlowOS — Your business, on autopilot.",
      ]) expect(claimIn([norm(line)]), `"${line}" was not caught by a class`).toBeTruthy();
      for (const line of ["Create an account in minutes.", "Automate, grow, and scale with confidence.", "operations automated", "automating their businesses"]) {
        expect(NAMED.some(([, p]) => p.test(norm(line))), `"${line}" was not caught by name`).toBe(true);
      }
    });
    it("control: no class and no named line matches the pages' true copy", () => {
      for (const fine of [
        "Drafts replies and suggests next steps", "Revenue, expense and cash-flow reports", "Pipeline, contacts & engagement",
        "TTD currency & local payments", "Bookings, invoices, payments and customers in one place, with a guided setup.",
        "12 or more characters", "Create an account.", "Use at least 12 characters.", "Choose how you want to continue.",
        "Your business, in one place.", "The AI-powered operating system built for Caribbean businesses.", "KeyFlowOS — Your business, in one place.",
      ]) {
        expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
        expect(NAMED.some(([, p]) => p.test(norm(fine))), `"${fine}" (named)`).toBe(false);
      }
    });
    it("the allow-list takes out exactly its three templates, and nothing else a class would catch", () => {
      for (const ok of ["Too many attempts. Wait up to 15 minutes and try again.", "Please wait 42s before requesting another email.", "Resend available in 42s"]) {
        expect(claimIn([norm(ok)]), `"${ok}" is caught without the allow-list (or the entry is not needed)`).toBeTruthy();
        expect(claimIn([norm(withoutAllowed(ok))]), `"${ok}" is still caught with the allow-list`).toBeUndefined();
      }
      for (const claim of ["Wait up to 15 minutes: setup is done in 5 minutes.", "Please wait 42s while we set up your business in 2 minutes.", "Resend available in 42s. Live in 5 minutes.", "Done in a few minutes", "Ready in 42s"]) {
        expect(claimIn([norm(withoutAllowed(claim))]), `"${claim}" slipped through the allow-list`).toBeTruthy();
      }
    });
    it("control: the readings are the page's (several of the signup page's own lines, and its attributes)", async () => {
      await SCREENS[0][1]();
      const [, spoken, ...attrs] = readings();
      for (const line of [/Create your account/, /Start building/, /AI Assistant/, /Full CRM/]) expect(spoken).toMatch(line);
      expect(attrs.length, "no attribute was read").toBeGreaterThan(3);
      expect(attrs.some((a) => /John|Doe|johndoe/.test(a)), "the fields' placeholders were not read").toBe(true);
    });
  });
}

/** The classes are the shared helper's (P238 R5's); this spec adds only NAMED and ALLOWED. */
export const CLASS_NAMES = CLAIM_CLASSES.map(([name]) => name);
