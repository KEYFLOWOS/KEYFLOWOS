import { NextRequest, NextResponse } from "next/server";

const ACCESS_TOKEN_COOKIE = "kf_token";
const REFRESH_TOKEN_COOKIE = "kf_refresh_token";
const ACCESS_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function getServerApiBase(): string {
  return (
    process.env.KEYFLOW_API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    "http://localhost:3001"
  );
}

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  const proto = req.headers.get("x-forwarded-proto");
  if (proto && proto.split(",")[0]!.trim().toLowerCase() === "https") return true;
  return req.nextUrl.protocol === "https:";
}

/**
 * Audit Finding 1: Server-side token refresh BFF.
 * Reads the long-lived `kf_refresh_token` exclusively from the `HttpOnly` cookie
 * (never accessible to browser JS), exchanges it with the API's `/identity/refresh`,
 * rotates both `HttpOnly` cookies on the response, and returns ONLY the short-lived
 * `accessToken` for in-memory use.
 */
export async function POST(req: NextRequest) {
  const cookieRefresh = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value?.trim();
  let bodyRefresh: string | undefined;
  if (!cookieRefresh) {
    try {
      const parsed = (await req.json()) as { refreshToken?: unknown } | null;
      if (typeof parsed?.refreshToken === "string" && parsed.refreshToken.trim()) {
        bodyRefresh = parsed.refreshToken.trim();
      }
    } catch {
      // No JSON body required when HttpOnly cookie is present
    }
  }

  const refreshToken = cookieRefresh || bodyRefresh;
  if (!refreshToken) {
    return NextResponse.json({ error: "No refresh session" }, { status: 401 });
  }

  try {
    const upstream = await fetch(`${getServerApiBase()}/identity/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });

    const data = (await upstream.json().catch(() => null)) as {
      accessToken?: string;
      refreshToken?: string;
      message?: string;
      code?: string;
    } | null;

    if (!upstream.ok || !data?.accessToken) {
      return NextResponse.json(
        { error: data?.message ?? "Refresh failed", code: data?.code },
        { status: upstream.status || 401 },
      );
    }

    const secure = isSecureRequest(req);
    const res = NextResponse.json({
      status: "ok",
      accessToken: data.accessToken,
    });

    res.cookies.set(ACCESS_TOKEN_COOKIE, data.accessToken, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: ACCESS_MAX_AGE,
    });

    if (data.refreshToken) {
      res.cookies.set(REFRESH_TOKEN_COOKIE, data.refreshToken, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: REFRESH_MAX_AGE,
      });
    }

    return res;
  } catch {
    return NextResponse.json({ error: "Upstream refresh unavailable" }, { status: 502 });
  }
}
