/**
 * P241 R7 (sweep S1 correctness review, MAJOR): signing out with an expired access token still revokes the session
 * and releases the device's push.
 *
 * R2 to R4 sent the push release and the logout once each (apiPostOnce: no refresh, no retry), to keep a late 401 from
 * refreshing or retrying outside sign-out's guards. But on main a logout answered 401 went through fetchWithRefresh:
 * it refreshed and retried, so the server revoked the sessions and removed the member's push rows (P361). Once, a
 * member whose access token had simply expired (a tab hidden for an hour, a resumed phone app) signed out locally only:
 * the server kept their sessions and push rows, and the browser kept its subscription, so a shared device went on
 * getting their alerts. Now each request answered 401, while the stored session is still this member's, refreshes once
 * (the refresh writes only for the same member, P240) and is sent again with the refreshed token, inside its bound.
 *
 *   SO7-01  RED-BEFORE  the logout answers 401 to A's expired token: one refresh, then the logout again with A's new token
 *   SO7-02  RED-BEFORE  the unsubscribe answers 401: one refresh, the unsubscribe again with A's new token, and when the
 *                       server removes A's row the browser's subscription goes
 *   SO7-03  control     the refresh is refused: no second logout; sign-out still clears the device and goes to login
 *   SO7-04  control     member B signed in during the wait: a 401 is not refreshed, and nothing is sent with B's token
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
const signOutRequests = <T extends { path: string }>(sent: T[]) => sent.filter((s) => /\/identity\/logout$|\/identity\/refresh$|\/push\/unsubscribe$/.test(s.path));

const logouts = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/identity/logout")).map((s) => s.auth);
const unsubscribes = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/push/unsubscribe")).map((s) => s.auth);
const refreshes = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/identity/refresh")).length;
const A2 = jwt("user_A", 2);
const B1 = jwt("user_B", 1);
const refreshedA = { afterMs: 0, status: 200, body: { accessToken: A2, refreshToken: "refresh-A2" } };
const expired = { afterMs: 0, status: 401, body: { message: "Token expired" } };

describe("P241 R7: an expired access token still signs out on the server (sweep S1 review)", () => {
  it("SO7-01 RED-BEFORE: a logout answered 401 refreshes once and is sent again with A's new token", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [expired, { afterMs: 0, status: 200, body: {} }], refresh: [refreshedA] });
    await signOutAndRun(10_000);

    expect(logouts(sent), "A's logout, then again once refreshed").toEqual([`Bearer ${A1}`, `Bearer ${A2}`]);
    expect(refreshes(sent)).toBe(1);
    expect(window.localStorage.getItem("kf_token"), "the device is cleared").toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO7-02 RED-BEFORE: an unsubscribe answered 401 refreshes once, is sent again, and the subscription goes", async () => {
    const sub = device();
    const sent = server({ unsubscribe: [expired, { afterMs: 0, status: 200, body: { count: 1 } }], refresh: [refreshedA] });
    await signOutAndRun(10_000);

    expect(unsubscribes(sent)).toEqual([`Bearer ${A1}`, `Bearer ${A2}`]);
    expect(sub.unsubscribe, "the browser's subscription is released").toHaveBeenCalledTimes(1);
    expect(logouts(sent), "the logout goes with the refreshed token").toEqual([`Bearer ${A2}`]);
  });

  it("SO7-03 control: a refused refresh sends no second logout; the device is still cleared", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }], logout: [expired], refresh: [{ afterMs: 0, status: 401, body: {} }] });
    await signOutAndRun(10_000);

    expect(logouts(sent)).toEqual([`Bearer ${A1}`]);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("SO7-04 control: with member B signed in during the wait, a 401 is not refreshed and nothing goes with B's token", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 1_000, status: 200, body: { count: 0 } }], logout: [expired], refresh: [refreshedA] });
    setTimeout(() => { window.localStorage.setItem("kf_token", B1); window.localStorage.setItem("kf_refresh_token", "refresh-B1"); }, 500);
    await signOutAndRun(10_000);

    expect(refreshes(sent), "a refresh for B").toBe(0);
    expect(signOutRequests(sent).filter((s) => s.auth === `Bearer ${B1}`), "a sign-out request with B's token").toEqual([]);
    expect(window.localStorage.getItem("kf_token"), "B's session stays").toBe(B1);
  });
});
