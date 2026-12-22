import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "This legacy AI suggest endpoint has been removed. Use the authenticated KEY backend API." },
    { status: 410 },
  );
}
