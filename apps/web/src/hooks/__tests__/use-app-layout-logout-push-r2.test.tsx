/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R2 (board P241; review B of 3f3cfaa2, MAJOR, security): the sign-out release's
 * unsubscribe must never act on a session but the one signing out.
 *
 * At 3f3cfaa2 the unsubscribe went through apiPost, whose fetchWithRefresh answers a 401 with a refresh and a retry, and
 * whose error path fires kf:unauthorized. The release's own guards ran only between its awaits, so a 401 that arrived
 * near or after the 3 s bound, after sign-out had wiped the session and the next member had signed in, could:
 *
 *   PB-09  write member A's rotated tokens over member B's session (A's 401 inside the bound, the refresh answered
 *          after B signed in)
 *   PB-01  send B's refresh token (spending and rotating it) and retry the unsubscribe with B's new token, removing B's
 *          row for the device (the 401 arrived after B signed in)
 *   PB-02  fire kf:unauthorized into B's session (a late 401 the refresh could not fix), which signs B out
 *
 * These run the real lib/api.ts and lib/workspace.ts against a stubbed fetch that plays the server (and honours an
 * abort, as a browser does), with fake timers for the clock.
 *
 *   PB-13  the unsubscribe carries A's Authorization, read when sign-out started, and is aborted at the bound
 *   PB-10  pin (review B MINOR 4): the browser's registration read rejects: sign-out still posts logout, clears the
 *          session and goes to the login page
 *   PB-11  pin (review B MINOR 4): the browser's unsubscribe rejects: the same
 *   PB-12  pin (review B MINOR 5, a floor on the bound): a server answer at 2.5 s still removes the browser's
 *          subscription
 *   PB-14  pin (FIX): A's 401 inside the bound: no kf:unauthorized, and nothing unsubscribed for anyone else. Since R7
 *          (sweep S1 correctness MAJOR, an expired token must still sign out) a session whose member a JWT names may be
 *          refreshed once and the request sent again with the refreshed token; the R2 rule "no refresh at all" is
 *          replaced by: a refresh writes only for A (P240), an opaque session is never refreshed, and nothing is ever
 *          sent with another member's credentials
 *   PB-15  pin (FIX): the session is the Authorization the requests carry: an admin token stored while the device is
 *          read is another session, and no unsubscribe is sent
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
function server(answers: { unsubscribe: Answer[]; refresh?: Answer[] }) {
  const sent: Sent[] = [];
  const queue = { unsubscribe: [...answers.unsubscribe], refresh: [...(answers.refresh ?? [])] };
  const start = Date.now();
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const auth = new Headers(init?.headers).get("Authorization");
    const signal = init?.signal ?? null;
    sent.push({ at: Date.now() - start, path: url.pathname, auth, body: typeof init?.body === "string" ? init.body : null, signal });
    const kind = url.pathname.endsWith("/push/unsubscribe") ? "unsubscribe" : url.pathname.endsWith("/identity/refresh") ? "refresh" : null;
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

describe("P241 R2: the sign-out release never acts on the next member's session (review B MAJOR)", () => {
  it("PB-09 RED-BEFORE: A's 401 inside the bound, its refresh answered after B signed in: B's session stays B's", async () => {
    device();
    const sent = server({
      unsubscribe: [{ afterMs: 2_900, status: 401, body: { message: "Unauthorized" } }],
      refresh: [{ afterMs: 600, status: 200, body: { accessToken: "token-A2", refreshToken: "refresh-A2" } }],
    });
    memberBSignsInAt(3_200);
    await signOutAndRun(10_000);

    // At 3f3cfaa2: kf_token=token-A2, kf_refresh_token=refresh-A2 (A's rotated pair over B's), and a retry of the
    // unsubscribe with token-A2 after logout.
    expect(window.localStorage.getItem("kf_token"), "B's access token").toBe("token-B1");
    expect(window.localStorage.getItem("kf_refresh_token"), "B's refresh token").toBe("refresh-B1");
    // R7: A's own refresh may be asked (it is A's refresh token, and P240 lets it write only for A, so B's pair above
    // stays B's); what must not happen is any request with B's credentials, or a retry once B is signed in.
    expect(sent.filter((s) => s.path.endsWith("/identity/refresh")).map((s) => s.body), "a refresh for anyone but A").toEqual(
      sent.filter((s) => s.path.endsWith("/identity/refresh")).map(() => JSON.stringify({ refreshToken: "refresh-A1" })),
    );
    expect(sent.filter((s) => /\/identity\/logout$|\/identity\/refresh$|\/push\/unsubscribe$/.test(s.path) && s.auth === "Bearer token-B1"), "a sign-out request with B's token").toEqual([]);
    expect(sent.filter((s) => s.path.endsWith("/push/unsubscribe")).length, "one unsubscribe, no retry").toBe(1);
  });

  it("PB-01 RED-BEFORE: the 401 arrives after B signed in: no request carries B's credentials, and B's row is not removed", async () => {
    device();
    const sent = server({
      unsubscribe: [
        { afterMs: 3_500, status: 401, body: { message: "Unauthorized" } },
        { afterMs: 0, status: 200, body: { count: 1 } },
      ],
      refresh: [{ afterMs: 0, status: 200, body: { accessToken: "token-B2", refreshToken: "refresh-B2" } }],
    });
    memberBSignsInAt(3_200);
    await signOutAndRun(10_000);

    // At 3f3cfaa2: POST /identity/refresh with refresh-B1, then the unsubscribe retried with Bearer token-B2.
    const pushOrRefresh = sent.filter((s) => /\/push\/unsubscribe$|\/identity\/refresh$/.test(s.path));
    expect(pushOrRefresh.filter((s) => B_CREDENTIALS.test(`${s.auth} ${s.body}`)), "requests carrying B's credentials").toEqual([]);
    expect(pushOrRefresh.filter((s) => s.path.endsWith("/push/unsubscribe")).length, "one unsubscribe, no retry").toBe(1);
    expect(window.localStorage.getItem("kf_token")).toBe("token-B1");
    expect(window.localStorage.getItem("kf_refresh_token")).toBe("refresh-B1");
  });

  it("PB-02 RED-BEFORE: a late 401 the refresh cannot fix does not sign B out (no kf:unauthorized)", async () => {
    device();
    server({
      unsubscribe: [{ afterMs: 3_500, status: 401, body: { message: "Unauthorized" } }],
      refresh: [{ afterMs: 0, status: 401, body: { message: "Invalid refresh token" } }],
    });
    memberBSignsInAt(3_200);
    await signOutAndRun(10_000);

    // At 3f3cfaa2: kf:unauthorized for the unsubscribe's path, which RequireAuth answers by sending B to the login page.
    expect(unauthorized, "kf:unauthorized fired").toEqual([]);
    expect(window.localStorage.getItem("kf_token")).toBe("token-B1");
  });

  it("PB-13 RED-BEFORE: the unsubscribe carries A's Authorization from the start, and is aborted at the bound", async () => {
    device();
    const sent = server({ unsubscribe: [{ afterMs: 20_000, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    const [unsubscribe] = sent.filter((s) => s.path.endsWith("/push/unsubscribe"));
    expect(unsubscribe?.auth).toBe("Bearer token-A1");
    expect(unsubscribe?.body).toBe(JSON.stringify({ endpoint: ENDPOINT }));
    // At 3f3cfaa2: no signal of the release's own (apiPost's fetch is bounded by its 30 s timeout only).
    expect(unsubscribe?.signal?.aborted, "aborted once sign-out stopped waiting").toBe(true);
    expect(sent.at(-1)?.path, "logout is posted").toMatch(/\/identity\/logout$/);
  });
});

describe("P241 R2: pins (review B MINOR 4 and 5)", () => {
  it.each<[string, { registration?: "rejects"; unsubscribe?: "rejects" }]>([
    ["the registration read rejects", { registration: "rejects" }],
    ["the browser's unsubscribe rejects", { unsubscribe: "rejects" }],
  ])("PB-10/11 pin: %s: sign-out still posts logout, clears the session and goes to the login page", async (_label, opts) => {
    const sub = device(opts);
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(5_000);

    if (opts.unsubscribe) expect(sub.unsubscribe, "the browser was asked").toHaveBeenCalledTimes(1);
    expect(sent.filter((s) => s.path.endsWith("/identity/logout")).length, "logout is posted").toBe(1);
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(window.localStorage.getItem("kf_refresh_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("PB-14 pin: A's 401 inside the bound: no kf:unauthorized; an opaque session is not refreshed; nothing unsubscribed", async () => {
    const sub = device();
    const sent = server({
      unsubscribe: [{ afterMs: 1_000, status: 401, body: { message: "Unauthorized" } }],
      refresh: [{ afterMs: 0, status: 200, body: { accessToken: "token-A2", refreshToken: "refresh-A2" } }],
    });
    await signOutAndRun(10_000);

    expect(unauthorized, "kf:unauthorized fired").toEqual([]);
    // R7: token-A1 names no member, so its session is not refreshed (a refresh to another opaque token is not provably
    // A's, and would leave it on the device); only a member a JWT names is (SO7-01/02).
    expect(sent.filter((s) => s.path.endsWith("/identity/refresh")), "a refresh of an opaque session").toEqual([]);
    expect(sent.filter((s) => s.path.endsWith("/push/unsubscribe")).length, "one unsubscribe, no retry").toBe(1);
    expect(sub.unsubscribe, "the browser's subscription is left alone (whose it is is not known)").not.toHaveBeenCalled();
    expect(window.localStorage.getItem("kf_token")).toBeNull();
    expect(nav.router.push).toHaveBeenCalledWith("/auth/login");
  });

  it("PB-15 pin: an admin token that appears while the device is read is another session: no unsubscribe is sent", async () => {
    const sub = device();
    // The registration read answers late; meanwhile an admin token is stored (getAuthHeaders prefers it).
    Object.defineProperty(window.navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistration: () => new Promise((r) => setTimeout(() => r({ pushManager: { getSubscription: async () => sub } }), 500)) },
    });
    setTimeout(() => window.localStorage.setItem("kf_admin_token", "admin-token-X"), 200);
    const sent = server({ unsubscribe: [{ afterMs: 0, status: 200, body: { count: 1 } }] });
    await signOutAndRun(5_000);

    expect(sent.filter((s) => s.path.endsWith("/push/unsubscribe")), "an unsubscribe was sent").toEqual([]);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it("PB-12 pin: a server answer at 2.5 s, inside the bound, still removes the browser's subscription", async () => {
    const sub = device();
    const sent = server({ unsubscribe: [{ afterMs: 2_500, status: 200, body: { count: 1 } }] });
    await signOutAndRun(10_000);

    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    const unsubscribeAt = sent.find((s) => s.path.endsWith("/push/unsubscribe"))!.at;
    const logoutAt = sent.find((s) => s.path.endsWith("/identity/logout"))!.at;
    expect(logoutAt - unsubscribeAt, "sign-out waited for the answer").toBeGreaterThanOrEqual(2_500);
  });
});
