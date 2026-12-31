/**
 * FU-REFRESH-AFTER-SIGNOUT (board P240; owner ruling D-319, question 41): a token refresh that was in flight when the
 * user signed out must not write a token back.
 *
 * refreshAccessToken (lib/workspace.ts) posts the stored refresh token to /identity/refresh and, when the answer
 * lands, stores the new access and refresh tokens unconditionally. A sign-out (clearStoredBusinessId) during the
 * request clears both, and the late answer then writes them back: the device is signed in again, as the person who
 * just signed out. If another account signs in on the device meanwhile, the late answer overwrites that account's
 * tokens with the previous person's.
 *
 *   RAS-01  signed out while the refresh is in flight: when the answer lands nothing is written (no access token, no
 *           refresh token, no token cookie) and the refresh reports false
 *   RAS-02  another account signed in while the first account's refresh is in flight: the late answer leaves the new
 *           account's tokens as they are
 *   RAS-03  a refresh asked for by the new session is its own request, not the old session's in-flight one
 *   RAS-04  control: with no sign-out, the answered tokens are stored and the refresh reports true
 *   RAS-05  a refresh whose request throws at once (fetch throws synchronously) is not kept as the one in flight: the
 *           next refresh sends its own request
 *   RAS-06  control: two refreshes asked for at once by the same session share one request (Supabase rotates the
 *           refresh token on use, so a second request with the same token would be refused as already spent)
 *   RAS-07  review R1 (MAJOR, a regression of the first fix): two tabs of one user refresh with the same token; the
 *           other tab stores its rotated tokens first. This tab's answer writes nothing and the refresh reports true,
 *           so the caller retries with the other tab's token: a request through apiGet that got a 401 is retried and
 *           answered, and no kf:unauthorized is raised (which would send a signed-in tab to sign-in)
 *   RAS-08  review R1 (NIT): a refresh that ends after the session changed leaves the new session's in-flight refresh
 *           in place: a third refresh joins it (one request for the new token, not two)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// A fresh module per test: refreshAccessToken keeps its in-flight request in module state, so one test's unanswered
// request (a RED run) must not reach the next.
let ws: typeof import("../workspace");
const refreshAccessToken = () => ws.refreshAccessToken();
const setStoredToken = (t: string) => ws.setStoredToken(t);
const getStoredToken = () => ws.getStoredToken();
const setStoredRefreshToken = (t: string) => ws.setStoredRefreshToken(t);
const getStoredRefreshToken = () => ws.getStoredRefreshToken();
const clearStoredBusinessId = () => ws.clearStoredBusinessId();

type Pending = { body: { refreshToken?: string }; resolve: (r: Response) => void };
let pending: Pending[] = [];

function answerWith(p: Pending, accessToken: string, refreshToken: string) {
  p.resolve(new Response(JSON.stringify({ accessToken, refreshToken }), { status: 200, headers: { "Content-Type": "application/json" } }));
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
/** A JWT-shaped token for `sub` (the client reads its sub claim only; the server verifies). */
const jwt = (sub: string, n: number) => `h.${Buffer.from(JSON.stringify({ sub, n })).toString("base64url")}.sig`;
const tokenCookie = () => document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("kf_token=")) ?? null;

