import os from "node:os";
import { LaptopVitals, ServiceProbeStatus } from "./types";

interface ProbeTarget {
  id: string;
  name: string;
  url: string;
}

const DEFAULT_TARGETS: ReadonlyArray<ProbeTarget> = [
  { id: "keyflow-api", name: "KEYFLOWOS API", url: "http://127.0.0.1:3001/healthz" },
  { id: "keyflow-web", name: "KEYFLOWOS Web", url: "http://127.0.0.1:5000/" },
  { id: "ollama", name: "Local Ollama ($0)", url: "http://127.0.0.1:11434/api/tags" },
];

async function probeTarget(target: ProbeTarget, timeoutMs = 1500): Promise<{
  status: ServiceProbeStatus;
  ollamaModels: string[];
}> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const ollamaModels: string[] = [];

  try {
    const res = await fetch(target.url, { signal: controller.signal });
    const latencyMs = Math.round(performance.now() - started);
    let detail: string | undefined;

    if (target.id === "ollama" && res.ok) {
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      if (Array.isArray(data.models)) {
        for (const m of data.models) {
          if (typeof m.name === "string" && m.name.trim()) {
            ollamaModels.push(m.name.trim());
          }
        }
      }
      detail = ollamaModels.length > 0 ? ollamaModels.join(", ") : "no models";
    } else if (target.id === "keyflow-api" && res.ok) {
      const data = (await res.json()) as { commit?: string; nodeVersion?: string };
      detail = [data.commit, data.nodeVersion].filter(Boolean).join(" · ") || "ok";
    }

    return {
      status: {
        id: target.id,
        name: target.name,
        url: target.url,
        ok: res.status >= 200 && res.status < 400,
        statusCode: res.status,
        latencyMs,
        detail,
      },
      ollamaModels,
    };
  } catch (err) {
    return {
      status: {
        id: target.id,
        name: target.name,
        url: target.url,
        ok: false,
        latencyMs: Math.round(performance.now() - started),
        detail: err instanceof Error ? err.message : "unreachable",
      },
      ollamaModels,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeLaptopVitals(): Promise<LaptopVitals> {
  const results = await Promise.all(DEFAULT_TARGETS.map((t) => probeTarget(t)));
  const services = results.map((r) => r.status);
  const ollamaModels = results.flatMap((r) => r.ollamaModels);
  return {
    checkedAt: new Date().toISOString(),
    host: os.hostname(),
    uptimeSec: Math.round(process.uptime()),
    services,
    ollamaModels,
  };
}
