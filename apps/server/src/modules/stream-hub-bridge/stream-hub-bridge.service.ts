import { Injectable, Logger } from '@nestjs/common';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keyDisabled } from '../../core/config/env';
import type {
  LaptopVitals,
  StreamEvent,
  StreamHubHealth,
  StreamSource,
} from '@keyflow/shared';

export interface BridgeResult<T> {
  available: boolean;
  hubUrl: string;
  data?: T;
  reason?: string;
}

export interface AskStreamsResult {
  available: boolean;
  answer: string;
  model: string;
  costUsd: number;
  latencyMs: number;
  sourceCount: number;
  eventCount: number;
  reason?: string;
}

@Injectable()
export class StreamHubBridgeService {
  private readonly logger = new Logger(StreamHubBridgeService.name);
  private readonly hubUrl: string;
  private readonly dataDir: string;

  constructor() {
    this.hubUrl = (
      process.env.STREAM_HUB_URL?.trim() || 'http://127.0.0.1:4310'
    ).replace(/\/+$/, '');
    this.dataDir =
      process.env.STREAM_HUB_DATA_DIR?.trim() ||
      path.join(os.homedir(), '.keyflow-stream-hub');
  }

  private resolveAdminToken(): string | undefined {
    const envToken = process.env.STREAM_HUB_ADMIN_TOKEN?.trim();
    if (envToken) return envToken;
    const tokensPath = path.join(this.dataDir, 'tokens.json');
    if (!fs.existsSync(tokensPath)) return undefined;
    try {
      const parsed = JSON.parse(fs.readFileSync(tokensPath, 'utf8')) as {
        adminToken?: unknown;
      };
      return typeof parsed.adminToken === 'string' && parsed.adminToken.trim()
        ? parsed.adminToken.trim()
        : undefined;
    } catch (err) {
      this.logger.warn(
        `Failed reading local Stream Hub token file: ${err instanceof Error ? err.message : String(err)}`,
      );
      return undefined;
    }
  }

