import { execFileSync } from "node:child_process";
import { resolveRepoRoot, resolveSafeRepoFile } from "./founder-gate";

/**
 * Wave W05 — Live Git Diff & Runtime Sidecar Telemetry Inspector
 *
 * Strictly read-only: executes `git` with argument arrays (zero shell interpolation)
 * and enforces the Founder Chamber path-traversal & secret jail via `resolveSafeRepoFile`.
 */

export interface ChamberSidecarProbe {
  id: string;
  label: string;
  url: string;
  online: boolean;
  latencyMs: number;
  detail: string;
}

export interface ChamberGitDiffReport {
  generatedAt: string;
  branch: string;
  headSha: string;
  dirtyFiles: Array<{ status: string; relPath: string }>;
  recentCommits: Array<{ sha: string; subject: string; date: string }>;
  selectedFile?: {
    relPath: string;
    hasDiff: boolean;
    diff: string;
    truncated: boolean;
  };
  sidecars: ChamberSidecarProbe[];
}

const MAX_DIFF_CHARS = 16_000;

function runGit(repoRoot: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 3500,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

async function probeUrl(id: string, label: string, url: string): Promise<ChamberSidecarProbe> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    const latencyMs = Date.now() - started;
    return {
      id,
      label,
      url,
      online: res.ok,
      latencyMs,
      detail: res.ok ? `HTTP ${res.status}` : `HTTP ${res.status}`,
    };
  } catch {
    return {
      id,
      label,
      url,
      online: false,
      latencyMs: Date.now() - started,
      detail: "Offline / unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeRuntimeSidecars(): Promise<ChamberSidecarProbe[]> {
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:3001").replace(/\/+$/, "");
  const computeBase = (process.env.COMPUTE_ENGINE_URL || "http://127.0.0.1:8090").replace(/\/+$/, "");
  const ollamaBase = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const lmStudioBase = (process.env.LM_STUDIO_BASE_URL || "http://127.0.0.1:1234").replace(/\/+$/, "");

  return Promise.all([
    probeUrl("nestjs-api", "NestJS Core API", `${apiBase}/healthz`),
    probeUrl("compute-engine", "OR-Tools / SimPy Compute Sidecar", `${computeBase}/health`),
    probeUrl("ollama", "Ollama Local LLM", `${ollamaBase}/api/tags`),
    probeUrl("lm-studio", "LM Studio / KeyMesh Local", `${lmStudioBase}/v1/models`),
  ]);
}

export async function buildChamberGitDiffReport(
  relPath?: string | null,
): Promise<ChamberGitDiffReport> {
  const repoRoot = resolveRepoRoot();
  const branch = runGit(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]) || "unknown";
  const headSha = runGit(repoRoot, ["rev-parse", "--short", "HEAD"]) || "unknown";

  const statusRaw = runGit(repoRoot, ["status", "--short"]);
  const dirtyFiles = statusRaw
    ? statusRaw
        .split(/\r?\n/)
        .filter(Boolean)
        .slice(0, 40)
        .map((line) => ({
          status: line.slice(0, 2).trim() || "M",
          relPath: line.slice(3).trim(),
        }))
    : [];

  const logRaw = runGit(repoRoot, ["log", "-n", "6", "--pretty=format:%h|%cs|%s"]);
  const recentCommits = logRaw
    ? logRaw
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [sha = "", date = "", ...rest] = line.split("|");
          return { sha, date, subject: rest.join("|") };
        })
    : [];

  let selectedFile: ChamberGitDiffReport["selectedFile"];
  if (relPath && relPath.trim()) {
    const safe = resolveSafeRepoFile(relPath.trim());
    if (safe.ok) {
      // Show working tree diff if modified, otherwise show diff vs HEAD~1
      let rawDiff = runGit(repoRoot, ["diff", "--", safe.relPath]);
      if (!rawDiff) {
        rawDiff = runGit(repoRoot, ["diff", "HEAD~1", "HEAD", "--", safe.relPath]);
      }
      const truncated = rawDiff.length > MAX_DIFF_CHARS;
      selectedFile = {
        relPath: safe.relPath,
        hasDiff: rawDiff.length > 0,
        diff: truncated ? `${rawDiff.slice(0, MAX_DIFF_CHARS)}\n... [truncated]` : rawDiff,
        truncated,
      };
    }
  }

  const sidecars = await probeRuntimeSidecars();

  return {
    generatedAt: new Date().toISOString(),
    branch,
    headSha,
    dirtyFiles,
    recentCommits,
    selectedFile,
    sidecars,
  };
}
