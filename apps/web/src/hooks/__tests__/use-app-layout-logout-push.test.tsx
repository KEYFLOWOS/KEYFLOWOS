/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT (board P241; owner ruling D-319, question 44): sign-out unsubscribes the device's push,
 * so a shared device stops getting the previous member's alerts.
 *
 * The header's and the mobile drawer's sign-out (useAppLayout().handleLogout) posted /identity/logout and wiped the
 * session, and left the device's push subscription as it was: the server kept the member's row for this device and
 * kept sending their alerts (new orders, bookings, payments) to whoever uses the device next.
 *
 *   LOP-01  a device this member subscribed: sign-out asks the server to remove the member's row for the device's
 *           endpoint (POST .../push/unsubscribe, the member's own route) before /identity/logout, while the session is
 *           still valid, then removes the browser's subscription
 *   LOP-02  a device another member subscribed (the server removes none of this member's rows, count 0): the browser's
 *           subscription is left alone, so the other member's push goes on; sign-out completes
 *   LOP-03  control: a device with no push subscription: no push request; sign-out completes
 *   LOP-04  the push request fails: the browser's subscription is left alone (whose it is is not known); sign-out
 *           completes
 *   LOP-05  the push request never answers: sign-out still completes (it does not wait on push), within a few seconds *   LOP-06  review R1 (MINOR, cross-member): the device's subscription is read only after sign-out stopped waiting (3 s),
 *           and the next member has signed in by then: the late release sends no unsubscribe (it would carry the next
 *           member's token and remove their row) and does not unsubscribe the browser
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, cleanup, act } from "@testing-library/react";

const { apiPost, nav } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  nav: { pathname: "/app/crm/contacts", router: { push: vi.fn(), replace: vi.fn() } },
}));

vi.mock("@/lib/client", () => ({ bootstrapIdentity: async () => ({ data: null, error: "unused" }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({}) }));
vi.mock("@/lib/theme-context", () => ({
  useThemeColors: () => ({ setAccent1: () => {}, setAccent2: () => {} }),
}));
vi.mock("@/hooks/use-plan", () => ({
  usePlanLimitHandler: () => ({ planLimitHit: null, clearPlanLimit: () => {} }),
}));
vi.mock("@/lib/api", () => ({
  apiGet: async () => ({ data: null, error: null }),
  apiPatch: async () => ({ data: null, error: null }),
  apiPost: (...args: unknown[]) => apiPost(...args),
}));

import { useAppLayout } from "@/hooks/use-app-layout";

const BIZ = "biz-logout-push";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device-lop";
const UNSUBSCRIBE = `/api/businesses/${BIZ}/push/unsubscribe`;

/** The device's push subscription (null for none), as the browser's service worker registration answers it. */
function deviceWith(subscribed: boolean, answerAfterMs = 0) {
  const sub = subscribed ? { endpoint: ENDPOINT, unsubscribe: vi.fn(async () => true), toJSON: () => ({ endpoint: ENDPOINT }) } : null;
  const getSubscription = () => (answerAfterMs > 0 ? new Promise((r) => setTimeout(() => r(sub), answerAfterMs)) : Promise.resolve(sub));
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => ({ pushManager: { getSubscription } }) },
  });
  Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
  Object.defineProperty(window, "Notification", { configurable: true, value: function Notification() {} });
  return sub;
}

/** The paths apiPost was asked, in order. */
const posted = () => apiPost.mock.calls.map(([opts]) => (opts as { path?: string })?.path);

async function signOut() {
  const { result } = renderHook(() => useAppLayout());
  let done: Promise<void> | undefined;
  act(() => {
    done = result.current.handleLogout() as unknown as Promise<void>;
  });
  await act(async () => {
    await done;
  });
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "access-token-1");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete (window.navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  delete (window as unknown as { PushManager?: unknown }).PushManager;
  delete (window as unknown as { Notification?: unknown }).Notification;
});