beforeEach(async () => {
  vi.resetModules();
  ws = await import("../workspace");
  pending = [];
  window.localStorage.clear();
  document.cookie = "kf_token=; Path=/; Max-Age=0";
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (!String(url).endsWith("/identity/refresh")) return Promise.resolve(new Response("{}", { status: 200 }));
    return new Promise<Response>((resolve) => {
      pending.push({ body: JSON.parse(String(init?.body ?? "{}")), resolve });
    });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("a token refresh in flight at sign-out writes nothing (FU-REFRESH-AFTER-SIGNOUT, D-319 Q41)", () => {
  it("RAS-01: signed out while the refresh is in flight: the late answer writes no token and the refresh reports false", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const refreshed = refreshAccessToken();
    await flush();
    expect(pending).toHaveLength(1);
    expect(pending[0].body.refreshToken).toBe("refresh_A_1");

    clearStoredBusinessId();
    expect(getStoredToken()).toBeNull();

    answerWith(pending[0], "access_A_new", "refresh_A_2");
    // At 5b004e58: the answer is stored, and the device is signed in again as A.
    expect(await refreshed, "the refresh reports it did not refresh").toBe(false);
    expect(getStoredToken(), "no access token is written back").toBeNull();
    expect(getStoredRefreshToken(), "no refresh token is written back").toBeNull();
    expect(tokenCookie(), "no token cookie is written back").toBeNull();
  });

  it("RAS-02: another account signed in while the first account's refresh is in flight: the late answer leaves the new account's tokens", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const refreshed = refreshAccessToken();
    await flush();

    clearStoredBusinessId();
    setStoredToken("access_B");
    setStoredRefreshToken("refresh_B_1");

    answerWith(pending[0], "access_A_new", "refresh_A_2");
    // At 5b004e58: A's answer overwrites B's tokens.
    expect(await refreshed).toBe(false);
    expect(getStoredToken(), "B's access token stays").toBe("access_B");
    expect(getStoredRefreshToken(), "B's refresh token stays").toBe("refresh_B_1");
  });

  it("RAS-03: a refresh asked for by the new session sends its own request with its own token, not the old in-flight one", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const first = refreshAccessToken();
    await flush();

    clearStoredBusinessId();
    setStoredToken("access_B");
    setStoredRefreshToken("refresh_B_1");
    const second = refreshAccessToken();
    await flush();
    // At 5b004e58: B's refresh joins A's in-flight request (one request, A's token).
    expect(pending.map((p) => p.body.refreshToken)).toEqual(["refresh_A_1", "refresh_B_1"]);

    answerWith(pending[1], "access_B_new", "refresh_B_2");
    answerWith(pending[0], "access_A_new", "refresh_A_2");
    expect(await second).toBe(true);
    expect(await first).toBe(false);
    expect(getStoredToken()).toBe("access_B_new");
    expect(getStoredRefreshToken()).toBe("refresh_B_2");
  });

  it("RAS-04: control: with no sign-out the answered tokens are stored in memory only (R31: never localStorage or non-HttpOnly cookie) and the refresh reports true", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const refreshed = refreshAccessToken();
    await flush();
    answerWith(pending[0], "access_A_new", "refresh_A_2");
    expect(await refreshed).toBe(true);
    expect(getStoredToken()).toBe("access_A_new");
    expect(getStoredRefreshToken()).toBe("refresh_A_2");
    expect(tokenCookie(), "R31: kf_token must not be written to script-readable document.cookie").toBeNull();
    expect(window.localStorage.getItem("kf_token"), "R31: kf_token must not persist in localStorage").toBeNull();
    expect(window.localStorage.getItem("kf_refresh_token"), "R31: kf_refresh_token must not persist in localStorage").toBeNull();
  });

  it("RAS-05: a refresh whose request throws at once is not kept as the one in flight: the next refresh sends its own request", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementationOnce(() => { throw new TypeError("Failed to fetch"); });
    expect(await refreshAccessToken()).toBe(false);

    const again = refreshAccessToken();
    await flush();
    expect(pending, "the next refresh is sent").toHaveLength(1);
    answerWith(pending[0], "access_A_new", "refresh_A_2");
    expect(await again).toBe(true);
    expect(getStoredToken()).toBe("access_A_new");
  });

  it("RAS-06: control: two refreshes asked for at once by the same session share one request", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const first = refreshAccessToken();
    const second = refreshAccessToken();
    await flush();
    expect(pending.map((p) => p.body.refreshToken), "one request").toEqual(["refresh_A_1"]);
    answerWith(pending[0], "access_A_new", "refresh_A_2");
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(getStoredRefreshToken()).toBe("refresh_A_2");
  });

  it("RAS-07: another tab of the same user rotated the tokens first: nothing is overwritten, the refresh reports true, and the caller's retry goes through with no kf:unauthorized", async () => {
    const api = await import("../api");
    const unauthorized = vi.fn();
    window.addEventListener("kf:unauthorized", unauthorized);
    const tabAccess = jwt("user_1", 1);
    const otherTabAccess = jwt("user_1", 2);
    setStoredToken(tabAccess);
    setStoredRefreshToken("refresh_1");
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const seen: string[] = [];
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).endsWith("/identity/refresh")) {
        return new Promise<Response>((resolve) => { pending.push({ body: JSON.parse(String(init?.body ?? "{}")), resolve }); });
      }
      const auth = new Headers(init?.headers).get("Authorization") ?? "";
      seen.push(auth);
      // The first token has expired; the other tab's is good.
      return Promise.resolve(auth === `Bearer ${otherTabAccess}`
        ? new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } })
        : new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401, headers: { "Content-Type": "application/json" } }));
    });

    const read = api.apiGet<{ ok: boolean }>("/crm/ras-07");
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    // The other tab's refresh with the same token landed first: it stored its rotated pair.
    setStoredToken(otherTabAccess);
    setStoredRefreshToken("refresh_2");
    answerWith(pending[0], jwt("user_1", 3), "refresh_3");
    const res = await read;
    window.removeEventListener("kf:unauthorized", unauthorized);

    // At a367f985: the refresh reports false, the 401 stands, and kf:unauthorized is raised.
    expect(res.error, JSON.stringify(res)).toBeNull();
    expect(res.data).toEqual({ ok: true });
    expect(seen.at(-1), "the retry carries the other tab's token").toBe(`Bearer ${otherTabAccess}`);
    expect(getStoredToken(), "the other tab's tokens are not overwritten").toBe(otherTabAccess);
    expect(getStoredRefreshToken()).toBe("refresh_2");
    expect(unauthorized, "no kf:unauthorized").not.toHaveBeenCalled();
  });

  it("RAS-08: a refresh that ends after the session changed leaves the new session's in-flight refresh: a third refresh joins it", async () => {
    setStoredToken(jwt("user_A", 1));
    setStoredRefreshToken("refresh_A_1");
    const first = refreshAccessToken();
    await flush();
    clearStoredBusinessId();
    setStoredToken(jwt("user_B", 1));
    setStoredRefreshToken("refresh_B_1");
    const second = refreshAccessToken();
    await flush();
    answerWith(pending[0], jwt("user_A", 2), "refresh_A_2");
    expect(await first).toBe(false);

    const third = refreshAccessToken();
    await flush();
    expect(pending.map((p) => p.body.refreshToken), "one request for the new session's token").toEqual(["refresh_A_1", "refresh_B_1"]);
    answerWith(pending[1], jwt("user_B", 2), "refresh_B_2");
    expect(await second).toBe(true);
    expect(await third).toBe(true);
  });
});
