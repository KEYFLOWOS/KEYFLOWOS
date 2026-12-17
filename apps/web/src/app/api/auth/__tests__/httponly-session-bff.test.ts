import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST as setSession, DELETE as clearSession } from "../session/route";
import { POST as refreshSession } from "../refresh/route";

const env = process.env as Record<string, string | undefined>;
const origNodeEnv = env.NODE_ENV;

afterEach(() => {
  if (origNodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = origNodeEnv;
  vi.unstubAllGlobals();
});

describe("Audit Finding 1: HttpOnly session BFF routes", () => {
  it("POST /api/auth/session sets HttpOnly, SameSite=Lax, Secure (on https/prod) cookies for access, refresh, and admin tokens", async () => {
    env.NODE_ENV = "production";
    const req = new NextRequest("https://keyflowos.test/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accessToken: "acc.jwt.sig",
        refreshToken: "ref.secret.tok",
        adminToken: "adm.jwt.sig",
      }),
    });
    const res = await setSession(req);
    expect(res.status).toBe(200);
    const setCookies = res.headers.getSetCookie();
    expect(setCookies).toHaveLength(3);
    for (const c of setCookies) {
      expect(c).toContain("HttpOnly");
      expect(c).toContain("SameSite=lax");
      expect(c).toContain("Path=/");
      expect(c).toContain("Secure");
    }
    expect(setCookies.some((c) => c.startsWith("kf_token=acc.jwt.sig"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("kf_refresh_token=ref.secret.tok"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("kf_admin_token=adm.jwt.sig"))).toBe(true);
  });

  it("DELETE /api/auth/session clears all three HttpOnly cookies with Max-Age=0", async () => {
    const req = new NextRequest("https://keyflowos.test/api/auth/session", { method: "DELETE" });
    const res = await clearSession(req);
    expect(res.status).toBe(200);
    const setCookies = res.headers.getSetCookie();
    expect(setCookies).toHaveLength(3);
    for (const c of setCookies) {
      expect(c).toContain("HttpOnly");
      expect(c).toContain("Max-Age=0");
    }
  });

  it("POST /api/auth/refresh reads HttpOnly kf_refresh_token, rotates cookies, and never returns refreshToken in JSON", async () => {
    env.NODE_ENV = "production";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const sent = JSON.parse(String(init?.body ?? "{}")) as { refreshToken?: string };
        expect(sent.refreshToken).toBe("old_refresh_secret");
        return new Response(
          JSON.stringify({ accessToken: "new_acc.jwt.sig", refreshToken: "new_refresh_secret" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const req = new NextRequest("https://keyflowos.test/api/auth/refresh", {
      method: "POST",
      headers: { cookie: "kf_refresh_token=old_refresh_secret" },
    });
    const res = await refreshSession(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.accessToken).toBe("new_acc.jwt.sig");
    expect(json.refreshToken).toBeUndefined();

    const setCookies = res.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith("kf_token=new_acc.jwt.sig") && c.includes("HttpOnly"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("kf_refresh_token=new_refresh_secret") && c.includes("HttpOnly"))).toBe(true);
  });
});
