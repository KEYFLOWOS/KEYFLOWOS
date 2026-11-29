/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R4 (board P241; review of 7b5fff8d: 1 MAJOR, 2 MINOR). The harness is R3's
 * (use-app-layout-logout-push-r3.test.tsx), with JWT access tokens so a session's member can be read (its sub).
 *
 * R3 compared the stored Authorization string once, before the logout: a refresh of A's own token during the wait
 * read as another session (A stayed signed in), and a member who signed in during the logout request was wiped.
 * Ruling: compare the member (the access token's sub), check again after the logout answers, and always send the
 * logout with the signing-out member's bearer (it revokes only that member).
 *
 *   SO4-01  RED-BEFORE  (F1, MAJOR) A's own token is refreshed during the wait (same member, new token): A is logged
 *                       out (with the current bearer) and the session is cleared
 *   SO4-02  RED-BEFORE  (F2) B signs in while the logout request is on its way: B's session is not cleared
 *   SO4-03  RED-BEFORE  (F3) B signs in during the wait: the logout is still sent, with A's bearer; no sign-out request
 *                       carries B's credentials; B's session stays; and sign-out goes to the login page
 *   SO4-04  pin         no session at all: no logout POST, the device is still cleared (its contacts cache among the
 *                       rest), and sign-out goes to the login page
 *   SO4-05  pin         the logout's bound is 5 s: a logout that answers at 6 s has been given up by then (cleared
 *                       after 5 s, not before)
 *   SO4-06  pin         a sign-out that finished (the page stayed) can sign out again: one at a time, not once ever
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
    window.localStorage.setItem("kf_token", B1);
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
  window.localStorage.setItem("kf_token", A1);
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



const jwt = (sub: string, n: number) => `h.${Buffer.from(JSON.stringify({ sub, n })).toString("base64url")}.sig`;
const A1 = jwt("user_A", 1);
const A2 = jwt("user_A", 2);
const B1 = jwt("user_B", 1);
const signOutRequests = (sent: Array<{ path: string }>) => sent.filter((s) => /\/identity\/logout$|\/identity\/refresh$|\/push\/unsubscribe$/.test(s.path));

describe("P241 R4: sign-out goes by the member, before and after the logout (review of 7b5fff8d)", () => {
  it("SO4-01 RED-BEFORE: A's own token refreshed during the wait: A is logged out and the session cleared", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    setTimeout(() => { window.localStorage.setItem("kf_token", A2); window.localStorage.setItem("kf_refresh_token", "refresh-A2"); }, 1_000);
    await signOutAndRun(10_000);

    // At 7b5fff8d: A2 read as another session: no logout, nothing cleared, A still signed in.
    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth)).toEqual([`Bearer ${A2}`]);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(window.localStorage.getItem("kf_refresh_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO4-02 RED-BEFORE: B signs in while the logout request is on its way: B's session is not cleared", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [{ afterMs: 2_000, status: 200, body: {} }] });
    memberBSignsInAt(1_000);
    await signOutAndRun(10_000);

    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth), "A's logout").toEqual([`Bearer ${A1}`]);
    // At 7b5fff8d: cleared after the logout answered, B's session with it.
    expect(window.localStorage.getItem("kf_token")).toBe(B1);
    expect(window.localStorage.getItem("kf_refresh_token")).toBe("refresh-B1");
    expect(window.localStorage.getItem("kf_business_id")).toBe("biz-of-B");
  });

  it("SO4-03 RED-BEFORE: B signs in during the wait: A's logout is still sent with A's bearer, and B stays", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_500, status: 200, body: { count: 0 } }] });
    memberBSignsInAt(1_000);
    await signOutAndRun(10_000);

    // At 7b5fff8d: no logout at all, so A's other sessions (every device) were never revoked.
    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth)).toEqual([`Bearer ${A1}`]);
    expect(signOutRequests(sent).filter((s) => (s as { auth: string | null }).auth === `Bearer ${B1}`), "a sign-out request with B's bearer").toEqual([]);
    expect(window.localStorage.getItem("kf_token")).toBe(B1);
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO4-04 pin: no session at all: no logout POST, the device is still cleared, and sign-out goes to the login page", async () => {
    device();
    window.localStorage.removeItem("kf_token");
    window.localStorage.removeItem("kf_refresh_token");
    window.localStorage.setItem("kf_user_cache", JSON.stringify({ id: "u_gone" }));
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(1_000);

    expect(sent.filter((s) => s.path.endsWith("/identity/logout")), "a logout without a session").toEqual([]);
    expect(window.localStorage.getItem("kf_business_id"), "the device is cleared").toBeNull();
    expect(window.localStorage.getItem("kf_user_cache")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO4-05 pin: the logout's bound is 5 s", async () => {
    device();
    server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [{ afterMs: 6_000, status: 200, body: {} }] });
    const { result } = renderHook(() => useAppLayout());
    act(() => { void result.current.handleLogout(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4_900); });
    expect(window.localStorage.getItem("kf_token"), "still waiting on the logout at 4.9 s").toBe(A1);
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(window.localStorage.getItem("kf_token"), "given up and cleared by 5.2 s").toBeNull();
  });

  it("SO4-06 pin: a sign-out that finished can sign out again", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }, { afterMs: 0, status: 200, body: { count: 0 } }] });
    const { result } = renderHook(() => useAppLayout());
    const run = async () => {
      let done: Promise<void> | undefined;
      act(() => { done = result.current.handleLogout() as unknown as Promise<void>; });
      await act(async () => { await vi.advanceTimersByTimeAsync(6_000); });
      await act(async () => { await done; });
    };
    await run();
    window.localStorage.setItem("kf_token", A1);
    window.localStorage.setItem("kf_business_id", BIZ);
    await run();
    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).length, "two sign-outs, two logouts").toBe(2);
  });
});
