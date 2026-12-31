import { NextResponse } from "next/server";
import {
  isKeyEgressDisabled,
  verifyAuthenticatedApiRequest,
} from "@/lib/auth/verify-api-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await verifyAuthenticatedApiRequest(req);
  if (!auth.authenticated) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const disabledSwitch = isKeyEgressDisabled("speech");
  if (disabledSwitch) {
    return NextResponse.json(
      { ok: false, error: `Speech STT disabled by kill-switch (${disabledSwitch}).` },
      { status: 503 },
    );
  }
  const bridgeBase = (process.env.KEY_VOICE_BRIDGE_URL || "http://127.0.0.1:8091").replace(/\/+$/, "");
  const contentType = req.headers.get("content-type") || "audio/webm";
  const audio = await req.arrayBuffer();
  if (!audio || audio.byteLength < 100 || audio.byteLength > 15 * 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "Invalid audio clip" }, { status: 400 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const upstream = await fetch(`${bridgeBase}/stt`, {
      method: "POST",
      headers: { "Content-Type": contentType },
      signal: controller.signal,
      body: audio,
    });
    clearTimeout(timer);

    const data = (await upstream.json()) as Record<string, unknown>;
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    clearTimeout(timer);
    return NextResponse.json({ ok: false, error: "Local Whisper STT bridge offline" }, { status: 503 });
  }
}
