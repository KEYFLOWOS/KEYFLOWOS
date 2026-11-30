/**
 * P371 R1: a real sign-up, driven through the form, for the specs that need one to have happened (the pricing choice
 * is kept only once an account is created). The Next router's searchParams come from the caller's mock (`setQuery`);
 * fetch is stubbed for the two routes the form calls: the username check (available) and the signup itself, which
 * answers as the server does when the email must be verified ("verification_sent"), or refuses (`refuse`).
 */
import { vi, expect } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AuthSignup from "../page";

const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const type = (placeholder: string, value: string) => act(async () => { fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } }); });

export async function signUpThrough(query: string, email: string, setQuery: (q: URLSearchParams) => void, opts: { refuse?: boolean } = {}) {
  setQuery(new URLSearchParams(query));
  window.history.replaceState(null, "", `/auth/signup${query ? `?${query}` : ""}`);
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
    if (pathname.endsWith("/identity/check-username")) return json(200, { available: true });
    if (pathname.endsWith("/identity/signup") && init?.method === "POST") {
      return opts.refuse ? json(409, { message: "An account with this email already exists." }) : json(201, { status: "verification_sent", userId: "u-p371", email, verificationRequired: true });
    }
    return json(404, { message: "not stubbed" });
  }));
  const view = render(<AuthSignup />);
  await settle();
  await type("John", "Ada");
  await type("Doe", "Lovelace");
  await type("johndoe", "ada_lovelace");
  await waitFor(() => expect(screen.getByRole("button", { name: /^continue$/i })).not.toBeDisabled(), { timeout: 10_000 });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^continue$/i })); });
  await type("you@example.com", email);
  await type("Create a strong password", "AnalyticalEngine1843");
  return {
    view,
    /** Presses Create account, and waits for the answer (the check-your-inbox screen, or the refusal). */
    submit: async () => {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /create account/i })); });
      if (opts.refuse) await screen.findByText(/already exists/i, undefined, { timeout: 10_000 });
      else await screen.findByText("Check your inbox", undefined, { timeout: 10_000 });
    },
  };
}
