/**
 * P319 FU-AUTH-PAGES-COPY-TRUE-ONLY (D-330 by extension, D-303, D-331): the public auth pages make no claim the product
 * does not back. Before: signup and login said "80-90% operations automated" and "Real-time business intelligence";
 * signup said "Join Caribbean entrepreneurs automating their businesses with AI. Set up takes less than 2 minutes.";
 * the start page said "Create an account in minutes."
 *
 * Every auth page (signup, login, start, reset-password, callback) is rendered and read: its text as shown, its text with
 * word boundaries kept, and every text attribute (helpers/claim-classes, P238 R4's classes). No auth page reads the
 * scheme (pinned below), so each is read once. Two lines the classes do not reach are pinned by name: "Real-time
 * business intelligence" (P238 keeps "real-time" as true homepage copy) and a time with no number ("in minutes").
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import { join, relative } from "node:path";
import { render, cleanup, act, fireEvent, screen, waitFor } from "@testing-library/react";
import { CLAIM_CLASSES, claimIn, norm, readings, spoken } from "@/__tests__/helpers/claim-classes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/auth",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

import AuthSignup from "../signup/page";
import AuthLoginPage from "../login/page";
import AuthStartPage from "../start/page";
import ResetPasswordPage from "../reset-password/page";
import AuthCallbackPage from "../callback/page";

/** The two routes signup calls (as signup-username-throttle's double answers them); anything else is refused. */
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (url.pathname === "/identity/check-username") return json(200, { available: true });
    if (url.pathname === "/identity/signup" && init?.method === "POST") {
      return json(201, { status: "verification_sent", userId: "u-p319", email: "ada@example.com", verificationRequired: true });
    }
    return json(503, {});
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const type = (placeholder: string, value: string) => act(async () => { fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } }); });
async function signupStepTwo() {
  render(<AuthSignup />);
  await settle();
  await type("John", "Ada");
  await type("Doe", "Lovelace");
  await type("johndoe", "ada_lovelace");
  await waitFor(() => expect(screen.getByRole("button", { name: /continue/i })).not.toBeDisabled(), { timeout: 3000 });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /continue/i })); });
  await type("you@example.com", "ada@example.com");
  await type("Create a strong password", "abc"); // the strength meter and the rules show
  await settle();
}

/** Every auth page, and each of signup's screens, as a reader meets it. */
const PAGES: Array<[string, string, () => Promise<void>]> = [
  ["signup", "signup", async () => { render(<AuthSignup />); await settle(); }],
  ["signup (credentials, rules shown)", "signup", async () => { await signupStepTwo(); expect(screen.getByPlaceholderText("Create a strong password")).toBeTruthy(); }],
  ["signup (check your inbox)", "signup", async () => {
    await signupStepTwo();
    await type("Create a strong password", "AnalyticalEngine1843");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /create account/i })); });
    await screen.findByText("Check your inbox");
  }],
  ["login", "login", async () => { render(<AuthLoginPage />); await settle(); }], // mount effects (the login form reads the URL)
  ["start", "start", async () => { render(<AuthStartPage />); await settle(); }],
  ["reset-password", "reset-password", async () => { render(<ResetPasswordPage />); await settle(); }],
  ["callback", "callback", async () => { render(<AuthCallbackPage />); await settle(); }],
];
const show = (name: string) => PAGES.find(([n]) => n === name)![2]();

/** Lines no class reaches, pinned by name. */
const NAMED = [
  /real[- ]time business intelligence/i,
  /operations automated/i,
  /automating their businesses/i,
  /\bin (?:a few )?minutes\b/i,
  /\bin seconds\b/i,
];

