/**
 * FU-REFRESH-AFTER-SIGNOUT round 2 (board P240; review of c0f05f5a). The harness is
 * workspace-refresh-after-signout.test.ts's: a fresh lib/workspace per case, fetch stubbed, /identity/refresh answered
 * by hand.
 *
 *   RAS-09  RED-BEFORE  (MINOR) another user's access token is stored while the refresh key stays the same (a sign-in
 *                       that writes the refresh token only when it has one): the first user's late answer writes
 *                       nothing over it, and the refresh reports false
 *   RAS-10  RED-BEFORE  (MINOR) this tab's refresh is refused (401: another tab of the same user already spent the
 *                       token) while that tab stored its rotated pair: the refresh reports true, so through apiGet the
 *                       request is retried with the stored token and no kf:unauthorized is raised
 *   RAS-11  RED-BEFORE  (MINOR) the same when this tab's refresh request fails outright (a network error)
 *   RAS-12  pin         (NIT) only the refresh key is cleared while the same user's access token stays: the refresh
 *                       reports false (a signed-out refresh, not a rotation)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let ws: typeof import("../workspace");
const refreshAccessToken = () => ws.refreshAccessToken();
const setStoredToken = (t: string) => ws.setStoredToken(t);
const getStoredToken = () => ws.getStoredToken();
const setStoredRefreshToken = (t: string) => ws.setStoredRefreshToken(t);
const getStoredRefreshToken = () => ws.getStoredRefreshToken();

type Pending = { body: { refreshToken?: string }; resolve: (r: Response) => void; reject: (e: unknown) => void };
let pending: Pending[] = [];

const ok = (accessToken: string, refreshToken: string) =>
  new Response(JSON.stringify({ accessToken, refreshToken }), { status: 200, headers: { "Content-Type": "application/json" } });
const refused = () => new Response(JSON.stringify({ message: "Invalid Refresh Token: Already Used" }), { status: 401, headers: { "Content-Type": "application/json" } });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const jwt = (sub: string, n: number) => `h.${Buffer.from(JSON.stringify({ sub, n })).toString("base64url")}.sig`;

beforeEach(async () => {
  vi.resetModules();
  ws = await import("../workspace");
  pending = [];
  window.localStorage.clear();
  document.cookie = "kf_token=; Path=/; Max-Age=0";
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (!String(url).endsWith("/identity/refresh")) return Promise.resolve(new Response("{}", { status: 200 }));
    return new Promise<Response>((resolve, reject) => {
      pending.push({ body: JSON.parse(String(init?.body ?? "{}")), resolve, reject });
    });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

/** A request through the real apiGet that gets a 401 with the first token and is answered with the other tab's. */
async function readThroughApiGet(goodToken: string, landing: (p: Pending) => void) {
  const api = await import("../api");
  const unauthorized = vi.fn();
  window.addEventListener("kf:unauthorized", unauthorized);
  const seen: string[] = [];
  const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (String(url).endsWith("/identity/refresh")) {
      return new Promise<Response>((resolve, reject) => { pending.push({ body: JSON.parse(String(init?.body ?? "{}")), resolve, reject }); });
    }
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    seen.push(auth);
    return Promise.resolve(auth === `Bearer ${goodToken}`
      ? new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } })
      : new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401, headers: { "Content-Type": "application/json" } }));
  });
  const read = api.apiGet<{ ok: boolean }>("/crm/ras-r2");
  await vi.waitFor(() => expect(pending).toHaveLength(1));
  landing(pending[0]);
  const res = await read;
  window.removeEventListener("kf:unauthorized", unauthorized);
  return { res, seen, unauthorized };
}

describe("a token refresh writes and answers only for the user it started for (FU-REFRESH-AFTER-SIGNOUT R2)", () => {
  it("RAS-09: another user's access token stored with the same refresh key: the late answer writes nothing and reports false", async () => {
    setStoredToken(jwt("user_1", 1));
    setStoredRefreshToken("refresh_shared");
    const refreshed = refreshAccessToken();
    await flush();
    // User 2 signs in; the sign-in stores their access token and leaves the refresh key (it had none to write).
    setStoredToken(jwt("user_2", 1));
    pending[0].resolve(ok(jwt("user_1", 2), "refresh_1b"));
    // At c0f05f5a: user 1's answer overwrites user 2's access token and the refresh reports true.
    expect(await refreshed).toBe(false);
    expect(getStoredToken(), "user 2's access token stays").toBe(jwt("user_2", 1));
    expect(getStoredRefreshToken()).toBe("refresh_shared");
  });

  it("RAS-10: this tab's refresh is refused (another tab of the same user spent the token and stored its pair): it reports true and apiGet's retry goes through", async () => {
    const tabToken = jwt("user_1", 1);
    const otherTab = jwt("user_1", 2);
    setStoredToken(tabToken);
    setStoredRefreshToken("refresh_1");
    const { res, seen, unauthorized } = await readThroughApiGet(otherTab, (p) => {
      setStoredToken(otherTab);
      setStoredRefreshToken("refresh_2");
      p.resolve(refused());
    });
    // At c0f05f5a: a refused refresh reports false, the 401 stands and kf:unauthorized is raised.
    expect(res.error, JSON.stringify(res)).toBeNull();
    expect(seen.at(-1), "the retry carries the other tab's token").toBe(`Bearer ${otherTab}`);
    expect(getStoredToken()).toBe(otherTab);
    expect(getStoredRefreshToken()).toBe("refresh_2");
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it("RAS-11: this tab's refresh request fails outright while the other tab stored its pair: it reports true and the retry goes through", async () => {
    const otherTab = jwt("user_1", 2);
    setStoredToken(jwt("user_1", 1));
    setStoredRefreshToken("refresh_1");
    const { res, seen, unauthorized } = await readThroughApiGet(otherTab, (p) => {
      setStoredToken(otherTab);
      setStoredRefreshToken("refresh_2");
      p.reject(new TypeError("Failed to fetch"));
    });
    // At c0f05f5a: the failed request reports false, the 401 stands and kf:unauthorized is raised.
    expect(res.error, JSON.stringify(res)).toBeNull();
    expect(seen.at(-1)).toBe(`Bearer ${otherTab}`);
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it("RAS-12 pin: only the refresh key is cleared while the same user's access token stays: the refresh reports false", async () => {
    setStoredToken(jwt("user_1", 1));
    setStoredRefreshToken("refresh_1");
    const refreshed = refreshAccessToken();
    await flush();
    window.localStorage.removeItem("kf_refresh_token");
    pending[0].resolve(ok(jwt("user_1", 2), "refresh_2"));
    expect(await refreshed).toBe(false);
    expect(getStoredToken(), "nothing written").toBe(jwt("user_1", 1));
    expect(getStoredRefreshToken()).toBeNull();
  });
});
