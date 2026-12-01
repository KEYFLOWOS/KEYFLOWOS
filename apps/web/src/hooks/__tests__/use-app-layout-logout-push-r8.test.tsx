/**
 * P241 R8 (sweep S1 correctness review of R7: two MINOR and a NIT, each a mutant that no test killed): pins only.
 *
 *   SO8-01  pin  (MINOR 1, mutant M1) the logout's refresh is bounded: a refresh that answers late does not hold sign-out
 *                past SIGN_OUT_LOGOUT_TIMEOUT_MS (5 s), and no second logout is sent
 *   SO8-02  pin  (MINOR 2, mutant M7) the push release refreshes nothing once member B is stored: an unsubscribe 401
 *                answered after B signed in asks no refresh (it would spend and rotate B's refresh token), sends nothing
 *                with B's token, and B's pair stays
 *   SO8-03  pin  (NIT, mutant M8) on the keep-admin path, toasts raised during the wait are still dismissed once the
 *                logout has answered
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
import { toast } from "sonner";

const refreshes = (sent: Sent[]) => sent.filter((s) => s.path.endsWith("/identity/refresh"));
const A2 = jwt("user_A", 2);
const B1 = jwt("user_B", 1);
const expired = { afterMs: 0, status: 401, body: { message: "Token expired" } };

describe("P241 R8: R7's bound and its member check are pinned (sweep S1 review of R7)", () => {
  it("SO8-01 pin: a late refresh does not hold sign-out past its 5 s bound, and no second logout is sent", async () => {
    device();
    const sent = server({
      unsubscribe: [{ afterMs: 0, status: 200, body: { count: 0 } }],
      logout: [expired, { afterMs: 0, status: 200, body: {} }],
      refresh: [{ afterMs: 8_000, status: 200, body: { accessToken: A2, refreshToken: "refresh-A2" } }],
    });
    const { result } = renderHook(() => useAppLayout());
    let done: Promise<void> | undefined;
    act(() => { done = result.current.handleLogout() as unknown as Promise<void>; });
    await act(async () => { await vi.advanceTimersByTimeAsync(4_900); });
    expect(window.localStorage.getItem("kf_token"), "sign-out still waits inside its bound").toBe(A1);
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(window.localStorage.getItem("kf_token"), "the device is cleared by the bound, the refresh still out").toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    await act(async () => { await done; });
    expect(logouts(sent), "no second logout after the bound").toEqual([`Bearer ${A1}`]);
    expect(window.localStorage.getItem("kf_token"), "the late refresh writes nothing over the cleared device").toBeNull();
  });

  it("SO8-02 pin: an unsubscribe 401 answered after member B signed in refreshes nothing and leaves B's pair", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 1_000, status: 401, body: { message: "Token expired" } }], refresh: [{ afterMs: 0, status: 200, body: { accessToken: jwt("user_B", 2), refreshToken: "refresh-B2" } }] });
    setTimeout(() => { window.localStorage.setItem("kf_token", B1); window.localStorage.setItem("kf_refresh_token", "refresh-B1"); }, 500);
    await signOutAndRun(10_000);

    expect(refreshes(sent), "a refresh sent once B is stored (B's refresh token)").toEqual([]);
    expect(signOutRequests(sent).filter((s) => s.auth === `Bearer ${B1}`), "a sign-out request with B's token").toEqual([]);
    expect(window.localStorage.getItem("kf_token")).toBe(B1);
    expect(window.localStorage.getItem("kf_refresh_token")).toBe("refresh-B1");
  });

  it("SO8-03 pin: with an admin who signed in during the wait, toasts are still dismissed once the logout answered", async () => {
    device();
    const dismissedAt: number[] = [];
    const real = toast.dismiss;
    const spy = vi.spyOn(toast, "dismiss").mockImplementation((id?: string | number) => { dismissedAt.push(Date.now()); return real(id); });
    const start = Date.now();
    const sent = server({ unsubscribe: [{ afterMs: 1_000, status: 200, body: { count: 0 } }] });
    setTimeout(() => { window.localStorage.setItem("kf_admin_token", "admin-token-B"); window.localStorage.setItem("kf_auth_mode", "admin"); }, 500);
    await signOutAndRun(10_000);

    const logoutAt = sent.find((s) => s.path.endsWith("/identity/logout"))?.at;
    expect(logoutAt, "the logout was sent").toBeTypeOf("number");
    expect(window.localStorage.getItem("kf_admin_token"), "the admin who signed in meanwhile stays").toBe("admin-token-B");
    expect(dismissedAt.some((t) => t - start >= (logoutAt as number)), "a dismiss once the logout answered").toBe(true);
    spy.mockRestore();
  });
});
