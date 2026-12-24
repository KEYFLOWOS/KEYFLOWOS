import { NextResponse } from "next/server";
import { FOUNDER_COOKIE_NAME } from "@/lib/founder-chamber/founder-gate";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true, unlocked: false }, { status: 200 });
  res.cookies.set(FOUNDER_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
