import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "This legacy stub endpoint has been removed. Use the authenticated backend API." },
    { status: 410 },
  );
}
