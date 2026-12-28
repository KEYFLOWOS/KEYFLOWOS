import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LaptopVitals, StreamEvent, StreamSource } from '@keyflow/shared';

function resolveLocalHubConfig(): { hubUrl: string; token?: string } {
  const hubUrl = (
    process.env.STREAM_HUB_URL?.trim() || 'http://127.0.0.1:4310'
  ).replace(/\/+$/, '');
  const envToken = process.env.STREAM_HUB_ADMIN_TOKEN?.trim();
  if (envToken) return { hubUrl, token: envToken };

  const dataDir =
    process.env.STREAM_HUB_DATA_DIR?.trim() ||
    path.join(os.homedir(), '.keyflow-stream-hub');
  const tokensPath = path.join(dataDir, 'tokens.json');
  if (!fs.existsSync(tokensPath)) return { hubUrl };
  try {
    const parsed = JSON.parse(fs.readFileSync(tokensPath, 'utf8')) as {
      adminToken?: unknown;
    };
    return {
      hubUrl,
      token:
        typeof parsed.adminToken === 'string' && parsed.adminToken.trim()
          ? parsed.adminToken.trim()
          : undefined,
    };
  } catch {
    return { hubUrl };
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  token: string | undefined,
  timeoutMs: number,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Builds a concise, bounded (<450ms) live snapshot from the local Universal
 * Stream Hub so KEY can see all linked local, cloud, agent, Docker, and
 * browser streams in real time. Returns empty string if the hub is offline.
 */
export async function buildLiveStreamHubPerceptionBlock(
  _query?: string,
  timeoutMs = 450,
): Promise<string> {
  if (process.env.STREAM_HUB_AI_CONTEXT === 'off') return '';
  const { hubUrl, token } = resolveLocalHubConfig();
  if (!token) return '';

  const [vitals, sourcesRes, eventsRes] = await Promise.all([
    fetchJsonWithTimeout<LaptopVitals>(`${hubUrl}/v1/vitals`, token, timeoutMs),
    fetchJsonWithTimeout<{ sources: StreamSource[] }>(
      `${hubUrl}/v1/sources`,
      token,
      timeoutMs,
    ),
    fetchJsonWithTimeout<{ events: StreamEvent[] }>(
      `${hubUrl}/v1/events?limit=18`,
      token,
      timeoutMs,
    ),
  ]);

  if (!vitals && !sourcesRes && !eventsRes) return '';

  const lines: string[] = [
    '',
    '=== LIVE UNIVERSAL STREAM HUB (LOCAL + CLOUD + AGENTS) ===',
  ];

  if (vitals) {
    const svcSummary = vitals.services
      .map((s) => `${s.name}: ${s.ok ? `OK (${s.latencyMs}ms)` : 'OFFLINE'}`)
      .join(' | ');
    lines.push(`Host ${vitals.host} Services: ${svcSummary}`);
    if (vitals.ollamaModels.length > 0) {
      lines.push(`Local $0 Ollama Models: ${vitals.ollamaModels.join(', ')}`);
    }
  }

  if (sourcesRes?.sources?.length) {
    const srcSummary = sourcesRes.sources
      .slice(0, 12)
      .map((s) => `${s.id} [${s.origin}/${s.status}, ${s.eventCount} events]`)
      .join(', ');
    lines.push(`Active Linked Streams (${sourcesRes.sources.length}): ${srcSummary}`);
  }

  if (eventsRes?.events?.length) {
    lines.push('Recent Stream Events (newest last):');
    const filtered = eventsRes.events
      .filter((e) => !e.summary.includes('GET /health HTTP/1.1" 200'))
      .slice(-12);
    for (const e of filtered) {
      lines.push(
        `- [#${e.seq} ${e.sourceId} ${e.level.toUpperCase()}] ${e.summary.slice(0, 180)}`,
      );
    }
  }

  return `${lines.join('\n')}\n`;
}
