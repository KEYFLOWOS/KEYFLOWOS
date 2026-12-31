import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { getKeyMeshBus, resolveKeyMeshNamespace } from "@/lib/key-mesh/server-mesh-bus";

export const dynamic = "force-dynamic";

/**
 * Bidirectional Server-Sent Events (SSE) stream for KEY-MESH.
 * Streams live Avatar, UI, Device, and Stimulus updates to authorized Founder devices only.
 */
export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "KEY-MESH authorization required." }, { status: 403 });
  }
  const meshBus = getKeyMeshBus(resolveKeyMeshNamespace(req, auth.via));
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          // Stream already closed
        }
      };

      // Send initial snapshot immediately upon connect
      send("snapshot", {
        sharedState: meshBus.getSharedState(),
        devices: meshBus.listActiveDevices(),
      });

      const unsubscribe = meshBus.subscribe((evt) => {
        send("mesh", evt);
      });

      const keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(keepAlive);
        }
      }, 25_000);

      req.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
