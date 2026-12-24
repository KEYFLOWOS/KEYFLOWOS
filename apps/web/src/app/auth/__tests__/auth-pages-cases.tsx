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
import ts from "typescript";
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
  // P319 R3: the 60-minute throttles' instruction (signup, resend, reset-password): how long to wait, true by the
  // server's windows (pinned in R3-1); it claims nothing about the product.
  ["the hour rate-limit instruction (signup/page.tsx, login-form.tsx, reset-password/page.tsx)", /Wait up to an hour and try again\./g],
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
  // P319 R3: the server's own words for a refusal the page passes through (an unknown sign-in refusal)
  "refused",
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
  // P319 R3: the answers the states below need.
  signup: "sent" as "sent" | "rate_limited" | "empty",
  resendCode: null as null | "rate_limited",
  forgot: 200 as number,
  magic: 200 as number,
  reset: { status: 200, body: { status: "ok" } as unknown },
  token: { status: 200, body: { access_token: "p319-oauth", refresh_token: "p319r", expires_in: 3600 } as unknown },
  user: 200 as number,
  holdUsername: null as null | Promise<void>,
};
function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
async function serve(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
  const p = url.pathname;
  if (p.endsWith("/identity/check-username")) {
    if (srv.holdUsername) await srv.holdUsername;
    return srv.available === "fails" ? json(500, {}) : json(200, { available: srv.available });
  }
  if (p.endsWith("/identity/signup") && init?.method === "POST") {
    if (srv.holdSignup) await srv.holdSignup;
    // The server's 429 (auth-security.service.ts: code rate_limited and its own words, which the page does not show).
    if (srv.signup === "rate_limited") return json(429, { code: "rate_limited", message: "Too many attempts. Please wait a few minutes and try again." });
    if (srv.signup === "empty") return new Response("", { status: 200 });
    return json(201, { status: "verification_sent", userId: "u-p319", email: "ada@example.com", verificationRequired: true });
  }
  if (p.endsWith("/identity/resend-verification")) {
    if (srv.resendCode === "rate_limited") return json(429, { code: "rate_limited", message: "Too many attempts. Please wait a few minutes and try again." });
    return json(200, srv.resend === "cooldown" ? { status: "ok", verificationRequired: true, cooldownRemainingMs: 42000 } : { status: "ok", verificationRequired: true });
  }
  if (p.endsWith("/identity/login")) {
    if (srv.login === "ok") return json(200, { status: "authenticated", accessToken: "p319-access", refreshToken: "p319-refresh", email: "ada@example.com" });
    return json(srv.login === "rate_limited" ? 429 : 401, { code: srv.login, message: "refused" });
  }
  if (p.endsWith("/identity/forgot-password")) return json(srv.forgot, srv.forgot === 200 ? { status: "ok" } : { message: "refused" });
  if (p.endsWith("/identity/magic-link")) return json(srv.magic, srv.magic === 200 ? { status: "sent" } : { message: "refused" });
  if (p.endsWith("/identity/reset-password")) return json(srv.reset.status, srv.reset.body);
  if (p === "/auth/v1/token") return json(srv.token.status, srv.token.body);
  if (p === "/auth/v1/user") return srv.user === 200 ? json(200, { email: "owner@p319.test", user_metadata: { full_name: "Ada Owner" }, identities: [] }) : json(srv.user, {});
  if (p.endsWith("/identity/bootstrap") && srv.bootstrap) return json(srv.bootstrap.status, srv.bootstrap.body);
  return json(503, {});
}

const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const type = (placeholder: string, value: string) => act(async () => { fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } }); });
const at = (path: string) => window.history.replaceState(null, "", path);
const WAIT = { timeout: 10_000 };

async function openOptionalProfileDetails() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /add profile details/i }));
  });
}

