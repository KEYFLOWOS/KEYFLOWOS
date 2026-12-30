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
      { ok: false, error: `Speech TTS disabled by kill-switch (${disabledSwitch}).` },
      { status: 503 },
    );
  }
  let body: { text?: unknown; voice?: unknown; rate?: unknown };
  try {
    body = (await req.json()) as { text?: unknown; voice?: unknown; rate?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, 1000) : "";
  if (!text) {
    return NextResponse.json({ ok: false, error: "Text is required" }, { status: 400 });
  }

  const bridgeBase = (process.env.KEY_VOICE_BRIDGE_URL || "http://127.0.0.1:8091").replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const upstream = await fetch(`${bridgeBase}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice: typeof body.voice === "string" ? body.voice : undefined,
        rate: typeof body.rate === "string" ? body.rate : undefined,
      }),
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      return NextResponse.json({ ok: false, error: `Voice bridge HTTP ${upstream.status}` }, { status: 502 });
    }

    const audio = await upstream.arrayBuffer();
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Voice-Engine": upstream.headers.get("X-Voice-Engine") || "edge-tts",
        "X-Latency-Ms": upstream.headers.get("X-Latency-Ms") || "0",
      },
    });
  } catch {
    clearTimeout(timer);
    return NextResponse.json({ ok: false, error: "Local neural TTS bridge offline" }, { status: 503 });
  }
}