describe("FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT: sign-out unsubscribes the device's push (D-319 Q44)", () => {
  it("LOP-01: a device this member subscribed: the member's row is removed before /identity/logout, then the browser's subscription", async () => {
    const sub = deviceWith(true)!;
    apiPost.mockImplementation(async (opts: { path?: string }) => {
      if (opts.path === UNSUBSCRIBE) {
        // The session is still valid when the server is asked.
        expect(window.localStorage.getItem("kf_token")).toBe("access-token-1");
        return { data: { count: 1 }, error: null };
      }
      return { data: null, error: null };
    });
    await signOut();

    // At 7f283126: only /identity/logout is posted; the push row and the browser subscription stay.
    expect(posted()).toEqual([UNSUBSCRIBE, "/identity/logout"]);
    expect(apiPost).toHaveBeenCalledWith({ path: UNSUBSCRIBE, body: { endpoint: ENDPOINT } });
    expect(sub.unsubscribe, "the browser's subscription is removed").toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("LOP-02: a device another member subscribed (count 0): the browser's subscription is left alone; sign-out completes", async () => {
    const sub = deviceWith(true)!;
    apiPost.mockImplementation(async (opts: { path?: string }) =>
      opts.path === UNSUBSCRIBE ? { data: { count: 0 }, error: null } : { data: null, error: null });
    await signOut();

    // At 7f283126: the device's row is never asked about.
    expect(posted()).toEqual([UNSUBSCRIBE, "/identity/logout"]);
    expect(sub.unsubscribe, "another member's subscription stays").not.toHaveBeenCalled();
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("LOP-03: control: a device with no push subscription: no push request; sign-out completes", async () => {
    deviceWith(false);
    apiPost.mockResolvedValue({ data: null, error: null });
    await signOut();

    expect(posted()).toEqual(["/identity/logout"]);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("LOP-04: the push request fails: the browser's subscription is left alone; sign-out completes", async () => {
    const sub = deviceWith(true)!;
    apiPost.mockImplementation(async (opts: { path?: string }) =>
      opts.path === UNSUBSCRIBE ? { data: null, error: "Network error" } : { data: null, error: null });
    await signOut();

    // At 7f283126: no push request is made at all.
    expect(posted()).toEqual([UNSUBSCRIBE, "/identity/logout"]);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("LOP-05: the push request never answers: sign-out still completes, within a few seconds", async () => {
    deviceWith(true);
    apiPost.mockImplementation((opts: { path?: string }) =>
      opts.path === UNSUBSCRIBE ? new Promise(() => undefined) : Promise.resolve({ data: null, error: null }));
    const started = Date.now();
    const { result } = renderHook(() => useAppLayout());
    act(() => {
      void result.current.handleLogout();
    });
    // At 7f283126: no push request is made.
    await waitFor(() => expect(posted()).toContain(UNSUBSCRIBE));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith("/auth/login"), { timeout: 6_000 });
    expect(posted()).toEqual([UNSUBSCRIBE, "/identity/logout"]);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(Date.now() - started, "sign-out does not wait on push for long").toBeLessThan(6_000);
  }, 10_000);

  it("LOP-06: the subscription is read only after sign-out stopped waiting and the next member signed in: no unsubscribe is sent and the browser keeps its subscription", async () => {
    // getSubscription answers 4 s in, after the 3 s bound on sign-out's wait.
    const sub = deviceWith(true, 4_000)!;
    apiPost.mockImplementation(async (opts: { path?: string }) =>
      opts.path === UNSUBSCRIBE ? { data: { count: 1 }, error: null } : { data: null, error: null });
    const { result } = renderHook(() => useAppLayout());
    act(() => {
      void result.current.handleLogout();
    });
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith("/auth/login"), { timeout: 4_000 });
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    // The next member signs in on the device before the late subscription read answers.
    window.localStorage.setItem("kf_token", "access-token-next-member");
    await act(async () => { await new Promise((r) => setTimeout(r, 1_500)); });

    // At 7ae0dbdd: the late release posts unsubscribe (with the next member's token) and unsubscribes the browser.
    expect(posted(), "no unsubscribe after sign-out stopped waiting").toEqual(["/identity/logout"]);
    expect(sub.unsubscribe, "the browser keeps its subscription").not.toHaveBeenCalled();
  }, 12_000);
});
