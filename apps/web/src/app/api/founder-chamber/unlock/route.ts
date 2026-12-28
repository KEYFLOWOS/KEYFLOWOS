import { NextResponse } from "next/server";
import {
  authorizeFounderRequest,
  signFounderSessionToken,
  verifyFounderPasskey,
} from "@/lib/founder-chamber/founder-gate";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ unlocked: false }, { status: 200 });
  }
  return NextResponse.json({ unlocked: true, via: auth.via }, { status: 200 });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { passkey?: string };

  // Lock 1: Existing SUPER_ADMIN JWT in Authorization header
  const existingAuth = await authorizeFounderRequest(req);
  const valid =
    existingAuth.authorized ||
    (typeof body.passkey === "string" && verifyFounderPasskey(body.passkey));

  if (!valid) {
    return NextResponse.json(
      { ok: false, error: "Invalid Founder Chamber credentials." },
      { status: 403 },
    );
  }

  const token = signFounderSessionToken("founder");
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Founder Chamber key is not configured on this host." },
      { status: 503 },
    );
  }

  return NextResponse.json(
    { ok: true, unlocked: true, sessionToken: token },
    { status: 200 },
  );
}