async function signupStepOne(username = "ada_lovelace") {
  at("/auth/signup");
  render(<AuthSignup />);
  await settle();
  await openOptionalProfileDetails();
  await type("John", "Ada");
  await type("Doe", "Lovelace");
  await type("johndoe", username);
}
async function signupStepTwo() {
  await signupStepOne();
  await settle(600);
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

/** P319 R4: the signup page with `value` typed in the optional username field, once its check has run. */
async function usernameTyped(value: string) {
  at("/auth/signup");
  render(<AuthSignup />);
  await settle();
  await openOptionalProfileDetails();
  await type("johndoe", value);
  await settle(600);
}

export const SCREENS: Screen[] = [
  ["signup", async () => { at("/auth/signup"); render(<AuthSignup />); await settle(); }, /Create your account/],
  // P371 SWP-PUBLIC-SITE-MINOR (BUG-076): sign-up reached from /pricing's Flow "Start Free Trial" in USD.
  ["signup: a plan picked on the pricing page", async () => { at("/auth/signup?plan=FLOW&currency=USD"); render(<AuthSignup />); await settle(); }, /Plan picked on the pricing page/],
  ["signup: username taken", async () => { srv.available = false; await signupStepOne(); await screen.findByText(/taken/i, undefined, WAIT); }, /taken/i],
  ["signup: username check failed", async () => { srv.available = "fails"; await signupStepOne(); await screen.findByText(/verify username/i, undefined, WAIT); }, /verify username/i],
  // P319 R4 (review A W11): the username's format lines (lib/username-availability.ts validateUsernameFormat, through
  // hooks/use-username-availability.ts), shown under the field. An empty field shows none (R4-2): it resets the check.
  ["signup: username too short", async () => { await usernameTyped("a"); await screen.findByText(/at least 2 characters/, undefined, WAIT); }, /at least 2 characters/],
  ["signup: username too long", async () => { await usernameTyped("a".repeat(33)); await screen.findByText(/no more than 32 characters/, undefined, WAIT); }, /no more than 32 characters/],
  ["signup: username has other characters", async () => { await usernameTyped("ada!lovelace"); await screen.findByText(/can only contain/, undefined, WAIT); }, /can only contain/],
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
  // The banners these links are for show since main's P309a (the form reads them at render); sweep S5: a verification
  // link that failed (its error in the fragment) says so instead of "Email verified!" (login-verified-banner-truth).
  ["login: ?verified=1", () => loginWith("/auth/login?verified=1"), /Email verified! Sign in to continue\./],
  ["login: ?verified=1, the link expired", () => loginWith("/auth/login?verified=1#error=access_denied&error_code=otp_expired"), /That verification link didn't work/],
  ["login: ?reset=1", () => loginWith("/auth/login?reset=1"), /Password updated\. Sign in with your new password\./],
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
  // P319 R3 (review B F2): the states R2 never reached.
  ["login: password reset required", async () => { await loginSubmit("password_reset_required"); await screen.findByText(/Password reset required/, undefined, WAIT); }, /continue with Google/],
  ["login: sign-in unavailable", async () => { await loginSubmit("signin_unavailable"); await screen.findByText(/temporarily unavailable/, undefined, WAIT); }, /temporarily unavailable/],
  ["login: sign-in failed", async () => { await loginSubmit("signin_failed"); await screen.findByText(/^Sign in failed\. Please try again\.$/, undefined, WAIT); }, /Sign in failed\. Please try again\./],
  ["login: another refusal (the server's words)", async () => { await loginSubmit("p319_unknown"); await screen.findByText("refused", undefined, WAIT); }, /Welcome back/],
  ["login: workspace not created", async () => {
    srv.login = "ok";
    srv.bootstrap = { status: 200, body: {} };
    await loginWith("/auth/login");
    await type("you@example.com", "ada@example.com");
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "AnalyticalEngine1843" } });
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Could not create workspace/, undefined, WAIT);
  }, /Could not create workspace/],
  ["login: forgot password, no email", async () => {
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /forgot/i })[0]); });
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Enter your email address.", undefined, WAIT);
  }, /Enter your email address\./],
  ["login: forgot password, rate limited", async () => {
    srv.forgot = 429;
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /forgot/i })[0]); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Too many reset requests/, undefined, WAIT);
  }, /Too many reset requests/],
  ["login: forgot password, not sent", async () => {
    srv.forgot = 500;
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /forgot/i })[0]); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Could not send the reset email/, undefined, WAIT);
  }, /Could not send the reset email/],
  ["login: email not verified, resend rate limited", async () => {
    srv.resendCode = "rate_limited";
    await loginSubmit("email_not_confirmed");
    await screen.findByText(/verify your email/i, undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend verification/i })); });
    await screen.findByText(/Too many attempts/, undefined, WAIT);
  }, /Too many attempts/],
  ["login: email not verified, resend with no email", async () => {
    await loginSubmit("email_not_confirmed");
    await screen.findByText(/verify your email/i, undefined, WAIT);
    await type("you@example.com", "");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend verification/i })); });
    await screen.findByText("Enter your email address first.", undefined, WAIT);
  }, /Enter your email address first\./],
  ["login: email sign-in link", async () => {
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i })); });
  }, /Email sign-in link/],
  ["login: sign-in link sent", async () => {
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i })); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Check your inbox", undefined, WAIT);
  }, /We sent you a sign-in link/],
  ["login: sign-in link rate limited", async () => {
    srv.magic = 429;
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i })); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Too many sign-in link requests/, undefined, WAIT);
  }, /Too many sign-in link requests/],
  ["login: sign-in link not sent", async () => {
    srv.magic = 500;
    await loginWith("/auth/login");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i })); });
    await type("you@example.com", "ada@example.com");
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText(/Could not send the sign-in link/, undefined, WAIT);
  }, /Could not send the sign-in link/],
  ["login: last used badge shown", async () => {
    window.localStorage.setItem("kf_last_auth_method", "google");
    await loginWith("/auth/login");
    await screen.findByText("Last used", undefined, WAIT);
  }, /Last used/],
  ["signup: email missing", async () => {
    at("/auth/signup");
    render(<AuthSignup />);
    await settle();
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Enter your email address.", undefined, WAIT);
  }, /Enter your email address\./],
  ["signup: username still being checked", async () => {
    let release = () => {};
    srv.holdUsername = new Promise<void>((r) => { release = r; });
    at("/auth/signup");
    render(<AuthSignup />);
    await settle();
    await type("you@example.com", "ada@example.com");
    await type("Create a strong password", "AnalyticalEngine1843");
    await openOptionalProfileDetails();
    await type("johndoe", "ada_lovelace");
    await settle(600);
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Checking username availability…", undefined, WAIT);
    after.push(release);
  }, /Checking username availability/],
  ["signup: username not checked yet", async () => {
    at("/auth/signup");
    render(<AuthSignup />);
    await settle();
    await type("you@example.com", "ada@example.com");
    await type("Create a strong password", "AnalyticalEngine1843");
    await openOptionalProfileDetails();
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("johndoe"), { target: { value: "ada_lovelace" } });
      fireEvent.submit(document.querySelector("form")!);
    });
    await screen.findByText(/Please wait for username verification\.|Checking username availability/, undefined, WAIT);
  }, /Please wait for username verification\.|Checking username availability/],
  ["signup: password rules not met", async () => {
    await signupStepTwo();
    await act(async () => { fireEvent.submit(document.querySelector("form")!); });
    await screen.findByText("Please meet all password requirements.", undefined, WAIT);
  }, /Please meet all password requirements\./],
  ["signup: rate limited at Create account", async () => {
    srv.signup = "rate_limited";
    await signupCreate();
    await screen.findByText(/Too many attempts/, undefined, WAIT);
  }, /Too many attempts/],
  ["signup: no answer from the server", async () => {
    srv.signup = "empty";
    await signupCreate();
    await screen.findByText(/^Sign up failed\.$/, undefined, WAIT);
  }, /Sign up failed\./],
  ["signup: resend rate limited", async () => {
    srv.resendCode = "rate_limited";
    await signupCreate();
    await screen.findByText("Check your inbox", undefined, WAIT);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /resend/i })); });
    await screen.findByText(/Too many attempts/, undefined, WAIT);
  }, /Too many attempts/],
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
  ...(["Short1", "nodigitsatallhere", "123456789012345", "mismatch"] as const).map((kind): Screen => [
    `reset-password: refused before sending (${kind})`,
    async () => {
      at("/auth/reset-password#access_token=p319-recovery&type=recovery");
      render(<ResetPasswordPage />);
      await settle();
      const [pw, confirm] = [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')];
      fireEvent.change(pw, { target: { value: kind === "mismatch" ? "AnalyticalEngine1843" : kind } });
      fireEvent.change(confirm, { target: { value: kind === "mismatch" ? "AnalyticalEngine1844" : kind } });
      await act(async () => { fireEvent.submit(document.querySelector("form")!); });
      await settle();
    },
    { Short1: /at least 12 characters/, nodigitsatallhere: /at least one number/, "123456789012345": /at least one letter/, mismatch: /don't match/ }[kind],
  ]),
  ...([
    ["expired", { status: 400, body: { message: "Token has expired or is invalid" } }, /This reset link has expired/],
    ["refused with no reason", { status: 400, body: {} }, /Could not update password\./],
    ["rate limited", { status: 429, body: { code: "rate_limited", message: "Too many attempts. Please wait a few minutes and try again." } }, /Too many attempts/],
  ] as const).map(([what, answer, shows]): Screen => [
    `reset-password: the server says ${what}`,
    async () => {
      srv.reset = answer as typeof srv.reset;
      at("/auth/reset-password#access_token=p319-recovery&type=recovery");
      render(<ResetPasswordPage />);
      await settle();
      for (const el of document.querySelectorAll('input[type="password"]')) fireEvent.change(el, { target: { value: "AnalyticalEngine1843" } });
      await act(async () => { fireEvent.submit(document.querySelector("form")!); });
      await screen.findByText(shows, undefined, WAIT);
    },
    shows,
  ]),
  ["reset-password: password shown", async () => {
    at("/auth/reset-password#access_token=p319-recovery&type=recovery");
    render(<ResetPasswordPage />);
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /show password/i })); });
  }, /Set a new password/],
  ["callback: code without its verifier", async () => { at("/auth/callback?code=p319code"); render(<AuthCallbackPage />); await screen.findByText(/Missing PKCE verifier/, undefined, WAIT); }, /Missing PKCE verifier/],
  ["callback: code not exchanged", async () => {
    window.localStorage.setItem("kf_oauth_code_verifier", "p319-verifier");
    srv.token = { status: 400, body: {} };
    at("/auth/callback?code=p319code");
    render(<AuthCallbackPage />);
    await screen.findByText(/Failed to exchange OAuth code/, undefined, WAIT);
  }, /Failed to exchange OAuth code/],
  ["callback: no access token", async () => {
    window.localStorage.setItem("kf_oauth_code_verifier", "p319-verifier");
    srv.token = { status: 200, body: {} };
    at("/auth/callback?code=p319code");
    render(<AuthCallbackPage />);
    await screen.findByText(/No access token received/, undefined, WAIT);
  }, /No access token received/],
  ["callback: user not read", async () => {
    srv.user = 500;
    at("/auth/callback#access_token=p319&refresh_token=p319r&expires_in=3600");
    render(<AuthCallbackPage />);
    await screen.findByText(/Failed to get user info/, undefined, WAIT);
  }, /Failed to get user info/],
  ["callback: workspace not created", async () => {
    srv.bootstrap = { status: 200, body: {} };
    at("/auth/callback#access_token=p319&refresh_token=p319r&expires_in=3600");
    render(<AuthCallbackPage />);
    await screen.findByText(/Could not create workspace/, undefined, WAIT);
  }, /Could not create workspace/],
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
const SRV_DEFAULTS = {
  available: true, holdSignup: null, resend: "sent", login: "rate_limited", bootstrap: null,
  signup: "sent", resendCode: null, forgot: 200, magic: 200, reset: { status: 200, body: { status: "ok" } },
  token: { status: 200, body: { access_token: "p319-oauth", refresh_token: "p319r", expires_in: 3600 } }, user: 200, holdUsername: null,
} as const;
function freshServer() {
  Object.assign(srv, SRV_DEFAULTS);
  vi.stubGlobal("fetch", vi.fn(serve));
  window.localStorage.clear();
  window.sessionStorage.clear();
}
/**
 * P319 R3 (review B F2): the copy written in the auth pages' source, whether or not a screen reaches it. Every
 * user-facing string literal: JSX text; the aria-label, placeholder, title, alt and label attributes; the arguments of
 * setError, setResendNote, setBanner, setNotice and new Error; the label, desc, title, text, description and message
 * properties of object literals; variables named for copy (message, msg, text, label, title, error, note); and any
 * string a JSX expression or those arguments can evaluate to (both branches of
 * a conditional, either side of || and ??). A template literal is read with each expression as 42.
 */