  private async getJson<T>(
    pathname: string,
    requiresAuth: boolean,
  ): Promise<BridgeResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (requiresAuth) {
        const token = this.resolveAdminToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      const res = await fetch(`${this.hubUrl}${pathname}`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          available: false,
          hubUrl: this.hubUrl,
          reason: `Hub responded with HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as T;
      return { available: true, hubUrl: this.hubUrl, data };
    } catch (err) {
      return {
        available: false,
        hubUrl: this.hubUrl,
        reason: err instanceof Error ? err.message : 'Stream Hub unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getStatus(): Promise<BridgeResult<StreamHubHealth>> {
    return this.getJson<StreamHubHealth>('/healthz', false);
  }

  async getVitals(): Promise<BridgeResult<LaptopVitals>> {
    return this.getJson<LaptopVitals>('/v1/vitals', true);
  }

  async getSources(): Promise<BridgeResult<{ sources: StreamSource[] }>> {
    return this.getJson<{ sources: StreamSource[] }>('/v1/sources', true);
  }

  async getEvents(params: {
    sourceId?: string;
    origin?: string;
    level?: string;
    q?: string;
    limit?: string;
  }): Promise<BridgeResult<{ events: StreamEvent[]; lastSeq: number }>> {
    const qs = new URLSearchParams();
    if (params.sourceId) qs.set('sourceId', params.sourceId);
    if (params.origin) qs.set('origin', params.origin);
    if (params.level) qs.set('level', params.level);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', params.limit);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.getJson<{ events: StreamEvent[]; lastSeq: number }>(
      `/v1/events${suffix}`,
      true,
    );
  }

  private async pickLocalOllamaModel(ollamaBaseUrl: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`${ollamaBaseUrl}/api/tags`, {
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const names = (data.models ?? [])
        .map((m) => (typeof m.name === 'string' ? m.name.trim() : ''))
        .filter((n) => n.length > 0);
      if (names.length === 0) return null;
      const preferred =
        process.env.OLLAMA_DEFAULT_MODEL?.trim() ||
        names.find((n) => n.startsWith('qwen2.5:') && !n.includes('coder')) ||
        names.find((n) => n.startsWith('llama3.1:')) ||
        names[0];
      return preferred ?? names[0];
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async askLocalKeyAboutStreams(input: {
    question: string;
    sourceId?: string;
    level?: string;
  }): Promise<AskStreamsResult> {
    const started = performance.now();
    if (keyDisabled()) {
      return {
        available: false,
        answer: '',
        model: 'disabled',
        costUsd: 0,
        latencyMs: 0,
        sourceCount: 0,
        eventCount: 0,
        reason: 'KEY_DISABLED is active',
      };
    }
    const question = input.question.trim();
    if (!question) {
      return {
        available: false,
        answer: '',
        model: 'none',
        costUsd: 0,
        latencyMs: 0,
        sourceCount: 0,
        eventCount: 0,
        reason: 'Question cannot be empty',
      };
    }

    const [vitalsRes, sourcesRes, eventsRes] = await Promise.all([
      this.getVitals(),
      this.getSources(),
      this.getEvents({
        sourceId: input.sourceId,
        level: input.level,
        limit: '40',
      }),
    ]);

    const sources = sourcesRes.data?.sources ?? [];
    const rawEvents = eventsRes.data?.events ?? [];
    const events = rawEvents
      .filter((e) => !e.summary.includes('GET /health HTTP/1.1" 200'))
      .slice(-12);

    const ollamaBaseUrl = (
      process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434'
    ).replace(/\/+$/, '');
    const model = await this.pickLocalOllamaModel(ollamaBaseUrl);
    if (!model) {
      return {
        available: false,
        answer: '',
        model: 'none',
        costUsd: 0,
        latencyMs: Math.round(performance.now() - started),
        sourceCount: sources.length,
        eventCount: events.length,
        reason: `Local Ollama not reachable at ${ollamaBaseUrl}`,
      };
    }

    const contextLines: string[] = [];
    if (vitalsRes.data) {
      contextLines.push(
        `Laptop (${vitalsRes.data.host}) Services: ` +
          vitalsRes.data.services
            .map((s) => `${s.name}=${s.ok ? `OK(${s.latencyMs}ms)` : 'OFFLINE'}`)
            .join(', '),
      );
      contextLines.push(
        `Installed Ollama Models: ${vitalsRes.data.ollamaModels.join(', ') || 'none'}`,
      );
    }
    contextLines.push(
      `Linked Sources (${sources.length}): ` +
        sources.map((s) => `${s.id}[${s.status},${s.eventCount}]`).join(', '),
    );
    contextLines.push('Recent Stream Events:');
    for (const e of events) {
      contextLines.push(
        `#${e.seq} [${e.sourceId}] (${e.level}) ${e.summary.slice(0, 220)}`,
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const chatRes = await fetch(`${ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          keep_alive: '30m',
          options: { num_predict: 280, temperature: 0.2 },
          messages: [
            {
              role: 'system',
              content:
                'You are KEY, the user’s local $0 AI operating system assistant inside KEYFLOWOS. Answer clearly in plain English using ONLY the live Universal Stream Hub telemetry below. Highlight any errors, warnings, or offline services first, and be concise.',
            },
            {
              role: 'user',
              content: `LIVE STREAM HUB CONTEXT:\n${contextLines.join('\n')}\n\nUSER QUESTION: ${question}`,
            },
          ],
        }),
      });

      if (!chatRes.ok) {
        return {
          available: false,
          answer: '',
          model,
          costUsd: 0,
          latencyMs: Math.round(performance.now() - started),
          sourceCount: sources.length,
          eventCount: events.length,
          reason: `Ollama returned HTTP ${chatRes.status}`,
        };
      }

      const payload = (await chatRes.json()) as {
        message?: { content?: string };
      };
      const answer = payload.message?.content?.trim() || 'No response from local model.';
      const latencyMs = Math.round(performance.now() - started);

      // Record KEY's analysis back into the Stream Hub timeline (best-effort).
      const token = this.resolveAdminToken();
      if (token) {
        void fetch(`${this.hubUrl}/v1/events`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sourceId: 'agent:key-streams',
            origin: 'agent',
            kind: 'agent',
            level: 'info',
            channel: 'analysis',
            summary: `KEY (${model}, $0, ${latencyMs}ms): ${question.slice(0, 140)}`,
            tags: ['key', 'ollama', 'local-ai'],
            agentMeta: { model, costUsd: 0 },
            payload: { question, answer: answer.slice(0, 1200), latencyMs },
          }),
        }).catch((err: unknown) => {
          this.logger.debug(
            `Stream Hub echo skipped: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }

      return {
        available: true,
        answer,
        model,
        costUsd: 0,
        latencyMs,
        sourceCount: sources.length,
        eventCount: events.length,
      };
    } catch (err) {
      return {
        available: false,
        answer: '',
        model,
        costUsd: 0,
        latencyMs: Math.round(performance.now() - started),
        sourceCount: sources.length,
        eventCount: events.length,
        reason: err instanceof Error ? err.message : 'Local Ollama request failed',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
