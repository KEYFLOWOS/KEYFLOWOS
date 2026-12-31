import { NextResponse } from "next/server";
import {
  authorizeFounderRequest,
  signFounderSessionToken,
  verifyFounderPasskey,
} from "@/lib/founder-chamber/founder-gate";

export const dynamic = "force-dynamic";

const FOUNDER_SESSION_COOKIE = "kf_founder_chamber";
const UNLOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const failedUnlockAttempts = new Map<string, number[]>();

function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  return fwd || realIp || "local";
}

function isRateLimited(key: string, now = Date.now()): boolean {
  const history = (failedUnlockAttempts.get(key) ?? []).filter((ts) => now - ts < UNLOCK_WINDOW_MS);
  if (history.length === 0) {
    failedUnlockAttempts.delete(key);
    return false;
  }
  failedUnlockAttempts.set(key, history);
  return history.length >= MAX_FAILED_ATTEMPTS;
}

function recordFailure(key: string, now = Date.now()): void {
  const history = (failedUnlockAttempts.get(key) ?? []).filter((ts) => now - ts < UNLOCK_WINDOW_MS);
  history.push(now);
  failedUnlockAttempts.set(key, history);
}

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ unlocked: false }, { status: 200 });
  }
  return NextResponse.json({ unlocked: true, via: auth.via }, { status: 200 });
}

export async function POST(req: Request) {
  const key = clientKey(req);
  if (isRateLimited(key)) {
    return NextResponse.json(
      { ok: false, error: "Too many failed unlock attempts. Try again later." },
      { status: 429 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as { passkey?: string };

  // Lock 1: Existing SUPER_ADMIN JWT in Authorization header / cookie
  const existingAuth = await authorizeFounderRequest(req);
  const valid =
    existingAuth.authorized ||
    (typeof body.passkey === "string" && verifyFounderPasskey(body.passkey));

  if (!valid) {
    recordFailure(key);
    return NextResponse.json(
      { ok: false, error: "Invalid Founder Chamber credentials." },
      { status: 403 },
    );
  }

  failedUnlockAttempts.delete(key);

  const token = signFounderSessionToken("founder");
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Founder Chamber key is not configured on this host." },
      { status: 503 },
    );
  }

  // R31: Persist signed Founder Chamber session strictly in an HttpOnly,
  // SameSite=Strict cookie (Secure on HTTPS/prod) while preserving the
  // ephemeral header token for active in-memory SSE streams.
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const isSecure =
    process.env.NODE_ENV === "production" ||
    proto === "https" ||
    req.url.startsWith("https://");

  const res = NextResponse.json(
    { ok: true, unlocked: true, sessionToken: token },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
  res.cookies.set(FOUNDER_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecure,
    path: "/",
    maxAge: 12 * 60 * 60,
  });
  return res;
}

export async function DELETE(req: Request) {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const isSecure =
    process.env.NODE_ENV === "production" ||
    proto === "https" ||
    req.url.startsWith("https://");
  const res = NextResponse.json(
    { ok: true, unlocked: false },
    { status: 200, headers: { "Cache-Control": "private, no-store" } },
  );
  res.cookies.set(FOUNDER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecure,
    path: "/",
    maxAge: 0,
  });
  return res;
}