describe("P319: every auth page makes no claim of any class", () => {
  for (const [name, , page] of PAGES) {
    for (const [what] of CLAIM_CLASSES) {
      it(`${name}: no ${what}, in the text or in any attribute`, async () => {
        await page();
        const only = CLAIM_CLASSES.filter(([w]) => w === what);
        const found = readings().flatMap((t) => only.flatMap(([, ps]) => ps.map((p) => t.match(p)?.[0]).filter(Boolean)));
        expect(found, `${name} says (${what})`).toEqual([]);
      });
    }
    it(`${name}: none of the lines the classes do not reach`, async () => {
      await page();
      for (const line of NAMED) for (const t of readings()) expect(t, `${name} says ${line}`).not.toMatch(line);
    });
  }
});

describe("P319: the reworded lines say what the product does", () => {
  it("signup: the features and the intro", async () => {
    await show("signup");
    const said = spoken();
    expect(said).toMatch(/AI Assistant Drafts replies and suggests next steps/);
    expect(said).toMatch(/Smart Analytics Revenue, expense and cash-flow reports/);
    expect(said).toMatch(/Full CRM Pipeline, contacts & engagement/);
    expect(said).toMatch(/Bookings, invoices, payments and customers in one place, with a guided setup\./);
  });
  it("signup, credentials: the password rule reads as a rule", async () => {
    await show("signup (credentials, rules shown)");
    expect(spoken()).toMatch(/12 or more characters/);
  });
  it("login: the features", async () => {
    await show("login");
    const said = spoken();
    expect(said).toMatch(/AI Assistant Drafts replies and suggests next steps/);
    expect(said).toMatch(/Smart Analytics Revenue, expense and cash-flow reports/);
    expect(said).toMatch(/Caribbean-Ready TTD currency & local payments/);
  });
  it("start: the invitation, with no time", async () => {
    await show("start");
    expect(spoken()).toMatch(/New here\? Create an account\./);
  });
});

describe("P319: the readings and the classes", () => {
  it("the lines this packet removes are each caught, by a class or by name", () => {
    for (const line of [
      "80-90% operations automated",
      "Join Caribbean entrepreneurs automating their businesses with AI.",
      "Set up takes less than 2 minutes.",
      "12+ chars",
    ]) expect(claimIn([norm(line)]), `"${line}" was not caught by a class`).toBeTruthy();
    for (const line of ["Real-time business intelligence", "Create an account in minutes."]) {
      expect(NAMED.some((p) => p.test(line)), `"${line}" was not caught by name`).toBe(true);
    }
  });
  it("control: no class and no named line matches the pages' true copy", () => {
    for (const fine of [
      "Drafts replies and suggests next steps", "Revenue, expense and cash-flow reports", "Pipeline, contacts & engagement",
      "TTD currency & local payments", "Bookings, invoices, payments and customers in one place, with a guided setup.",
      "12 or more characters", "Create an account.", "Use at least 12 characters.", "Choose how you want to continue.",
    ]) {
      expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
      expect(NAMED.some((p) => p.test(fine)), `"${fine}" (named)`).toBe(false);
    }
  });
  it("control: the readings are the page's (the signup form and its attributes)", async () => {
    await show("signup");
    const all = readings();
    expect(all[1]).toMatch(/Create/i);
    expect(all.length, "the attributes were read too").toBeGreaterThan(2);
  });
});

describe("P319: the auth pages are read once, because none of them reads the scheme", () => {
  const AUTH = join(__dirname, "..");
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? (d.name === "__tests__" ? [] : files(join(dir, d.name))) : /\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
  it("no auth page source reads the scheme (no http/https branch to read twice)", () => {
    const readers = files(AUTH).filter((f) => /location\.protocol|useServedOverHttps|isSecureContext|servedOverHttps/.test(fs.readFileSync(f, "utf8")));
    expect(readers.map((f) => relative(AUTH, f))).toEqual([]);
  });
  it("every auth page is one this spec renders", () => {
    const pages = files(AUTH).filter((f) => f.endsWith("page.tsx")).map((f) => relative(AUTH, f).split(/[\\/]/)[0]).sort();
    expect(pages).toEqual([...new Set(PAGES.map(([, page]) => page))].sort());
  });
});
