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

  it("RAS-04: control: with no sign-out the answered tokens are stored and the refresh reports true", async () => {
    setStoredToken("access_A_old");
    setStoredRefreshToken("refresh_A_1");
    const refreshed = refreshAccessToken();
    await flush();
    answerWith(pending[0], "access_A_new", "refresh_A_2");
    expect(await refreshed).toBe(true);
    expect(getStoredToken()).toBe("access_A_new");
    expect(getStoredRefreshToken()).toBe("refresh_A_2");
    expect(tokenCookie()).not.toBeNull();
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
});
