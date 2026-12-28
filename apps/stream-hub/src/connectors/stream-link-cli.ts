import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function resolveToken(dataDir: string): string | undefined {
  if (process.env.STREAM_HUB_TOKEN?.trim()) return process.env.STREAM_HUB_TOKEN.trim();
  if (process.env.STREAM_HUB_ADMIN_TOKEN?.trim()) return process.env.STREAM_HUB_ADMIN_TOKEN.trim();
  const tokensPath = path.join(dataDir, "tokens.json");
  if (!fs.existsSync(tokensPath)) return undefined;
  const parsed = JSON.parse(fs.readFileSync(tokensPath, "utf8")) as { adminToken?: string };
  return parsed.adminToken;
}

async function postEvent(
  hubUrl: string,
  token: string | undefined,
  event: Record<string, unknown>,
): Promise<void> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    await fetch(`${hubUrl}/v1/events`, {
      method: "POST",
      headers,
      body: JSON.stringify(event),
    });
  } catch (err) {
    process.stderr.write(
      `[stream-link] hub post warning: ${err instanceof Error ? err.message : String(err)}\n`,
    );
  }
}

function main(): void {
  const args = process.argv.slice(2);
  let name = "local-process";
  let hubUrl = (process.env.STREAM_HUB_URL?.trim() || "http://127.0.0.1:4310").replace(/\/+$/, "");
  let cmdIndex = args.indexOf("--");
  for (let i = 0; i < (cmdIndex >= 0 ? cmdIndex : args.length); i++) {
    if (args[i] === "--name" && args[i + 1]) {
      name = args[i + 1];
      i++;
    } else if (args[i] === "--hub" && args[i + 1]) {
      hubUrl = args[i + 1].replace(/\/+$/, "");
      i++;
    }
  }
  const cmdArgs = cmdIndex >= 0 ? args.slice(cmdIndex + 1) : [];
  if (cmdArgs.length === 0) {
    process.stderr.write(
      "Usage: node dist/src/connectors/stream-link-cli.js --name <app-name> -- <command> [args...]\n",
    );
    process.exit(2);
  }

  const dataDir =
    process.env.STREAM_HUB_DATA_DIR?.trim() ||
    path.join(os.homedir(), ".keyflow-stream-hub");
  const token = resolveToken(dataDir);
  const sourceId = `local:${name}`;

  const child = spawn(cmdArgs[0], cmdArgs.slice(1), {
    stdio: ["inherit", "pipe", "pipe"],
    shell: process.platform === "win32",
  });

  void postEvent(hubUrl, token, {
    sourceId,
    origin: "local",
    kind: "process",
    level: "info",
    channel: "lifecycle",
    summary: `Started: ${cmdArgs.join(" ")}`,
    tags: ["stream-link", name],
    payload: { command: cmdArgs, pid: child.pid },
  });

  const forward = (chunk: Buffer, isErr: boolean): void => {
    const text = chunk.toString("utf8");
    (isErr ? process.stderr : process.stdout).write(text);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines.slice(0, 20)) {
      void postEvent(hubUrl, token, {
        sourceId,
        origin: "local",
        kind: "log",
        level: isErr ? "error" : "info",
        channel: isErr ? "stderr" : "stdout",
        summary: line.slice(0, 480),
        tags: ["stream-link", name],
        payload: { line },
      });
    }
  };

  child.stdout?.on("data", (c: Buffer) => forward(c, false));
  child.stderr?.on("data", (c: Buffer) => forward(c, true));
  child.on("exit", (code) => {
    void postEvent(hubUrl, token, {
      sourceId,
      origin: "local",
      kind: "process",
      level: code === 0 ? "info" : "error",
      channel: "lifecycle",
      summary: `Exited with code ${code ?? "null"}`,
      tags: ["stream-link", name],
      payload: { exitCode: code },
    }).finally(() => process.exit(code ?? 0));
  });
}

main();
