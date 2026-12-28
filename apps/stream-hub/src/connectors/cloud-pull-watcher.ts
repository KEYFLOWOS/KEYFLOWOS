import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FanoutBus } from "../fanout";
import { normalizeSingleEvent } from "../normalizers";
import { StreamStore } from "../store";

export interface HttpPollerConfig {
  id: string;
  name: string;
  url: string;
  intervalSec: number;
  createdAt: string;
}

export interface CloudPullWatcherOptions {
  dataDir: string;
  store: StreamStore;
  fanout: FanoutBus;
  githubRepo?: string;
  githubIntervalMs?: number;
  enableGithub?: boolean;
}

interface GhPrRow {
  number: number;
  title: string;
  headRefName: string;
  mergeStateStatus?: string;
  updatedAt?: string;
}

interface GhRunRow {
  databaseId: number;
  name: string;
  status: string;
  conclusion: string | null;
  headBranch: string;
  updatedAt?: string;
}

export function classifyGhRunLevel(
  status: string,
  conclusion: string | null,
): "info" | "warn" | "error" {
  const c = (conclusion ?? "").toLowerCase();
  if (c === "failure" || c === "timed_out" || c === "startup_failure") {
    return "error";
  }
  if (c === "cancelled" || c === "action_required") {
    return "warn";
  }
  if (status.toLowerCase() === "in_progress" || status.toLowerCase() === "queued") {
    return "info";
  }
  return "info";
}

export class CloudPullWatcher {
  private readonly pollersFile: string;
  private readonly store: StreamStore;
  private readonly fanout: FanoutBus;
  private readonly githubRepo: string;
  private readonly githubIntervalMs: number;
  private readonly enableGithub: boolean;
  private pollers: HttpPollerConfig[] = [];
  private ghTimer: NodeJS.Timeout | undefined;
  private httpTimer: NodeJS.Timeout | undefined;
  private readonly seenPrSignatures = new Map<number, string>();
  private readonly seenRunSignatures = new Map<number, string>();
  private readonly lastPolledMs = new Map<string, number>();
  private readonly lastHttpStatus = new Map<string, string>();

  constructor(options: CloudPullWatcherOptions) {
    fs.mkdirSync(options.dataDir, { recursive: true });
    this.pollersFile = path.join(options.dataDir, "pollers.json");
    this.store = options.store;
    this.fanout = options.fanout;
    this.githubRepo =
      options.githubRepo?.trim() ||
      process.env.STREAM_HUB_GITHUB_REPO?.trim() ||
      "KEYFLOWOS/KEYFLOWOS";
    this.githubIntervalMs = options.githubIntervalMs ?? 60_000;
    this.enableGithub = options.enableGithub ?? true;
    this.pollers = this.loadPollers();
  }

