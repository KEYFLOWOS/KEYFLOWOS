import { keyMeshBus } from "@/lib/key-mesh/server-mesh-bus";

export const dynamic = "force-dynamic";

/**
 * Bidirectional Server-Sent Events (SSE) stream for KEY-MESH.
 * Streams live Avatar, UI, Device, and Stimulus updates to every connected device.
 */
export async function GET(req: Request) {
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
        sharedState: keyMeshBus.getSharedState(),
        devices: keyMeshBus.listActiveDevices(),
      });

      const unsubscribe = keyMeshBus.subscribe((evt) => {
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