const COPY_CALLS = new Set(["setError", "setResendNote", "setBanner", "setNotice", "Error"]);
const COPY_ATTRIBUTES = new Set(["aria-label", "placeholder", "title", "alt", "label"]);
const COPY_PROPERTIES = new Set(["label", "desc", "title", "text", "description", "message", "error"]);
/** A variable named for copy (`const message = err instanceof Error ? err.message : "…"`), whose strings are read too. */
const COPY_VARIABLES = /^(?:message|msg|text|label|title|error|note|notice)$/i;
/**
 * P319 R4 (review A W11, MINOR): the auth pages also show copy written outside src/app/auth. Each module an auth page
 * imports is one of these (pinned by R4-1): read whole (its copy is the auth pages'), read by function (a shared
 * transport: only the functions the auth pages import, and the module's own or these modules' functions they call),
 * or carrying no copy of its own, with why.
 */
const SRC = join(AUTH, "..", "..");
export const COPY_MODULES = ["lib/username-availability.ts", "hooks/use-username-availability.ts", "components/ui/route-error-fallback.tsx"];
export const SCOPED_MODULES = ["lib/client.ts", "lib/api.ts", "lib/workspace.ts"];
export const NO_COPY_MODULES: Record<string, string> = {
  "lib/oauth-pkce.ts": "the PKCE verifier and challenge: no text a page shows",
  "lib/oauth-state.ts": "the OAuth state value: no text a page shows",
  "lib/safe-redirect.ts": "where to go after sign-in: a path, never shown",
  "components/ui/page-skeleton.tsx": "the loading placeholder: grey blocks, no text",
  "components/ui/key-lattice-field.tsx": "purely decorative geometric canvas (aria-hidden): no text",
  "components/ui/key-sigil-seal.tsx": "purely decorative sacred geometry SVG sigil (aria-hidden): no text",
  "components/ui/key-hologram-entity.tsx": "purely decorative 4D holographic entity canvas (aria-hidden): no text",
  "components/ui/key-hologram-3d-lazy.tsx": "purely decorative lazy 3D holographic spirit orb (aria-hidden): no text",
  "components/ui/safe-3d-boundary.tsx": "purely structural WebGL ErrorBoundary wrapper: no text",
  "components/ui/magnetic-surface.tsx": "3D magnetic specular glass wrapper: no text",
  "lib/sensory/sensory-engine.ts": "haptic and Web Audio feedback primitives: no text a page shows",
};
/** The module an import specifier names ("@/lib/x" or a relative path), as a path under src, or null (a package). */
export function importedModule(fromFile: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? join(fromFile, "..", spec) : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return relative(SRC, candidate).replace(/\\/g, "/");
  }
  return null;
}
/** Every import of every auth page (outside __tests__): the module, and the names it imports. */
export function authImports(): Array<{ file: string; module: string; names: string[] }> {
  const files = fs.readdirSync(AUTH, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"));
  return files.flatMap((file) => {
    const path = join(AUTH, file);
    const sf = ts.createSourceFile(file, fs.readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    return sf.statements.filter(ts.isImportDeclaration).flatMap((d) => {
      const mod = importedModule(path, (d.moduleSpecifier as ts.StringLiteral).text);
      const bindings = d.importClause?.namedBindings;
      const names = bindings && ts.isNamedImports(bindings) ? bindings.elements.map((e) => (e.propertyName ?? e.name).text) : [];
      return mod ? [{ file, module: mod, names }] : [];
    });
  });
}
/** The top-level functions (declarations and `const f = (…) => …`) of a source file, by name. */
function topLevelFunctions(sf: ts.SourceFile): Map<string, ts.Node> {
  const out = new Map<string, ts.Node>();
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name) out.set(st.name.text, st);
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) out.set(d.name.text, d);
    }
  }
  return out;
}

