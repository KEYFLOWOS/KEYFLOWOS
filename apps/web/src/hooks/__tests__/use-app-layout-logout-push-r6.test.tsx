/**
 * P241 R6 (sweep S1 security review, MINOR): the push release on sign-out goes with the member token.
 *
 * R5 made the logout go with the member token only (kf_token), never with an admin token (getAuthHeaders() prefers
 * kf_admin_token). The push release is part of the same sign-out and still read getAuthHeaders(): with an admin session
 * stored on the device, the unsubscribe ran as the admin, removed none of member A's rows (count 0), and so A's browser
 * subscription was left; if /identity/logout then failed, A's alerts kept reaching the shared device. And an admin row
 * for the same endpoint would have been removed by a member's sign-out.
 *
 *   SO6-01  RED-BEFORE  an admin token there from the start: A's unsubscribe carries A's member token, and when the
 *                       server removes A's row the browser's subscription goes
 *   SO6-02  RED-BEFORE  the same, and the server's answer is only for A: no request of A's sign-out carries the admin token
 *   SO6-03  control     no member token (an admin session only): the release is sent with the admin bearer, as before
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

describe("P241 R6: the push release on sign-out is the member's (sweep S1 review)", () => {
  it("SO6-01 RED-BEFORE: with an admin token stored from the start, the unsubscribe carries A's member token and the subscription goes", async () => {
    const sub = device();
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    // At ee8e31e80: the unsubscribe went with the admin token.
    expect(unsubscribes(sent), "A's unsubscribe").toEqual([`Bearer ${A1}`]);
    expect(sub.unsubscribe, "the browser's subscription is released").toHaveBeenCalledTimes(1);
    expect(logouts(sent)).toEqual([`Bearer ${A1}`]);
  });

  it("SO6-02 RED-BEFORE: no request of A's sign-out carries the admin token", async () => {
    device();
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    expect(signOutRequests(sent).filter((s) => s.auth === "Bearer admin-token-X"), "a sign-out request with the admin token").toEqual([]);
  });

  it("SO6-03 control: with no member token (an admin session only), the release is sent with the admin bearer, as before", async () => {
    device();
    window.localStorage.removeItem("kf_token");
    window.localStorage.removeItem("kf_refresh_token");
    window.localStorage.setItem("kf_admin_token", "admin-token-X");
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }] });
    await signOutAndRun(10_000);

    expect(unsubscribes(sent)).toEqual(["Bearer admin-token-X"]);
  });
});
