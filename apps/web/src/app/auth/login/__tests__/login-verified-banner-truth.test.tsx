/**
 * Sweep S5 (security review F1, D-303): the login page's "Email verified!" banner is true whenever it shows.
 *
 * The verification email's link returns to /auth/login?verified=1 (identity-signup.service.ts buildVerifiedRedirect).
 * When that link has expired or is not valid, Supabase still sends the visitor to the same address, with the failure in
 * the URL fragment (#error=access_denied&error_code=otp_expired&...). The form read only ?verified=1, so it said
 * "Email verified!" for an address that is not verified (and the next sign-in then said "Please verify your email").
 *
 *   LVB-01  RED-BEFORE  ?verified=1 with an error in the fragment: no "Email verified!"; it says the link did not work,
 *                       and that signing in offers a new one (true: an unverified sign-in shows the resend control)
 *   LVB-01b pin         (S5 R3, correctness R2-F1) the same with only `error` in the fragment, and with only `error_code`:
 *                       either key alone is a failed link (each kills a mutant that reads only the other)
 *   LVB-02  pin         ?verified=1 with no error: "Email verified! Sign in to continue."
 *   LVB-03  pin         ?reset=1: "Password updated. Sign in with your new password."
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

import LoginForm from "../login-form";

const EXPIRED = "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";

function at(url: string) {
  window.history.replaceState(null, "", url);
}

afterEach(() => {
  cleanup();
  at("/");
});

describe("the login page's verification banner is true when shown (sweep S5, F1)", () => {
  it("LVB-01 RED-BEFORE: an expired verification link does not say 'Email verified!'", () => {
    at(`/auth/login?verified=1${EXPIRED}`);
    render(<LoginForm />);
    expect(screen.queryByText(/Email verified/), "a verified claim for a link that failed").toBeNull();
    expect(screen.getByText("That verification link didn't work. It may have expired: sign in to get a new one.")).toBeInTheDocument();
  });

  it.each([
    ["only error", "#error=access_denied&error_description=Email+link+is+invalid+or+has+expired"],
    ["only error_code", "#error_code=otp_expired"],
  ])("LVB-01b pin: a fragment with %s is a failed link too", (_which, fragment) => {
    at(`/auth/login?verified=1${fragment}`);
    render(<LoginForm />);
    expect(screen.queryByText(/Email verified/), "a verified claim for a link that failed").toBeNull();
    expect(screen.getByText("That verification link didn't work. It may have expired: sign in to get a new one.")).toBeInTheDocument();
  });

  it("LVB-02 pin: a verification link with no error says 'Email verified! Sign in to continue.'", () => {
    at("/auth/login?verified=1");
    render(<LoginForm />);
    expect(screen.getByText("Email verified! Sign in to continue.")).toBeInTheDocument();
  });

  it("LVB-03 pin: a completed reset says 'Password updated. Sign in with your new password.'", () => {
    at("/auth/login?reset=1");
    render(<LoginForm />);
    expect(screen.getByText("Password updated. Sign in with your new password.")).toBeInTheDocument();
  });
});
