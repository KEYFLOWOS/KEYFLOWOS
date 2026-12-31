import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const ACCESS_COOKIE = "kf_token";
const REFRESH_COOKIE = "kf_refresh_token";
const ADMIN_COOKIE = "kf_admin_token";

const ACCESS_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (req.nextUrl.protocol === "https:") return true;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto === "https";
}

function decodeJwtMeta(token: string | undefined): { valid: boolean; sub: string | null; exp: number | null } {
  if (!token || typeof token !== "string") return { valid: false, sub: null, exp: null };
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]?.trim()) {
    return { valid: false, sub: null, exp: null };
  }
  try {
    const pad = "=".repeat((4 - (parts[1].length % 4)) % 4);
    const json = Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/") + pad, "base64").toString("utf8");
    const payload = JSON.parse(json) as Record<string, unknown>;
    const sub = typeof payload.sub === "string" ? payload.sub : null;
    const exp = typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : null;
    return { valid: true, sub, exp };
  } catch {
    return { valid: false, sub: null, exp: null };
  }
}

/**
 * R31 BFF Session Introspection: returns strictly non-secret session metadata.
 * Raw JWTs and refresh tokens are NEVER echoed back to browser JavaScript.
 */
export async function GET(req: NextRequest) {
  const adminToken = req.cookies.get(ADMIN_COOKIE)?.value;
  const accessToken = req.cookies.get(ACCESS_COOKIE)?.value;
  const hasRefresh = Boolean(req.cookies.get(REFRESH_COOKIE)?.value);

  const adminMeta = decodeJwtMeta(adminToken);
  if (adminMeta.valid) {
    return NextResponse.json(
      { authenticated: true, mode: "admin", hasRefresh, sub: adminMeta.sub, exp: adminMeta.exp },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const userMeta = decodeJwtMeta(accessToken);
  return NextResponse.json(
    {
      authenticated: userMeta.valid,
      mode: userMeta.valid ? "user" : null,
      hasRefresh,
      sub: userMeta.sub,
      exp: userMeta.exp,
    },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
}

/**
 * R31 BFF Session Sync: persists access & refresh tokens exclusively into
 * `HttpOnly; SameSite=Lax` (`; Secure` on HTTPS/prod) server cookies so browser
 * scripts (and XSS payloads) can never read raw tokens from storage.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    accessToken?: unknown;
    refreshToken?: unknown;
  } | null;

  const accessToken = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
  const refreshToken = typeof body?.refreshToken === "string" ? body.refreshToken.trim() : "";

  if (!accessToken && !refreshToken) {
    return NextResponse.json({ ok: false, error: "accessToken or refreshToken is required" }, { status: 400 });
  }

  if (accessToken && !decodeJwtMeta(accessToken).valid) {
    return NextResponse.json({ ok: false, error: "Invalid accessToken format" }, { status: 400 });
  }

  const secure = isSecureRequest(req);
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "private, no-store" } });

  if (accessToken) {
    res.cookies.set(ACCESS_COOKIE, accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: ACCESS_MAX_AGE,
    });
  }

  if (refreshToken) {
    res.cookies.set(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: REFRESH_MAX_AGE,
    });
  }

  return res;
}

/**
 * R31 BFF Session Clear: expires all `HttpOnly` auth cookies on sign-out.
 */
export async function DELETE(req: NextRequest) {
  const secure = isSecureRequest(req);
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, ADMIN_COOKIE]) {
    res.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
  }
  return res;
}
