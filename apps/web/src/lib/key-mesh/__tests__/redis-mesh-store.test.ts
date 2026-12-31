import { describe, it, expect } from "vitest";
import net from "node:net";
import {
  decodeRespReply,
  encodeRespCommand,
  parseRedisUrl,
  RedisMeshStore,
  MESH_STREAM_MAXLEN,
} from "../redis-mesh-store";
import { KeyMeshBusSingleton } from "../server-mesh-bus";

/** Minimal in-process RESP2 server for deterministic TCP Redis Streams/Snapshot tests. */
function startMockRedisServer(expectedPassword: string) {
  const receivedCommands: string[][] = [];
  const kv = new Map<string, string>();
  const streams = new Map<string, Array<Record<string, string>>>();
  const published: Array<{ channel: string; payload: string }> = [];

  const server = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    let authed = !expectedPassword;

    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (true) {
        const decoded = decodeRespReply(buf, 0);
        if (!decoded || !Array.isArray(decoded.value)) break;
        buf = buf.subarray(decoded.nextOffset);
        const args = decoded.value.map((v) => String(v ?? ""));
        receivedCommands.push(args);
        const cmd = args[0]?.toUpperCase();

        if (cmd === "AUTH") {
          const pw = args.length === 3 ? args[2] : args[1];
          if (pw === expectedPassword) {
            authed = true;
            socket.write("+OK\r\n");
          } else {
            socket.write("-WRONGPASS invalid password\r\n");
          }
          continue;
        }
        if (!authed) {
          socket.write("-NOAUTH Authentication required.\r\n");
          continue;
        }
        if (cmd === "SET") {
          kv.set(args[1], args[2]);
          socket.write("+OK\r\n");
        } else if (cmd === "GET") {
          const val = kv.get(args[1]);
          if (val === undefined) socket.write("$-1\r\n");
          else socket.write(`$${Buffer.byteLength(val)}\r\n${val}\r\n`);
        } else if (cmd === "XADD") {
          const key = args[1];
          const entry: Record<string, string> = {};
          const starIdx = args.indexOf("*");
          for (let i = starIdx + 1; i + 1 < args.length; i += 2) {
            entry[args[i]] = args[i + 1];
          }
          const list = streams.get(key) ?? [];
          list.push(entry);
          streams.set(key, list);
          const id = `${Date.now()}-${list.length}`;
          socket.write(`$${id.length}\r\n${id}\r\n`);
        } else if (cmd === "EXPIRE") {
          socket.write(":1\r\n");
        } else if (cmd === "PUBLISH") {
          published.push({ channel: args[1], payload: args[2] });
          socket.write(":1\r\n");
        } else {
          socket.write("+OK\r\n");
        }
      }
    });
  });

  return new Promise<{
    url: string;
    receivedCommands: string[][];
    kv: Map<string, string>;
    streams: Map<string, Array<Record<string, string>>>;
    published: Array<{ channel: string; payload: string }>;
    close: () => Promise<void>;
  }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        url: `redis://:${encodeURIComponent(expectedPassword)}@127.0.0.1:${addr.port}`,
        receivedCommands,
        kv,
        streams,
        published,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

describe("Wave 7D — Zero-Dep Redis Streams + Snapshot + Pub/Sub KEY-MESH Store", () => {
  it("parses redis:// and rediss:// URLs with credentials and rejects non-redis protocols", () => {
    const parsed = parseRedisUrl("redis://:s3cr3t@redis.internal:6380/2");
    expect(parsed).toEqual({
      host: "redis.internal",
      port: 6380,
      username: null,
      password: "s3cr3t",
      useTls: false,
      db: 2,
    });
    expect(parseRedisUrl("http://localhost:6379")).toBeNull();
    expect(parseRedisUrl("")).toBeNull();
  });

  it("encodes and decodes RESP2 frames cleanly including bulk strings, integers, arrays, and errors", () => {
    const wire = encodeRespCommand(["SET", "k1", "hello"]);
    const decoded = decodeRespReply(wire);
    expect(decoded?.value).toEqual(["SET", "k1", "hello"]);
    expect(decodeRespReply(Buffer.from(":42\r\n"))?.value).toBe(42);
    expect(decodeRespReply(Buffer.from("$-1\r\n"))?.value).toBeNull();
    expect(decodeRespReply(Buffer.from("-NOAUTH err\r\n"))?.isError).toBe(true);
  });

  it("authenticates via AUTH, writes bounded XADD MAXLEN ~ 500 stream entries, publishes Pub/Sub, and round-trips state", async () => {
    const mock = await startMockRedisServer("mesh-secret-99");
    try {
      const store = new RedisMeshStore(mock.url, "tenant_alpha");
      await store.saveState({ version: 1, updatedAt: "2026-12-31T00:00:00.000Z", avatar: { accent: "#ff0" } });
      const loaded = await store.loadState<{ version: number; avatar: { accent: string } }>();
      expect(loaded?.avatar.accent).toBe("#ff0");

      const streamId = await store.appendAndPublishEvent({
        id: "evt-1",
        type: "avatar-sync",
        sourceDeviceId: "dev-1",
        timestamp: "2026-12-31T00:00:01.000Z",
        payload: { accent: "#ff0" },
      });
      expect(streamId).toMatch(/^\d+-1$/);

      const xaddCmd = mock.receivedCommands.find((c) => c[0] === "XADD");
      expect(xaddCmd).toBeDefined();
      expect(xaddCmd?.slice(1, 6)).toEqual([
        "kf:mesh:tenant_alpha:events:v1",
        "MAXLEN",
        "~",
        String(MESH_STREAM_MAXLEN),
        "*",
      ]);
      expect(mock.published).toHaveLength(1);
      expect(mock.published[0]?.channel).toBe("kf:mesh:tenant_alpha:pubsub:v1");

      // KeyMeshBusSingleton integrates Redis Streams seamlessly and hydrates across instances
      const busA = new KeyMeshBusSingleton("tenant_beta", mock.url);
      expect(busA.getBackingMode()).toBe("redis-streams");
      busA.syncState({ sourceDeviceId: "laptop-1", ui: { density: "compact" } as never });
      await new Promise((r) => setTimeout(r, 50));

      const busB = new KeyMeshBusSingleton("tenant_beta", mock.url);
      const hydrated = await busB.hydrateFromRedis();
      expect(hydrated).toBe(true);
      expect((busB.getSharedState().ui as { density?: string } | null)?.density).toBe("compact");
    } finally {
      await mock.close();
    }
  });

  it("rejects wrong Redis password (fail-closed AUTH negative control)", async () => {
    const mock = await startMockRedisServer("correct-password");
    try {
      const badUrl = mock.url.replace("correct-password", "wrong-password");
      const store = new RedisMeshStore(badUrl, "tenant_sec");
      await expect(store.loadState()).rejects.toThrow(/WRONGPASS/);
    } finally {
      await mock.close();
    }
  });
});
