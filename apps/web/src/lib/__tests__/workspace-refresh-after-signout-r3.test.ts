/**
 * FU-REFRESH-AFTER-SIGNOUT round 3 (board P240; review A of e1f652ee). The harness is workspace-refresh-after-signout-r2's:
 * a fresh lib/workspace per case, fetch stubbed, /identity/refresh answered by hand.
 *
 *   RAS-13  pin         (NIT 1) a refresh that is refused, or fails outright, with nothing rotated (storage as it
 *                       started) reports false and writes nothing (a refused refresh reported as true, or the rotation
 *                       check without "the refresh token changed", survived)
 *   RAS-14  RED-BEFORE  (NIT 3, ruling) a refresh that started with an opaque access token (no sub to read) writes
 *                       only over the very token it started with: another sign-in's token, opaque or a JWT, stored
 *                       while it was in flight with the refresh key unchanged, is kept, and the refresh reports false
 *   RAS-15  pin         (NIT 3, ruling) the same refresh, with the stored token unchanged, writes its answer and reports
 *                       true
 *   RAS-16  pin         (FIX) a refresh that started with a JWT still goes by its user, not the token's bytes: the same
 *                       user's newer access token stored meanwhile (refresh key unchanged) takes the answer, and the
 *                       refresh reports true (a byte check there would report false and sign that session out)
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


describe("a token refresh R3: nothing rotated is false; an opaque start writes only over itself (FU-REFRESH-AFTER-SIGNOUT R3)", () => {
  it.each([["refused (401)"], ["failed outright"]] as const)("RAS-13 pin: %s with storage as it started: reports false and writes nothing", async (how) => {
    setStoredToken(jwt("user_1", 1));
    setStoredRefreshToken("rt-1");
    const result = refreshAccessToken();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    if (how === "refused (401)") pending[0].resolve(refused());
    else pending[0].reject(new TypeError("Failed to fetch"));
    expect(await result, "a refresh that rotated nothing is not a success").toBe(false);
    expect(getStoredToken()).toBe(jwt("user_1", 1));
    expect(getStoredRefreshToken()).toBe("rt-1");
  });

  it.each([
    ["another opaque token", "opq-u2-1"],
    ["another user's JWT", jwt("user_2", 1)],
  ])("RAS-14 RED-BEFORE: started with an opaque token, then %s is stored (same refresh key): kept, and false", async (_label, other) => {
    setStoredToken("opq-u1-1");
    setStoredRefreshToken("rt-1");
    const result = refreshAccessToken();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    // A sign-in that writes only the access token (it had no refresh token to write) while the refresh is in flight.
    setStoredToken(other);
    pending[0].resolve(ok("opq-u1-2", "rt-2"));
    // At e1f652ee: startedFor is null, so the write guard is skipped and "opq-u1-2" is written over the other session.
    expect(await result).toBe(false);
    expect(getStoredToken()).toBe(other);
    expect(getStoredRefreshToken()).toBe("rt-1");
  });

  it("RAS-15 pin: started with an opaque token that is still the stored one: the answer is written and the refresh reports true", async () => {
    setStoredToken("opq-u1-1");
    setStoredRefreshToken("rt-1");
    const result = refreshAccessToken();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending[0].resolve(ok("opq-u1-2", "rt-2"));
    expect(await result).toBe(true);
    expect(getStoredToken()).toBe("opq-u1-2");
    expect(getStoredRefreshToken()).toBe("rt-2");
  });

  it("RAS-16 pin: started with a JWT, the same user's newer access token stored meanwhile: the answer is written, true", async () => {
    setStoredToken(jwt("user_1", 1));
    setStoredRefreshToken("rt-1");
    const result = refreshAccessToken();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    setStoredToken(jwt("user_1", 2));
    pending[0].resolve(ok(jwt("user_1", 3), "rt-2"));
    expect(await result).toBe(true);
    expect(getStoredToken()).toBe(jwt("user_1", 3));
    expect(getStoredRefreshToken()).toBe("rt-2");
  });
});
