/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R5 (board P241; review of efcd044f: 2 MINOR plus two survivors). The harness is R4's
 * (use-app-layout-logout-push-r4.test.tsx): JWT access tokens, so a session's member can be read (its sub).
 *
 * getAuthHeaders() prefers the admin token (kf_admin_token), which /admin/login writes on its own. R4 sent A's logout
 * with getAuthHeaders(), and the device clear wipes every admin session: an admin who signed in during the wait had
 * their own session revoked on every device (not A's) and wiped here. The push release still compared the raw
 * Authorization, so A's own token refresh during the release read as another session. Ruling: a member's sign-out uses
 * the member token only (kf_token), an admin session that was not there when sign-out began is someone else's and
 * stays, and the push release compares the member (its sub) too.
 *
 *   SO5-01  RED-BEFORE  (MINOR 1) an admin (B) signs in at /admin/login during the wait: A's logout carries A's member
 *                       bearer, never B's admin token; B's admin session stays; A's session is cleared
 *   SO5-02  RED-BEFORE  (ruling) an admin token already there when sign-out began is still not the member's bearer:
 *                       A's logout carries A's member token; that admin session is cleared, as before
 *   SO5-03  RED-BEFORE  (MINOR 2) A's own token is refreshed while the device's subscription is read: the unsubscribe
 *                       is still sent (with the bearer the release began with), and the browser's subscription goes
 *   SO5-04  RED-BEFORE  (MINOR 2) refreshed while the unsubscribe is on its way: the browser's subscription still goes
 *   SO5-05  pin         (survivor M2) A's session is gone from storage during the wait (A's other tab): the device is
 *                       still cleared (its business, its user cache)
 *   SO5-06  pin         (survivor M8) the same: the logout is still sent, with the bearer sign-out began with
 *   SO5-07  control     B (another member) signs in while the subscription is read: no unsubscribe is sent
^ *   SO5-08  pin         an admin token there from the start and B signing in during the wait: the bearer sign-out
 *                       began with (used once the session is B's) is A's member token, not the admin token
 *   SO5-09  pin         a release that began with no member token (an admin session only): a member who signs in
 *                       meanwhile is another session, so no unsubscribe is sent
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
const signOutRequests = <T extends { path: string }>(sent: T[]) => sent.filter((s) => /\/identity\/logout$|\/identity\/refresh$|\/push\/unsubscribe$/.test(s.path));

const ADMIN_B = "admin-token-B";
/** Admin B signs in at /admin/login on this device `atMs` after sign-out started (it writes only the admin keys). */
function adminBSignsInAt(atMs: number) {
  setTimeout(() => {
    window.localStorage.setItem("kf_admin_token", ADMIN_B);
    window.localStorage.setItem("kf_admin_user_cache", JSON.stringify({ id: "admin_B" }));
    window.localStorage.setItem("kf_auth_mode", "admin");
  }, atMs);
}
/** The registration read answers after `ms` (the device's subscription is read slowly). */
function slowDevice(ms: number) {
  const sub = device();
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: () => new Promise((r) => setTimeout(() => r({ pushManager: { getSubscription: async () => sub } }), ms)) },
  });
  return sub;
}
const logouts = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth);
const unsubscribes = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/push/unsubscribe")).map((s) => s.auth);

