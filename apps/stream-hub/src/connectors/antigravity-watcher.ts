import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FanoutBus } from "../fanout";
import { NormalizedEventInput, normalizeSingleEvent } from "../normalizers";
import { StreamStore } from "../store";

export interface AntigravityWatcherOptions {
  brainDir?: string;
  pollIntervalMs?: number;
  store: StreamStore;
  fanout: FanoutBus;
}

interface TranscriptLine {
  step_index?: number;
  source?: string;
  type?: string;
  status?: string;
  created_at?: string;
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  exit_code?: number;
  content?: unknown;
  tool_calls?: Array<{ name?: string; tool_name?: string }>;
}

export function parseAntigravityTranscriptLine(
  conversationId: string,
  rawLine: string,
): NormalizedEventInput | null {
  const trimmed = rawLine.trim();
  if (!trimmed) return null;
  let obj: TranscriptLine;
  try {
    obj = JSON.parse(trimmed) as TranscriptLine;
  } catch {
    return null;
  }

  const type = typeof obj.type === "string" ? obj.type : "step";
  const source = typeof obj.source === "string" ? obj.source : "agent";
  const toolNames = Array.isArray(obj.tool_calls)
    ? obj.tool_calls
        .map((t) => t?.name ?? t?.tool_name)
        .filter((n): n is string => typeof n === "string" && n.length > 0)
    : [];
  const hasErrorExit =
    typeof obj.exit_code === "number" && obj.exit_code !== 0;
  const isError =
    hasErrorExit ||
    (typeof obj.status === "string" && obj.status.toLowerCase().includes("error"));

  let snippet = "";
  if (typeof obj.content === "string") {
    snippet = obj.content.replace(/\s+/g, " ").trim().slice(0, 180);
  }
  const shortConv = conversationId.slice(0, 8);
  const summaryParts: string[] = [`[${shortConv}]`, `${source}/${type}`];
  if (toolNames.length > 0) {
    summaryParts.push(`tools: ${toolNames.join(", ")}`);
  }
  if (typeof obj.exit_code === "number") {
    summaryParts.push(`exit=${obj.exit_code}`);
  }
  if (snippet) {
    summaryParts.push(`— ${snippet}`);
  }

  const parsedTs =
    typeof obj.created_at === "string" ? Date.parse(obj.created_at) : Number.NaN;

  return normalizeSingleEvent({
    sourceId: "agent:antigravity",
    origin: "agent",
    kind: "agent",
    level: isError ? "error" : "info",
    channel: toolNames.length > 0 ? "tool_call" : type,
    summary: summaryParts.join(" ").slice(0, 500),
    ts: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
    correlationId: conversationId,
    tags: ["antigravity", source, type, ...toolNames.slice(0, 4)],
    agentMeta: {
      runId: conversationId,
      stepId:
        typeof obj.step_index === "number" ? String(obj.step_index) : undefined,
      toolName: toolNames[0],
      isError,
      model: typeof obj.model === "string" ? obj.model : undefined,
      tokenUsage:
        typeof obj.input_tokens === "number" || typeof obj.output_tokens === "number"
          ? {
              input: obj.input_tokens,
              output: obj.output_tokens,
              total:
                (obj.input_tokens ?? 0) + (obj.output_tokens ?? 0) || undefined,
            }
          : undefined,
    },
    payload: {
      conversationId,
      stepIndex: obj.step_index,
      source,
      type,
      status: obj.status,
      exitCode: obj.exit_code,
      tools: toolNames,
      snippet,
    },
  });
}

export class AntigravityWatcher {
  private readonly brainDir: string;
  private readonly pollIntervalMs: number;
  private readonly store: StreamStore;
  private readonly fanout: FanoutBus;
  private readonly offsets = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;
  private initialized = false;

  constructor(options: AntigravityWatcherOptions) {
    this.brainDir =
      options.brainDir?.trim() ||
      path.join(os.homedir(), ".gemini", "antigravity", "brain");
    this.pollIntervalMs = options.pollIntervalMs ?? 2000;
    this.store = options.store;
    this.fanout = options.fanout;
  }

  start(): void {
    this.scan();
    this.timer = setInterval(() => this.scan(), this.pollIntervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private scan(): void {
    if (!fs.existsSync(this.brainDir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(this.brainDir, { withFileTypes: true });
    } catch (err) {
      process.stderr.write(
        `[stream-hub/antigravity] readdir warning: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      return;
    }

    const now = Date.now();
    const activeCutoffMs = 24 * 60 * 60 * 1000;
    const files: Array<{ convId: string; filePath: string; size: number; mtimeMs: number }> = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const transcriptPath = path.join(
        this.brainDir,
        entry.name,
        ".system_generated",
        "logs",
        "transcript.jsonl",
      );
      if (!fs.existsSync(transcriptPath)) continue;
      try {
        const st = fs.statSync(transcriptPath);
        if (now - st.mtimeMs <= activeCutoffMs) {
          files.push({
            convId: entry.name,
            filePath: transcriptPath,
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
        }
      } catch (err) {
        process.stderr.write(
          `[stream-hub/antigravity] stat warning: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      }
    }

    files.sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (let idx = 0; idx < files.length; idx++) {
      const f = files[idx];
      const prevOffset = this.offsets.get(f.filePath);

      if (prevOffset === undefined) {
        if (!this.initialized && idx === 0 && f.size > 0) {
          // On initial boot, read just the tail of the most recently active chat.
          const tailStart = Math.max(0, f.size - 8192);
          this.readDelta(f.convId, f.filePath, tailStart, f.size, tailStart > 0);
        }
        this.offsets.set(f.filePath, f.size);
        continue;
      }

      if (f.size < prevOffset) {
        this.offsets.set(f.filePath, 0);
        this.readDelta(f.convId, f.filePath, 0, f.size, false);
        this.offsets.set(f.filePath, f.size);
      } else if (f.size > prevOffset) {
        this.readDelta(f.convId, f.filePath, prevOffset, f.size, false);
        this.offsets.set(f.filePath, f.size);
      }
    }

    this.initialized = true;
  }

  private readDelta(
    convId: string,
    filePath: string,
    start: number,
    end: number,
    skipFirstPartialLine: boolean,
  ): void {
    const length = Math.min(end - start, 256 * 1024);
    if (length <= 0) return;

    let chunkText = "";
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(length);
      fs.readSync(fd, buf, 0, length, start);
      chunkText = buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }

    let lines = chunkText.split(/\r?\n/);
    if (skipFirstPartialLine && lines.length > 1) {
      lines = lines.slice(1);
    }
    const events: NormalizedEventInput[] = [];
    for (const line of lines) {
      const parsed = parseAntigravityTranscriptLine(convId, line);
      if (parsed) events.push(parsed);
      if (events.length >= 25) break;
    }
    if (events.length > 0) {
      const persisted = this.store.appendEvents(events);
      this.fanout.publish(persisted);
    }
  }
}
