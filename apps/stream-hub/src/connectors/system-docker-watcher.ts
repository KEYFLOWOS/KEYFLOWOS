import { ChildProcess, execFile, spawn } from "node:child_process";
import os from "node:os";
import { FanoutBus } from "../fanout";
import { normalizeSingleEvent } from "../normalizers";
import { StreamStore } from "../store";
import { StreamLevel } from "../types";
import { probeLaptopVitals } from "../vitals";

export interface SystemDockerWatcherOptions {
  store: StreamStore;
  fanout: FanoutBus;
  vitalsIntervalMs?: number;
  enableDocker?: boolean;
}

function inferLogLevel(line: string, isStderr: boolean): StreamLevel {
  const lower = line.toLowerCase();
  if (lower.includes("fatal") || lower.includes("panic")) return "fatal";
  if (lower.includes("error") || lower.includes("exception") || lower.includes("fail")) {
    return "error";
  }
  if (lower.includes("warn")) return "warn";
  return isStderr ? "warn" : "info";
}

export class SystemDockerWatcher {
  private readonly store: StreamStore;
  private readonly fanout: FanoutBus;
  private readonly vitalsIntervalMs: number;
  private readonly enableDocker: boolean;
  private vitalsTimer: NodeJS.Timeout | undefined;
  private dockerDiscoveryTimer: NodeJS.Timeout | undefined;
  private readonly dockerChildren = new Map<string, ChildProcess>();
  private readonly lastServiceState = new Map<string, boolean>();
  private lastOllamaSignature = "";
  private lastHeartbeatMs = 0;

  constructor(options: SystemDockerWatcherOptions) {
    this.store = options.store;
    this.fanout = options.fanout;
    this.vitalsIntervalMs = options.vitalsIntervalMs ?? 15_000;
    this.enableDocker = options.enableDocker ?? true;
  }

  start(): void {
    void this.pollVitals();
    this.vitalsTimer = setInterval(() => {
      void this.pollVitals();
    }, this.vitalsIntervalMs);
    this.vitalsTimer.unref();

    if (this.enableDocker) {
      this.discoverDockerContainers();
      this.dockerDiscoveryTimer = setInterval(
        () => this.discoverDockerContainers(),
        30_000,
      );
      this.dockerDiscoveryTimer.unref();
    }
  }

  stop(): void {
    if (this.vitalsTimer) {
      clearInterval(this.vitalsTimer);
      this.vitalsTimer = undefined;
    }
    if (this.dockerDiscoveryTimer) {
      clearInterval(this.dockerDiscoveryTimer);
      this.dockerDiscoveryTimer = undefined;
    }
    for (const child of this.dockerChildren.values()) {
      child.kill();
    }
    this.dockerChildren.clear();
  }

  private emit(input: Parameters<typeof normalizeSingleEvent>[0]): void {
    const evt = normalizeSingleEvent(input);
    const persisted = this.store.appendEvents([evt]);
    this.fanout.publish(persisted);
  }

  private async pollVitals(): Promise<void> {
    const vitals = await probeLaptopVitals();
    const now = Date.now();

    for (const svc of vitals.services) {
      const prev = this.lastServiceState.get(svc.id);
      if (prev === undefined || prev !== svc.ok) {
        this.lastServiceState.set(svc.id, svc.ok);
        this.emit({
          sourceId: `local:${svc.id}`,
          origin: "local",
          kind: "process",
          level: svc.ok ? "info" : "error",
          channel: "health",
          summary: svc.ok
            ? `${svc.name} online (${svc.latencyMs}ms${svc.detail ? ` · ${svc.detail}` : ""})`
            : `${svc.name} offline (${svc.detail ?? "unreachable"})`,
          tags: ["vitals", svc.id],
          payload: { ...svc },
        });
      }
    }

    const ollamaSig = vitals.ollamaModels.join(",");
    if (ollamaSig !== this.lastOllamaSignature) {
      this.lastOllamaSignature = ollamaSig;
      this.emit({
        sourceId: "local:ollama",
        origin: "local",
        kind: "process",
        level: "info",
        channel: "models",
        summary:
          vitals.ollamaModels.length > 0
            ? `Ollama models live: ${vitals.ollamaModels.join(", ")}`
            : "Ollama has no installed models",
        tags: ["ollama", "local-ai"],
        payload: { models: vitals.ollamaModels },
      });
    }

    if (now - this.lastHeartbeatMs >= 60_000) {
      this.lastHeartbeatMs = now;
      const freeMb = Math.round(os.freemem() / (1024 * 1024));
      const totalMb = Math.round(os.totalmem() / (1024 * 1024));
      const upCount = vitals.services.filter((s) => s.ok).length;
      this.emit({
        sourceId: "local:system",
        origin: "local",
        kind: "process",
        level: upCount === vitals.services.length ? "info" : "warn",
        channel: "heartbeat",
        summary: `Host ${vitals.host}: ${upCount}/${vitals.services.length} services healthy · RAM ${totalMb - freeMb}/${totalMb} MB`,
        tags: ["system", "heartbeat"],
        payload: {
          host: vitals.host,
          freeMb,
          totalMb,
          healthyServices: upCount,
          totalServices: vitals.services.length,
        },
      });
    }
  }

  private discoverDockerContainers(): void {
    execFile(
      "docker",
      ["ps", "--format", "{{.Names}}"],
      { timeout: 4000 },
      (err, stdout) => {
        if (err) return;
        const names = stdout
          .split(/\r?\n/)
          .map((n) => n.trim())
          .filter((n) => n.length > 0);
        for (const name of names) {
          if (!this.dockerChildren.has(name)) {
            this.attachDockerLogs(name);
          }
        }
      },
    );
  }

  private attachDockerLogs(containerName: string): void {
    const child = spawn(
      "docker",
      ["logs", "--follow", "--tail", "5", containerName],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    this.dockerChildren.set(containerName, child);

    const handleChunk = (chunk: Buffer, isStderr: boolean): void => {
      const lines = chunk
        .toString("utf8")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      for (const line of lines.slice(0, 15)) {
        this.emit({
          sourceId: `local:docker:${containerName}`,
          origin: "local",
          kind: "log",
          level: inferLogLevel(line, isStderr),
          channel: isStderr ? "stderr" : "stdout",
          summary: line.slice(0, 480),
          tags: ["docker", containerName],
          payload: { container: containerName, stream: isStderr ? "stderr" : "stdout", line },
        });
      }
    };

    child.stdout?.on("data", (c: Buffer) => handleChunk(c, false));
    child.stderr?.on("data", (c: Buffer) => handleChunk(c, true));
    child.on("exit", () => {
      this.dockerChildren.delete(containerName);
    });
    child.on("error", () => {
      this.dockerChildren.delete(containerName);
    });
  }
}
