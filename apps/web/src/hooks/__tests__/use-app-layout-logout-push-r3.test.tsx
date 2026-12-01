/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R3 (board P241; review A of 7f82ff8a, MAJOR, security: a regression from P241). The
 * harness is use-app-layout-logout-push-r2.test.tsx's: the real use-app-layout, lib/api.ts and lib/workspace.ts against a
 * stubbed server (an abort rejects, as in a browser), on fake timers.
 *
 * Since R1, sign-out waits up to 3 s on the push release before it posts /identity/logout and clears the session. Both
 * read the session at that moment: apiPost stamped the token stored then, and clearStoredBusinessId wiped whatever was
 * stored. A member who signed in during the wait (another tab) had their session revoked on the server and wiped here.
 *
 *   SO-01  RED-BEFORE  (MAJOR) B signs in during the wait: no request carries B's credentials (no logout with B's token),
 *                      and B's tokens and business stay
 *   SO-02  RED-BEFORE  (MAJOR) the same session throughout: logout carries A's Authorization, read when sign-out began; a
 *                      401 on it raises no kf:unauthorized and the session still clears (R7: an opaque session is not
 *                      refreshed; a member a JWT names is refreshed once and the logout sent again, SO7-01)
 *   SO-03  RED-BEFORE  (NIT 4) a second sign-out during the wait does nothing: one release, one logout
 *   SO-04  RED-BEFORE  (NIT 5) while sign-out waits, useAppLayout says so (signingOut), and stops saying so if the page
 *                      stays
 *   SO-05  pin         (NIT 1) signed out already (no token): no push request is sent, and sign-out does not wait
 *   SO-06  RED-BEFORE  a logout that never answers does not hold sign-out: it clears and goes to the login page within
 *                      its own bound (5 s; through apiPost it waited on a 30 s timeout, retried)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, cleanup, act } from "@testing-library/react";

const { nav } = vi.hoisted(() => ({ nav: { pathname: "/app/crm/contacts", router: { push: vi.fn(), replace: vi.fn() } } }));

vi.mock("@/lib/client", () => ({ bootstrapIdentity: async () => ({ data: null, error: "unused" }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({}) }));
vi.mock("@/lib/theme-context", () => ({ useThemeColors: () => ({ setAccent1: () => {}, setAccent2: () => {} }) }));
vi.mock("@/hooks/use-plan", () => ({ usePlanLimitHandler: () => ({ planLimitHit: null, clearPlanLimit: () => {} }) }));

import { useAppLayout } from "@/hooks/use-app-layout";

const BIZ = "biz-logout-push-r2";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-pb";

type Sent = { at: number; path: string; auth: string | null; body: string | null; signal: AbortSignal | null };
type Answer = { afterMs: number; status: number; body: unknown };

/** The server: each path answers after a delay (an abort rejects it, as a browser's fetch does). */
function server(answers: { unsubscribe: Answer[]; refresh?: Answer[]; logout?: Answer[] }) {
  const sent: Sent[] = [];
  const queue = { unsubscribe: [...answers.unsubscribe], refresh: [...(answers.refresh ?? [])], logout: [...(answers.logout ?? [])] };
  const start = Date.now();
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const auth = new Headers(init?.headers).get("Authorization");
    const signal = init?.signal ?? null;
    sent.push({ at: Date.now() - start, path: url.pathname, auth, body: typeof init?.body === "string" ? init.body : null, signal });
    const kind = url.pathname.endsWith("/push/unsubscribe") ? "unsubscribe" : url.pathname.endsWith("/identity/refresh") ? "refresh" : url.pathname.endsWith("/identity/logout") ? "logout" : null;
    const answer = kind ? queue[kind].shift() : undefined;
    const { afterMs, status, body } = answer ?? { afterMs: 0, status: 200, body: kind ? { count: 0 } : {} };
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })), afterMs);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("The operation was aborted.", "AbortError"));
      });
    });
  }));
  return sent;
}

/** The device's push subscription, as the browser's service worker registration answers it. */
function device(opts: { registration?: "rejects"; unsubscribe?: "rejects" } = {}) {
  const sub = {
    endpoint: ENDPOINT,
    unsubscribe: vi.fn(async () => {
      if (opts.unsubscribe === "rejects") throw new Error("the push service refused");
      return true;
    }),
    toJSON: () => ({ endpoint: ENDPOINT }),
  };
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => {
        if (opts.registration === "rejects") throw new Error("no service worker");
        return { pushManager: { getSubscription: async () => sub } };
      },
    },
  });
  Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
  Object.defineProperty(window, "Notification", { configurable: true, value: function Notification() {} });
  return sub;
}

/** Member B signs in on this device (as from the login page, or another tab) `atMs` after sign-out started. */
function memberBSignsInAt(atMs: number) {
  setTimeout(() => {
    window.localStorage.setItem("kf_token", "token-B1");
    window.localStorage.setItem("kf_refresh_token", "refresh-B1");
    window.localStorage.setItem("kf_business_id", "biz-of-B");
  }, atMs);
}