describe("P241 R5: a member's sign-out is the member's only (review of efcd044f)", () => {
  it("SO5-01 RED-BEFORE: an admin who signs in during the wait is not logged out, nor wiped; A is", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    adminBSignsInAt(1_000);
    await signOutAndRun(10_000);

    // At efcd044f: the logout went with B's admin token (B revoked on every device, not A), then B was wiped.
    expect(logouts(sent), "A's logout").toEqual([`Bearer ${A1}`]);
    expect(signOutRequests(sent).filter((s) => s.auth === `Bearer ${ADMIN_B}`), "a sign-out request with B's admin token").toEqual([]);
    expect(window.localStorage.getItem("kf_admin_token"), "B's admin session stays").toBe(ADMIN_B);
    expect(window.localStorage.getItem("kf_admin_user_cache")).toBe(JSON.stringify({ id: "admin_B" }));
    expect(window.localStorage.getItem("kf_auth_mode")).toBe("admin");
    expect(window.localStorage.getItem("kf_token"), "A's session is cleared").toBeNull();
    expect(window.localStorage.getItem("kf_business_id")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO5-02 RED-BEFORE: an admin token there from the start is not the member's bearer, and is cleared as before", async () => {
    device();
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }] });
    await signOutAndRun(10_000);

    // At efcd044f: the logout went with the admin token.
    expect(logouts(sent)).toEqual([`Bearer ${A1}`]);
    expect(window.localStorage.getItem("kf_admin_token"), "cleared, as before (RR-ADMIN-LOGOUT)").toBeNull();
    expect(window.localStorage.getItem("kf_token")).toBeNull();
  });

  it("SO5-03 RED-BEFORE: A's own refresh while the subscription is read: the unsubscribe is still sent, and the subscription goes", async () => {
    const sub = slowDevice(500);
    setTimeout(() => { window.localStorage.setItem("kf_token", A2); window.localStorage.setItem("kf_refresh_token", "refresh-A2"); }, 200);
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    // At efcd044f: A2 read as another session: no unsubscribe, so the device kept A's alerts for the next member.
    expect(unsubscribes(sent), "one unsubscribe, with the bearer the release began with").toEqual([`Bearer ${A1}`]);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("SO5-04 RED-BEFORE: A's own refresh while the unsubscribe is on its way: the subscription still goes", async () => {
    const sub = device();
    setTimeout(() => { window.localStorage.setItem("kf_token", A2); }, 500);
    const sent = server({ unsubscribe: [{ afterMs: 1_000, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    expect(unsubscribes(sent)).toEqual([`Bearer ${A1}`]);
    // At efcd044f: the answer was dropped (A2 is not the Authorization the release began with).
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("SO5-05 pin: A's session gone from storage during the wait: the device is still cleared", async () => {
    device();
    window.localStorage.setItem("kf_user_cache", JSON.stringify({ id: "user_A" }));
    server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    setTimeout(() => { window.localStorage.removeItem("kf_token"); window.localStorage.removeItem("kf_refresh_token"); }, 1_000);
    await signOutAndRun(10_000);

    expect(window.localStorage.getItem("kf_business_id"), "the device is cleared").toBeNull();
    expect(window.localStorage.getItem("kf_user_cache")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO5-06 pin: A's session gone from storage during the wait: the logout is still sent, with the bearer sign-out began with", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    setTimeout(() => { window.localStorage.removeItem("kf_token"); }, 1_000);
    await signOutAndRun(10_000);

    expect(logouts(sent)).toEqual([`Bearer ${A1}`]);
  });

  it("SO5-07 control: B signs in while the subscription is read: no unsubscribe is sent, and B's subscription stays", async () => {
    const sub = slowDevice(500);
    memberBSignsInAt(200);
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    expect(unsubscribes(sent)).toEqual([]);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it("SO5-08 pin (fails at efcd044f too): an admin token there from the start, and B signs in during the wait: A's logout still carries A's member token", async () => {
    device();
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    const sent = server({ unsubscribe: [{ afterMs: 2_000, status: 200, body: { count: 0 } }] });
    memberBSignsInAt(1_000);
    await signOutAndRun(10_000);

    // The bearer sign-out began with is the member's (kf_token), not getAuthHeaders(), which prefers the admin token.
    expect(logouts(sent)).toEqual([`Bearer ${A1}`]);
    expect(window.localStorage.getItem("kf_token"), "B stays").toBe(B1);
  });

  it("SO5-09 pin (fails at efcd044f too): a release that began with no member token: a member who signs in meanwhile is another session", async () => {
    const sub = slowDevice(500);
    window.localStorage.removeItem("kf_token");
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    memberBSignsInAt(200);
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    expect(unsubscribes(sent)).toEqual([]);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });
});
