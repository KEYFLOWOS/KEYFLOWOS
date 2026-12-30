import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const ACCESS_COOKIE = "kf_token";
const REFRESH_COOKIE = "kf_refresh_token";
const ACCESS_MAX_AGE = 60 * 60 * 24 * 7;
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (req.nextUrl.protocol === "https:") return true;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto === "https";
}

/**
 * R31 BFF Refresh Route: reads `kf_refresh_token` strictly from the `HttpOnly`
 * request cookie server-side, exchanges it with NestJS `/identity/refresh`,
 * rotates the `HttpOnly` session cookies on the response, and never returns
 * raw refresh tokens to browser JavaScript.
 */
export async function POST(req: NextRequest) {
  const cookieRefresh = req.cookies.get(REFRESH_COOKIE)?.value?.trim();
  const body = (await req.json().catch(() => ({}))) as { refreshToken?: unknown };
  const refreshToken = cookieRefresh || (typeof body?.refreshToken === "string" ? body.refreshToken.trim() : "");

  if (!refreshToken) {
    return NextResponse.json({ ok: false, error: "No refresh session present" }, { status: 401 });
  }

  const upstream = (process.env.KEYFLOW_API_INTERNAL_URL?.trim() || "http://127.0.0.1:3001").replace(/\/+$/, "");

  try {
    const upstreamRes = await fetch(`${upstream}/identity/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await upstreamRes.json().catch(() => null)) as {
      accessToken?: string;
      refreshToken?: string;
      expiresAt?: number | string;
    } | null;

    if (!upstreamRes.ok || !data?.accessToken) {
      return NextResponse.json(
        { ok: false, error: "Session refresh failed" },
        { status: upstreamRes.status === 401 ? 401 : 502, headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const secure = isSecureRequest(req);
    const res = NextResponse.json(
      { ok: true, expiresAt: data.expiresAt ?? null },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );

    res.cookies.set(ACCESS_COOKIE, data.accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: ACCESS_MAX_AGE,
    });

    if (data.refreshToken) {
      res.cookies.set(REFRESH_COOKIE, data.refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure,
        path: "/",
        maxAge: REFRESH_MAX_AGE,
      });
    }

    return res;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Authentication service unavailable" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