/** Member A signs out, and the clock runs on to `untilMs`. */
async function signOutAndRun(untilMs: number) {
  const { result } = renderHook(() => useAppLayout());
  let done: Promise<void> | undefined;
  act(() => {
    done = result.current.handleLogout() as unknown as Promise<void>;
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(untilMs);
  });
  await act(async () => {
    await done;
  });
}

const unauthorized: string[] = [];
const onUnauthorized = (e: Event) => unauthorized.push(String((e as CustomEvent<{ path?: string }>).detail?.path));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "token-A1");
  window.localStorage.setItem("kf_refresh_token", "refresh-A1");
  window.localStorage.setItem("kf_business_id", BIZ);
  unauthorized.length = 0;
  window.addEventListener("kf:unauthorized", onUnauthorized);
});

afterEach(() => {
  window.removeEventListener("kf:unauthorized", onUnauthorized);
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete (window.navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  delete (window as unknown as { PushManager?: unknown }).PushManager;
  delete (window as unknown as { Notification?: unknown }).Notification;
});


const B_CREDENTIALS = /token-B|refresh-B/;

describe("P241 R3: sign-out acts only on the session that signed out (review A MAJOR)", () => {
  it("SO-01 RED-BEFORE: B signs in during the wait: no request carries B's credentials, and B's session stays", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_500, status: 200, body: { count: 0 } }] });
    memberBSignsInAt(1_000);
    await signOutAndRun(10_000);

    // At 7f82ff8a: POST /identity/logout at 2500 ms with Bearer token-B1 (the server revokes B), then B's tokens wiped.
    // Sign-out's own requests (B's session goes on making its own reads, which are B's).
    const signOuts = sent.filter((s) => /\/identity\/logout$|\/identity\/refresh$|\/push\/unsubscribe$/.test(s.path));
    expect(signOuts.filter((s) => B_CREDENTIALS.test(`${s.auth} ${s.body}`)).map((s) => `${s.path} ${s.auth}`), "sign-out requests with B's credentials").toEqual([]);
    // R4 (ruling, F3): the logout is still sent, for A only (with the bearer sign-out began with): it revokes A's
    // sessions, never B's. R3 sent none here.
    expect(signOuts.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth), "A's logout, with A's bearer").toEqual(["Bearer token-A1"]);
    expect(window.localStorage.getItem("kf_token")).toBe("token-B1");
    expect(window.localStorage.getItem("kf_refresh_token")).toBe("refresh-B1");
    expect(window.localStorage.getItem("kf_business_id")).toBe("biz-of-B");
  });

  it("SO-02 RED-BEFORE: logout carries A's Authorization from the start; a 401 on it is a plain failure; the session clears", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [{ afterMs: 0, status: 401, body: { message: "Unauthorized" } }] });
    await signOutAndRun(10_000);

    const logouts = sent.filter((s) => s.path.endsWith("/identity/logout"));
    expect(logouts.map((s) => s.auth)).toEqual(["Bearer token-A1"]);
    // At 7f82ff8a: apiPost's 401 -> POST /identity/refresh with refresh-A1 -> kf:unauthorized.
    // R7: token-A1 names no member, so its session is not refreshed (only a member a JWT names is, SO7-01).
    expect(sent.filter((s) => s.path.endsWith("/identity/refresh")), "a refresh of an opaque session").toEqual([]);
    expect(unauthorized, "kf:unauthorized fired").toEqual([]);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO-03 RED-BEFORE: a second sign-out during the wait does nothing: one release, one logout", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    const { result } = renderHook(() => useAppLayout());
    let first: Promise<void> | undefined;
    act(() => { first = result.current.handleLogout() as unknown as Promise<void>; });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    act(() => { void result.current.handleLogout(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    await act(async () => { await first; });

    expect(sent.filter((s) => s.path.endsWith("/push/unsubscribe")).length, "one release").toBe(1);
    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).length, "one logout").toBe(1);
  });

  it("SO-04 RED-BEFORE: while sign-out waits, useAppLayout says so (signingOut)", async () => {
    device();
    server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    const { result } = renderHook(() => useAppLayout());
    expect(result.current.signingOut, "not signing out before").toBe(false);
    let done: Promise<void> | undefined;
    act(() => { done = result.current.handleLogout() as unknown as Promise<void>; });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(result.current.signingOut, "signing out during the wait").toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    await act(async () => { await done; });
    // The router is a stub, so the page stays: the control is usable again.
    expect(result.current.signingOut, "done").toBe(false);
  });

  it("SO-05 pin: signed out already (no token): no push request, and sign-out does not wait", async () => {
    device();
    window.localStorage.removeItem("kf_token");
    window.localStorage.removeItem("kf_refresh_token");
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(0);

    expect(sent.filter((s) => s.path.endsWith("/push/unsubscribe")), "an unsubscribe without a session").toEqual([]);
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO-06 RED-BEFORE: a logout that never answers does not hold sign-out for more than its bound", async () => {
    device();
    server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [{ afterMs: 600_000, status: 200, body: {} }] });
    const { result } = renderHook(() => useAppLayout());
    act(() => { void result.current.handleLogout(); });
    // At 7f82ff8a: apiPost's 30 s timeout, retried, holds sign-out well past this.
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });
});
