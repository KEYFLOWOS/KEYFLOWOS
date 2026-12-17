import { NextRequest, NextResponse } from "next/server";

export const ACCESS_TOKEN_COOKIE = "kf_token";
export const REFRESH_TOKEN_COOKIE = "kf_refresh_token";
export const ADMIN_TOKEN_COOKIE = "kf_admin_token";

const ACCESS_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const ADMIN_MAX_AGE = 60 * 60 * 24; // 24 hours

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  const proto = req.headers.get("x-forwarded-proto");
  if (proto && proto.split(",")[0]!.trim().toLowerCase() === "https") return true;
  return req.nextUrl.protocol === "https:";
}

/**
 * Audit Finding 1: Server-side HttpOnly session cookie endpoint.
 * Stores access, refresh, and admin tokens exclusively in `HttpOnly; SameSite=Lax`
 * (`Secure` on HTTPS/production) cookies so page scripts and XSS cannot read them.
 */
export async function POST(req: NextRequest) {
  let body: { accessToken?: unknown; refreshToken?: unknown; adminToken?: unknown } | null = null;
  try {
    body = (await req.json()) as { accessToken?: unknown; refreshToken?: unknown; adminToken?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const secure = isSecureRequest(req);
  const res = NextResponse.json({ ok: true });

  if (typeof body?.accessToken === "string" && body.accessToken.trim().length > 0) {
    res.cookies.set(ACCESS_TOKEN_COOKIE, body.accessToken.trim(), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: ACCESS_MAX_AGE,
    });
  }

  if (typeof body?.refreshToken === "string" && body.refreshToken.trim().length > 0) {
    res.cookies.set(REFRESH_TOKEN_COOKIE, body.refreshToken.trim(), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: REFRESH_MAX_AGE,
    });
  }

  if (typeof body?.adminToken === "string" && body.adminToken.trim().length > 0) {
    res.cookies.set(ADMIN_TOKEN_COOKIE, body.adminToken.trim(), {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: ADMIN_MAX_AGE,
    });
  }

  return res;
}

/**
 * Expire HttpOnly session cookies (`maxAge: 0`). Pass `?scope=admin` to clear only
 * the admin cookie while leaving a user session intact.
 */
export async function DELETE(req: NextRequest) {
  const secure = isSecureRequest(req);
  const scope = req.nextUrl.searchParams.get("scope");
  const res = NextResponse.json({ ok: true });
  const names =
    scope === "admin"
      ? [ADMIN_TOKEN_COOKIE]
      : [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, ADMIN_TOKEN_COOKIE];

  for (const name of names) {
    res.cookies.set(name, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }

  return res;
}