  private loadPollers(): HttpPollerConfig[] {
    if (!fs.existsSync(this.pollersFile)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(this.pollersFile, "utf8"));
      return Array.isArray(parsed) ? (parsed as HttpPollerConfig[]) : [];
    } catch (err) {
      process.stderr.write(
        `[stream-hub/cloud] failed reading pollers.json: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      return [];
    }
  }

  private savePollers(): void {
    fs.writeFileSync(this.pollersFile, JSON.stringify(this.pollers, null, 2), "utf8");
  }

  listPollers(): HttpPollerConfig[] {
    return [...this.pollers];
  }

  addPoller(input: { name: string; url: string; intervalSec?: number }): HttpPollerConfig {
    const parsedUrl = new URL(input.url);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error("Poller URL must use http:// or https://");
    }
    const cleanName = input.name
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .slice(0, 64);
    if (!cleanName) {
      throw new Error("Poller requires a non-empty name");
    }
    const intervalSec = Math.min(Math.max(Number(input.intervalSec ?? 60), 15), 3600);
    const created: HttpPollerConfig = {
      id: crypto.randomUUID(),
      name: cleanName,
      url: parsedUrl.toString(),
      intervalSec,
      createdAt: new Date().toISOString(),
    };
    this.pollers.push(created);
    this.savePollers();
    void this.pollOneHttpTarget(created);
    return created;
  }

  removePoller(id: string): boolean {
    const before = this.pollers.length;
    this.pollers = this.pollers.filter((p) => p.id !== id);
    if (this.pollers.length !== before) {
      this.savePollers();
      this.lastPolledMs.delete(id);
      this.lastHttpStatus.delete(id);
      return true;
    }
    return false;
  }

  start(): void {
    if (this.enableGithub) {
      this.pollGithub();
      this.ghTimer = setInterval(() => this.pollGithub(), this.githubIntervalMs);
      this.ghTimer.unref();
    }
    this.httpTimer = setInterval(() => this.pollDueHttpTargets(), 5_000);
    this.httpTimer.unref();
    this.pollDueHttpTargets();
  }

  stop(): void {
    if (this.ghTimer) {
      clearInterval(this.ghTimer);
      this.ghTimer = undefined;
    }
    if (this.httpTimer) {
      clearInterval(this.httpTimer);
      this.httpTimer = undefined;
    }
  }

  private emit(input: Parameters<typeof normalizeSingleEvent>[0]): void {
    const evt = normalizeSingleEvent(input);
    const persisted = this.store.appendEvents([evt]);
    this.fanout.publish(persisted);
  }

  private pollGithub(): void {
    execFile(
      "gh",
      [
        "pr",
        "list",
        "--repo",
        this.githubRepo,
        "--limit",
        "8",
        "--json",
        "number,title,headRefName,mergeStateStatus,updatedAt",
      ],
      { timeout: 10_000 },
      (err, stdout) => {
        if (err || !stdout.trim()) return;
        try {
          const prs = JSON.parse(stdout) as GhPrRow[];
          for (const pr of prs.slice(0, 6)) {
            const sig = `${pr.mergeStateStatus ?? ""}|${pr.updatedAt ?? ""}`;
            if (this.seenPrSignatures.get(pr.number) === sig) continue;
            this.seenPrSignatures.set(pr.number, sig);
            this.emit({
              sourceId: "cloud:github:prs",
              origin: "cloud",
              kind: "feed",
              level: pr.mergeStateStatus === "DIRTY" ? "warn" : "info",
              channel: "github.pr",
              summary: `PR #${pr.number} [${pr.mergeStateStatus ?? "OPEN"}] ${pr.title} (${pr.headRefName})`,
              tags: ["github", "pr", pr.headRefName],
              payload: { repo: this.githubRepo, ...pr },
            });
          }
        } catch (parseErr) {
          process.stderr.write(
            `[stream-hub/cloud] gh pr parse error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}\n`,
          );
        }
      },
    );

    execFile(
      "gh",
      [
        "run",
        "list",
        "--repo",
        this.githubRepo,
        "--limit",
        "5",
        "--json",
        "databaseId,name,status,conclusion,headBranch,updatedAt",
      ],
      { timeout: 10_000 },
      (err, stdout) => {
        if (err || !stdout.trim()) return;
        try {
          const runs = JSON.parse(stdout) as GhRunRow[];
          for (const run of runs) {
            const sig = `${run.status}|${run.conclusion ?? ""}|${run.updatedAt ?? ""}`;
            if (this.seenRunSignatures.get(run.databaseId) === sig) continue;
            this.seenRunSignatures.set(run.databaseId, sig);
            const verdict = run.conclusion ?? run.status;
            this.emit({
              sourceId: "cloud:github:ci",
              origin: "cloud",
              kind: "feed",
              level: classifyGhRunLevel(run.status, run.conclusion),
              channel: "github.ci",
              summary: `CI [${verdict}] ${run.name} on ${run.headBranch}`,
              tags: ["github", "ci", run.headBranch],
              payload: { repo: this.githubRepo, ...run },
            });
          }
        } catch (parseErr) {
          process.stderr.write(
            `[stream-hub/cloud] gh run parse error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}\n`,
          );
        }
      },
    );
  }

  private pollDueHttpTargets(): void {
    const now = Date.now();
    for (const target of this.pollers) {
      const last = this.lastPolledMs.get(target.id) ?? 0;
      if (now - last >= target.intervalSec * 1000) {
        this.lastPolledMs.set(target.id, now);
        void this.pollOneHttpTarget(target);
      }
    }
  }

  private async pollOneHttpTarget(target: HttpPollerConfig): Promise<void> {
    const started = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(target.url, { signal: controller.signal });
      const latencyMs = Math.round(performance.now() - started);
      const statusSig = `${res.ok ? "ok" : "err"}:${res.status}`;
      const prev = this.lastHttpStatus.get(target.id);
      this.lastHttpStatus.set(target.id, statusSig);
      if (prev !== statusSig || !res.ok) {
        this.emit({
          sourceId: `cloud:http:${target.name}`,
          origin: "cloud",
          kind: "feed",
          level: res.ok ? "info" : "error",
          channel: "http.poll",
          summary: `${target.name}: HTTP ${res.status} (${latencyMs}ms)`,
          tags: ["cloud", "poll", target.name],
          payload: { url: target.url, statusCode: res.status, latencyMs },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unreachable";
      this.lastHttpStatus.set(target.id, `err:${msg}`);
      this.emit({
        sourceId: `cloud:http:${target.name}`,
        origin: "cloud",
        kind: "feed",
        level: "error",
        channel: "http.poll",
        summary: `${target.name}: unreachable (${msg})`,
        tags: ["cloud", "poll", target.name],
        payload: { url: target.url, error: msg },
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