export function sourceCopy(): Array<{ file: string; line: number; text: string; pattern?: RegExp }> {
  const files = fs.readdirSync(AUTH, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__"))
    .sort();
  const parsed = new Map<string, ts.SourceFile>();
  const parse = (mod: string) => {
    if (!parsed.has(mod)) {
      parsed.set(mod, ts.createSourceFile(mod, fs.readFileSync(join(SRC, mod), "utf8"), ts.ScriptTarget.Latest, true, mod.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
    }
    return parsed.get(mod)!;
  };
  // Whole files: the auth pages' own, and COPY_MODULES. Scoped: the functions reached from the auth pages' imports.
  const sources: Array<{ file: string; sf: ts.SourceFile; roots: ts.Node[] }> = [
    ...files.map((f) => { const sf = parse(relative(SRC, join(AUTH, f))); return { file: f, sf, roots: [sf as ts.Node] }; }),
    ...COPY_MODULES.map((m) => { const sf = parse(m); return { file: m, sf, roots: [sf as ts.Node] }; }),
  ];
  const queue = authImports().filter((i) => SCOPED_MODULES.includes(i.module)).flatMap((i) => i.names.map((n) => [i.module, n] as const));
  const done = new Set<string>();
  const scoped = new Map<string, ts.Node[]>();
  while (queue.length > 0) {
    const [mod, name] = queue.shift()!;
    if (done.has(`${mod}#${name}`)) continue;
    done.add(`${mod}#${name}`);
    const sf = parse(mod);
    const fn = topLevelFunctions(sf).get(name);
    if (!fn) continue;
    scoped.set(mod, [...(scoped.get(mod) ?? []), fn]);
    // The functions it calls: this module's own, and those it imports from another scoped module.
    const imported = new Map<string, string>();
    for (const d of sf.statements.filter(ts.isImportDeclaration)) {
      const target = importedModule(join(SRC, mod), (d.moduleSpecifier as ts.StringLiteral).text);
      const bindings = d.importClause?.namedBindings;
      if (target && SCOPED_MODULES.includes(target) && bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) imported.set(e.name.text, target);
    }
    const calls = (node: ts.Node): void => {
      if (ts.isIdentifier(node)) {
        if (topLevelFunctions(sf).has(node.text)) queue.push([mod, node.text]);
        else if (imported.has(node.text)) queue.push([imported.get(node.text)!, node.text]);
      }
      ts.forEachChild(node, calls);
    };
    calls(fn);
  }
  for (const [mod, roots] of scoped) sources.push({ file: mod, sf: parse(mod), roots });
  const out: Array<{ file: string; line: number; text: string; pattern?: RegExp }> = [];
  for (const { file, sf, roots } of sources) {
    const take = (node: ts.Node, value: string, pattern?: RegExp) => {
      // JSX text keeps its HTML entities; the page shows them decoded.
      const decoded = value.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
      const t = norm(decoded);
      if (t !== "" && /[A-Za-z]/.test(t) && !t.startsWith("/") && !/^https?:/.test(t)) out.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: t, pattern });
    };
    /** Every string an expression can evaluate to: literals, templates (expressions as 42), and both branches. */
    const strings = (e: ts.Expression | undefined): void => {
      if (!e) return;
      if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) return strings(e.expression);
      if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return take(e, e.text);
      if (ts.isTemplateExpression(e)) {
        // P371: also its pattern (each expression any text), so a line made from a table (a plan's name) is approved
        // when an approved entry is one of its forms.
        const esc = (t: string) => norm(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = new RegExp(`^${esc(e.head.text)}${e.templateSpans.map((sp) => `.+?${esc(sp.literal.text)}`).join("")}$`);
        return take(e, e.head.text + e.templateSpans.map((sp) => `42${sp.literal.text}`).join(""), pattern);
      }
      if (ts.isConditionalExpression(e)) { strings(e.whenTrue); strings(e.whenFalse); return; }
      if (ts.isBinaryExpression(e) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(e.operatorToken.kind)) {
        strings(e.left); strings(e.right); return;
      }
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) take(node, node.text);
      else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) strings(node.expression);
      else if (ts.isJsxAttribute(node) && COPY_ATTRIBUTES.has(node.name.getText(sf))) {
        if (node.initializer && ts.isStringLiteral(node.initializer)) take(node.initializer, node.initializer.text);
        else if (node.initializer && ts.isJsxExpression(node.initializer)) strings(node.initializer.expression);
      } else if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && COPY_CALLS.has(node.expression.getText(sf).replace(/^.*\./, ""))) {
        for (const arg of node.arguments ?? []) strings(arg);
      } else if (ts.isPropertyAssignment(node) && COPY_PROPERTIES.has(node.name.getText(sf))) strings(node.initializer);
      else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && COPY_VARIABLES.test(node.name.text)) strings(node.initializer);
      ts.forEachChild(node, visit);
    };
    for (const root of roots) visit(root);
  }
  return out;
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
    Object.assign(srv, SRV_DEFAULTS);
    vi.stubGlobal("fetch", vi.fn(serve));
    window.localStorage.clear();
    window.sessionStorage.clear();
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
      expect(said).not.toMatch(/AI Assistant|Drafts replies|Smart Analytics/);
      expect(said).toMatch(/Reports Revenue, expense and cash-flow reports/);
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
      expect(said).not.toMatch(/AI Assistant|Drafts replies|Smart Analytics/);
      expect(said).toMatch(/Reports Revenue, expense and cash-flow reports/);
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

  describe("P319 R3 (review B): the rate limits name their windows; every written line is approved; one password rule", () => {
    /** auth-security.service.ts's windows for these rules, in minutes (the server's own numbers). */
    const windowsMinutes = (rules: string[]) => {
      const source = fs.readFileSync(join(__dirname, "..", "..", "..", "..", "..", "server", "src", "modules", "identity", "auth-security.service.ts"), "utf8");
      return rules.map((rule) => {
        const m = new RegExp(String.raw`${rule}: \{[^}]*windowMs: (\d+) \* 60_000`).exec(source);
        expect(m, `${rule}'s window in auth-security.service.ts`).not.toBeNull();
        return Number(m![1]);
      });
    };
    const HOUR = "Too many attempts. Wait up to an hour and try again.";

    it.each([
      ["signup: rate limited at Create account", ["SIGNUP_IP", "SIGNUP_EMAIL"]],
      ["signup: resend rate limited", ["RESEND_IP", "RESEND_EMAIL"]],
      ["login: email not verified, resend rate limited", ["RESEND_IP", "RESEND_EMAIL"]],
      ["reset-password: the server says rate limited", ["RESET_IP"]],
    ])("R3-1: %s says the throttle's real window (its rules: %j are 60 minutes)", async (name, rules) => {
      expect(new Set(windowsMinutes(rules))).toEqual(new Set([60]));
      await SCREENS.find(([n]) => n === name)![1]();
      const said = readings()[1];
      expect(said).toContain(HOUR);
      expect(said, "never the server's 'a few minutes'").not.toMatch(/a few minutes/);
    });

    it("R3-2: every user-facing line the auth pages' source writes is approved copy, reached by a screen or not", () => {
      const written = sourceCopy();
      expect(written.length, "the census reads the source").toBeGreaterThan(100);
      const isApproved = (c: { text: string; pattern?: RegExp }) =>
        APPROVED_COPY.includes(c.text) || APPROVED_TEMPLATES.some(([, p]) => p.test(c.text)) || FIXTURE_DATA.has(c.text) ||
        (c.pattern !== undefined && APPROVED_COPY.some((e) => c.pattern!.test(e)));
      expect(written.filter((c) => !isApproved(c)).map((c) => `${c.file}:${c.line} ${JSON.stringify(c.text)}`)).toEqual([]);
    });

    it("R4-1: every module an auth page imports is read for copy (whole or by function) or named as carrying none", () => {
      const imports = authImports();
      expect(imports.some((i) => i.module === "lib/username-availability.ts"), "the census sees the imports").toBe(true);
      const classified = (m: string) => m.startsWith("app/auth/") || COPY_MODULES.includes(m) || SCOPED_MODULES.includes(m) || m in NO_COPY_MODULES;
      expect([...new Set(imports.map((i) => i.module))].filter((m) => !classified(m)).sort(), "an import nobody has classified").toEqual([]);
      const written = sourceCopy();
      for (const m of [...COPY_MODULES, "lib/api.ts", "lib/client.ts"]) expect(written.some((c) => c.file === m), `the census reads ${m}`).toBe(true);
      for (const line of ["Username is required.", "Username must be at least 42 characters.", "Username must be no more than 42 characters.", "Username can only contain letters, numbers, dots, underscores, and hyphens."]) {
        expect(written.map((c) => c.text), `the census reads "${line}"`).toContain(line);
      }
    });

    it("R4-2: an emptied username field shows no format line (the check resets), so 'Username is required.' has no screen", async () => {
      await usernameTyped("a");
      await screen.findByText(/at least 2 characters/, undefined, WAIT);
      await type("johndoe", "");
      await settle(600);
      expect(screen.queryByText("Username is required.")).toBeNull();
      expect(screen.queryByText(/at least 2 characters/)).toBeNull();
    });

    it("R3-3: signup asks for the server's password rule (12 or more characters, a letter, a number), no more", async () => {
      await SCREENS.find(([n]) => n === "signup: credentials, rules shown")![1]();
      const said = readings()[1];
      for (const rule of ["12 or more characters", "A letter", "A number"]) expect(said).toContain(rule);
      expect(said).not.toMatch(/Uppercase|Lowercase/);
      // A password the server and reset take (no capital) is taken here too.
      await type("Create a strong password", "analyticalengine1843");
      await settle();
      expect(screen.getByRole("button", { name: /create account/i })).not.toBeDisabled();
    });
  });

  describe("P319 / R1: the readings, the classes, the named lines and the allow-list", () => {
    it("the login banners' own words make no claim (each is also read on its screen above)", () => {
      const source = fs.readFileSync(join(AUTH, "login", "login-form.tsx"), "utf8");
      const banners = ["Email verified! Sign in to continue.", "Password updated. Sign in with your new password."];
      for (const b of banners) expect(source, `the banner "${b}" is no longer the form's`).toContain(b);
      expect(claimIn(banners.map(norm)) ?? null).toBeNull();
    });
    it("the approved list (auth-approved-copy.ts) has no entry that is no longer shown, and each template is used", async () => {
      const seen = await collectAllCopy();
      // P319 R3: an entry is current when a screen shows it, or the source still writes it (a line no screen can reach:
      // a fallback for a throw that is not an Error, say). One neither shown nor written is stale.
      const written = new Set(sourceCopy().map((c) => c.text));
      expect(APPROVED_COPY.filter((e) => !seen.includes(e) && !written.has(e)), "approved copy no auth page shows or writes any more").toEqual([]);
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
    it("the allow-list takes out exactly its four templates, and nothing else a class would catch", () => {
      for (const ok of ["Too many attempts. Wait up to 15 minutes and try again.", "Too many attempts. Wait up to an hour and try again.", "Please wait 42s before requesting another email.", "Resend available in 42s"]) {
        expect(claimIn([norm(ok)]), `"${ok}" is caught without the allow-list (or the entry is not needed)`).toBeTruthy();
        expect(claimIn([norm(withoutAllowed(ok))]), `"${ok}" is still caught with the allow-list`).toBeUndefined();
      }
      for (const claim of ["Wait up to 15 minutes: setup is done in 5 minutes.", "Wait up to an hour: live within an hour.", "Please wait 42s while we set up your business in 2 minutes.", "Resend available in 42s. Live in 5 minutes.", "Done in a few minutes", "Ready in 42s"]) {
        expect(claimIn([norm(withoutAllowed(claim))]), `"${claim}" slipped through the allow-list`).toBeTruthy();
      }
    });
    it("control: the readings are the page's (several of the signup page's own lines, and its attributes)", async () => {
      await SCREENS[0][1]();
      const [, spoken, ...attrs] = readings();
      for (const line of [/Create your account/, /Start building/, /Reports/, /Full CRM/]) expect(spoken).toMatch(line);
      expect(attrs.length, "no attribute was read").toBeGreaterThan(2);
      expect(attrs.some((a) => /you@example\.com|Create a strong password/.test(a)), "the fields' placeholders were not read").toBe(true);
    });
  });
}

/** The classes are the shared helper's (P238 R5's); this spec adds only NAMED and ALLOWED. */
export const CLASS_NAMES = CLAIM_CLASSES.map(([name]) => name);
