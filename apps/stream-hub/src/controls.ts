import { execFile } from "node:child_process";
import path from "node:path";
import { FanoutBus } from "./fanout";
import { normalizeSingleEvent } from "./normalizers";
import { StreamStore } from "./store";
import { probeLaptopVitals } from "./vitals";

export const ALLOWED_CONTROL_ACTIONS = [
  "refresh_vitals",
  "prune_events",
  "ollama_list",
  "start_livekit",
] as const;

export type ControlActionId = (typeof ALLOWED_CONTROL_ACTIONS)[number];

export interface ControlActionResult {
  ok: boolean;
  action: string;
  message: string;
  detail?: Record<string, unknown>;
}

export function isAllowedControlAction(value: unknown): value is ControlActionId {
  return (
    typeof value === "string" &&
    (ALLOWED_CONTROL_ACTIONS as readonly string[]).includes(value)
  );
}

function execFileAsync(
  file: string,
  args: string[],
  cwd: string,
  timeoutMs = 20_000,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { cwd, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
        return;
      }
      resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

export async function runControlAction(
  action: ControlActionId,
  deps: { store: StreamStore; fanout: FanoutBus; actor: string; repoRoot?: string },
): Promise<ControlActionResult> {
  const repoRoot = deps.repoRoot || path.resolve(__dirname, "..", "..", "..");

  const emitAudit = (level: "info" | "error", summary: string, payload: Record<string, unknown>) => {
    const evt = normalizeSingleEvent({
      sourceId: "local:stream-hub",
      origin: "local",
      kind: "process",
      level,
      channel: "control",
      summary,
      tags: ["control", action],
      payload: { actor: deps.actor, action, ...payload },
    });
    const persisted = deps.store.appendEvents([evt]);
    deps.fanout.publish(persisted);
  };

  if (action === "prune_events") {
    const removed = deps.store.prune();
    const message = `Pruned ${removed} expired/excess events`;
    emitAudit("info", `Control [${action}]: ${message}`, { removed });
    return { ok: true, action, message, detail: { removed } };
  }

  if (action === "refresh_vitals" || action === "ollama_list") {
    const vitals = await probeLaptopVitals();
    const okCount = vitals.services.filter((s) => s.ok).length;
    const message =
      action === "ollama_list"
        ? `Ollama models (${vitals.ollamaModels.length}): ${vitals.ollamaModels.join(", ") || "none"}`
        : `Vitals refreshed: ${okCount}/${vitals.services.length} services healthy`;
    emitAudit("info", `Control [${action}]: ${message}`, {
      ollamaModels: vitals.ollamaModels,
      services: vitals.services,
    });
    return { ok: true, action, message, detail: { vitals } };
  }

  if (action === "start_livekit") {
    try {
      const { stdout } = await execFileAsync(
        "docker",
        ["compose", "up", "-d", "livekit"],
        repoRoot,
        30_000,
      );
      deps.store.upsertSource({
        id: "media:livekit",
        name: "LiveKit Media Server",
        origin: "media",
        kind: "media",
        status: "online",
        tags: ["livekit", "webrtc", "audio", "video"],
        capabilities: { media: true },
        mediaRef: {
          protocol: "livekit",
          url: process.env.LIVEKIT_URL?.trim() || "ws://127.0.0.1:7880",
          room: "keyflow-main",
        },
      });
      const message = "LiveKit media server started on :7880";
      emitAudit("info", `Control [${action}]: ${message}`, { stdout });
      return { ok: true, action, message, detail: { stdout } };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Failed to start LiveKit";
      emitAudit("error", `Control [${action}] failed: ${errMsg}`, { error: errMsg });
      return { ok: false, action, message: errMsg };
    }
  }

  return { ok: false, action, message: "Unsupported action" };
}
