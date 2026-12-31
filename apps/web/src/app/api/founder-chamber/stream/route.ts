import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { organismEvolution } from "@/lib/founder-chamber/evolution-engine";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream closed
        }
      };

      // Send initial snapshot & recent pulses immediately
      const snapshots = organismEvolution.getSnapshots();
      send("hello", {
        connectedAt: new Date().toISOString(),
        latestSnapshot: snapshots[snapshots.length - 1] ?? null,
        recentPulses: organismEvolution.getRecentPulses().slice(-8),
      });

      const unsub = organismEvolution.subscribe((pulse) => {
        send("pulse", pulse);
      });

      const heartbeat = setInterval(() => {
        send("ping", { ts: new Date().toISOString() });
      }, 20_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsub();
      };
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
