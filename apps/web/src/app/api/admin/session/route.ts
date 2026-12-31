import { NextRequest, NextResponse } from "next/server";
import { isAdminTokenUsable } from "@/lib/admin-session";

export const dynamic = "force-dynamic";

const ADMIN_COOKIE = "kf_admin_token";
const ADMIN_MAX_AGE = 60 * 60 * 24; // 24 hours

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (req.nextUrl.protocol === "https:") return true;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto === "https";
}

/**
 * R31 BFF Admin Session Route: validates an admin token (including cryptographic
 * HMAC-SHA256 verification when `ADMIN_JWT_SECRET` is configured) and stores it
 * strictly in an `HttpOnly; SameSite=Lax` (`; Secure` on HTTPS/prod) cookie.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { accessToken?: unknown } | null;
  const accessToken = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";

  if (!isAdminTokenUsable(accessToken)) {
    return NextResponse.json({ ok: false, error: "Invalid or expired admin token" }, { status: 400 });
  }

  const secure = isSecureRequest(req);
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  res.cookies.set(ADMIN_COOKIE, accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: ADMIN_MAX_AGE,
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  const secure = isSecureRequest(req);
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  res.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
  return res;
}
