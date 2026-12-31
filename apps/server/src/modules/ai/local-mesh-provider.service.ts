import os from 'node:os';
import { Injectable } from '@nestjs/common';

export interface LocalMeshRuntimeProbe {
  id: 'ollama' | 'lmstudio';
  endpoint: string;
  online: boolean;
  models: string[];
  latencyMs: number | null;
}

export interface LocalMeshChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LocalMeshChatResult {
  ok: true;
  provider: 'ollama' | 'lmstudio';
  model: string;
  content: string;
  latencyMs: number;
  costUsd: 0;
}

export interface LocalMeshChatUnavailable {
  ok: false;
  reason: string;
}

/**
 * NestJS Backend Local-AI Mesh Provider (`MESH-03` Server Bridge).
 *
 * Allows KEYFLOWOS backend services to opt into free, private local laptop/workstation
 * models (Ollama on :11434 or LM Studio / KeyMesh on :1234) with built-in RAM/thermal
 * shedding and zero external API cost.
 */
@Injectable()
export class LocalMeshProviderService {
  private readonly ollamaUrl: string;
  private readonly lmStudioUrl: string;

  constructor() {
    this.ollamaUrl = process.env.KEYFLOW_OLLAMA_URL || 'http://127.0.0.1:11434';
    this.lmStudioUrl = process.env.KEYFLOW_LMSTUDIO_URL || 'http://127.0.0.1:1234';
  }

  getHostMemoryHealth(): { freeRamGB: number; totalRamGB: number; ramUsedPct: number; healthy: boolean } {
    const totalRamGB = Number((os.totalmem() / 1024 ** 3).toFixed(1));
    const freeRamGB = Number((os.freemem() / 1024 ** 3).toFixed(1));
    const ramUsedPct = totalRamGB > 0 ? Math.round(((totalRamGB - freeRamGB) / totalRamGB) * 100) : 0;
    return {
      freeRamGB,
      totalRamGB,
      ramUsedPct,
      healthy: ramUsedPct < 96 && freeRamGB >= 1.2,
    };
  }

  async probeLocalRuntimes(fetchImpl: typeof fetch = fetch): Promise<LocalMeshRuntimeProbe[]> {
    const probeOne = async (
      id: 'ollama' | 'lmstudio',
      endpoint: string,
      path: string,
      extract: (json: Record<string, unknown>) => string[],
    ): Promise<LocalMeshRuntimeProbe> => {
      const t0 = Date.now();
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 700);
        const res = await fetchImpl(`${endpoint}${path}`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return { id, endpoint, online: false, models: [], latencyMs: null };
        const json = (await res.json()) as Record<string, unknown>;
        return {
          id,
          endpoint,
          online: true,
          models: extract(json),
          latencyMs: Date.now() - t0,
        };
      } catch {
        return { id, endpoint, online: false, models: [], latencyMs: null };
      }
    };

    return Promise.all([
      probeOne('ollama', this.ollamaUrl, '/api/tags', (j) =>
        Array.isArray(j.models)
          ? (j.models as Array<{ name?: string }>).map((m) => m.name || '').filter(Boolean)
          : [],
      ),
      probeOne('lmstudio', this.lmStudioUrl, '/v1/models', (j) =>
        Array.isArray(j.data)
          ? (j.data as Array<{ id?: string }>).map((m) => m.id || '').filter(Boolean)
          : [],
      ),
    ]);
  }

  async chatLocal(
    messages: LocalMeshChatMessage[],
    opts?: { preferredModel?: string; timeoutMs?: number; fetchImpl?: typeof fetch },
  ): Promise<LocalMeshChatResult | LocalMeshChatUnavailable> {
    const fetchImpl = opts?.fetchImpl ?? fetch;
    const mem = this.getHostMemoryHealth();
    if (!mem.healthy) {
      return {
        ok: false,
        reason: `Host RAM protection active (${mem.ramUsedPct}% used, ${mem.freeRamGB}GB free).`,
      };
    }

    const runtimes = await this.probeLocalRuntimes(fetchImpl);
    const ollama = runtimes.find((r) => r.id === 'ollama' && r.online && r.models.length > 0);
    const lmstudio = runtimes.find((r) => r.id === 'lmstudio' && r.online && r.models.length > 0);
    const target = ollama ?? lmstudio;
    if (!target) {
      return { ok: false, reason: 'No local AI runtime (Ollama or LM Studio) online.' };
    }

    const model =
      opts?.preferredModel && target.models.includes(opts.preferredModel)
        ? opts.preferredModel
        : target.models[0];

    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 20_000);

    try {
      if (target.id === 'ollama') {
        const res = await fetchImpl(`${target.endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ model, stream: false, messages }),
        });
        clearTimeout(timer);
        if (!res.ok) return { ok: false, reason: `Ollama returned HTTP ${res.status}.` };
        const data = (await res.json()) as { message?: { content?: string } };
        const content = data?.message?.content?.trim();
        if (!content) return { ok: false, reason: 'Ollama returned empty response.' };
        return { ok: true, provider: 'ollama', model, content, latencyMs: Date.now() - t0, costUsd: 0 };
      }

      const res = await fetchImpl(`${target.endpoint}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ model, messages, temperature: 0.4 }),
      });
      clearTimeout(timer);
      if (!res.ok) return { ok: false, reason: `LM Studio returned HTTP ${res.status}.` };
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) return { ok: false, reason: 'LM Studio returned empty response.' };
      return { ok: true, provider: 'lmstudio', model, content, latencyMs: Date.now() - t0, costUsd: 0 };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        reason: err instanceof Error ? err.message : 'Local AI request failed.',
      };
    }
  }
}
