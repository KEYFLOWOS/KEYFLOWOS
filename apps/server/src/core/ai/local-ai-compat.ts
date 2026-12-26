/**
 * Wave K3 — Pure Deterministic Local-AI Compatibility Helpers (`core/ai/`).
 *
 * Zero external dependencies, zero I/O, zero state. Lives under `core/ai/` per
 * ARCH-DAG-02 so `modules/ai`, `modules/key-cortex`, and `modules/mcp` can all
 * consume it without introducing cross-module DAG edges.
 *
 * Closes verified local-AI defects without altering default V1 cloud/off behavior:
 *  1. Direct OpenAI client option builder honoring `AI_INTEGRATIONS_OPENAI_BASE_URL`
 *     so voice/document services never silently bypass a configured local gateway.
 *  2. Private/loopback/Tailscale endpoint classifier (`isPrivateOrLocalBaseUrl`).
 *  3. Reasoning `<think>...</think>` stripper & JSON markdown-fence unwrapper for
 *     local 8B/14B models (`Qwen3`, `DeepSeek-R1`, `Qwen2.5-Coder`).
 *  4. OpenAI `strict: true` + null-union (`['string', 'null']` / `anyOf`) tool schema
 *     sanitizer for `llama.cpp` / Ollama GBNF compatibility.
 *  5. Structured `responseFormat` normalizer (`RR-RESPONSE-FORMAT-HONEST`).
 */

export interface DirectOpenAiClientOptions {
  apiKey: string;
  baseURL?: string;
}

/**
 * Resolve optional custom OpenAI-compatible base URL (trimmed).
 * Returns `undefined` when unset or blank so standard OpenAI cloud behavior is preserved.
 */
export function resolveDirectOpenAiBaseUrl(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | undefined {
  const raw = env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim();
  return raw && raw.length > 0 ? raw : undefined;
}

/**
 * Build OpenAI SDK constructor options that always honor `AI_INTEGRATIONS_OPENAI_BASE_URL`
 * when configured, closing silent cloud-egress bypasses on direct modality clients.
 */
export function buildDirectOpenAiClientOptions(
  apiKey: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): DirectOpenAiClientOptions {
  const baseURL = resolveDirectOpenAiBaseUrl(env);
  return baseURL ? { apiKey, baseURL } : { apiKey };
}

/**
 * Pure deterministic classifier for loopback, RFC1918 private LAN, and Tailscale
 * CGNAT (`100.64.0.0/10`, `*.ts.net`) local AI endpoints.
 */
export function isPrivateOrLocalBaseUrl(baseUrl?: string | null): boolean {
  if (!baseUrl || typeof baseUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.ts.net')) {
    return true;
  }
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if ([a, b, c, d].some((oct) => !Number.isInteger(oct) || oct < 0 || oct > 255)) return false;
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 Tailscale CGNAT
  return false;
}

/**
 * Strip `<think>...</think>` reasoning blocks emitted by local reasoning models
 * (e.g., Qwen3, DeepSeek-R1) when an answer follows the reasoning trace.
 * Never destroys the payload if stripping would leave an empty string.
 */
export function stripThinkingBlocks(raw: string): string {
  if (!raw || !raw.includes('<think>')) return raw;
  const stripped = raw.replace(/<think>[\s\S]*?<\/think>\s*/gi, '').trim();
  return stripped.length > 0 ? stripped : raw;
}

/**
 * Unwrap a single outer ```json ... ``` (or ``` ... ```) markdown code fence
 * around a JSON payload emitted by local 8B/14B models before strict JSON.parse().
 * Plain non-fenced JSON is returned unchanged.
 */
export function unwrapJsonCodeFence(raw: string): string {
  const cleaned = stripThinkingBlocks(raw).trim();
  const match = cleaned.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return cleaned;
}

/**
 * Recursively sanitize an OpenAI strict JSON schema into a clean JSON Schema
 * accepted by `llama.cpp` / Ollama / OpenAI-compatible local inference servers:
 *  - removes `strict`
 *  - collapses `type: ['string', 'null']` → `type: 'string'`
 *  - collapses single-branch `anyOf` / `oneOf` null unions into the non-null schema
 */
export function sanitizeSchemaForLocalEndpoint(node: unknown): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((item) => sanitizeSchemaForLocalEndpoint(item));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === 'strict') continue;
    if (k === 'type' && Array.isArray(v)) {
      const nonNull = v.filter((t) => t !== 'null');
      out.type = nonNull[0] ?? 'string';
      continue;
    }
    if ((k === 'anyOf' || k === 'oneOf') && Array.isArray(v)) {
      const nonNull = v.filter(
        (branch) =>
          branch &&
          typeof branch === 'object' &&
          (branch as Record<string, unknown>).type !== 'null',
      );
      if (nonNull.length === 1 && typeof nonNull[0] === 'object') {
        Object.assign(out, sanitizeSchemaForLocalEndpoint(nonNull[0]) as Record<string, unknown>);
        continue;
      }
      out[k] = nonNull.map((branch) => sanitizeSchemaForLocalEndpoint(branch));
      continue;
    }
    out[k] = sanitizeSchemaForLocalEndpoint(v);
  }
  return out;
}

export interface LocalCompatToolLike {
  type?: string;
  function?: {
    name?: string;
    description?: string;
    strict?: boolean;
    parameters?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * Sanitize an array of OpenAI function tool definitions for local OpenAI-compatible
 * inference servers without mutating the input definitions.
 */
export function sanitizeToolsForLocalEndpoint<T extends LocalCompatToolLike>(
  tools: readonly T[],
): T[] {
  return tools.map((tool) => {
    if (!tool || typeof tool !== 'object' || tool.type !== 'function' || !tool.function) {
      return tool;
    }
    const nextFn = { ...tool.function };
    delete nextFn.strict;
    if (nextFn.parameters) {
      nextFn.parameters = sanitizeSchemaForLocalEndpoint(nextFn.parameters) as Record<
        string,
        unknown
      >;
    }
    return {
      ...tool,
      function: nextFn,
    } as T;
  });
}

export type NormalizedResponseFormat =
  | { type: 'text' }
  | { type: 'json_object' }
  | { type: 'json_schema'; json_schema: Record<string, unknown> };

/**
 * Normalize `GatewayRequest.responseFormat` into an OpenAI-compatible `response_format`
 * payload (`RR-RESPONSE-FORMAT-HONEST`). Returns `undefined` for plain `'text'` or unset.
 */
export function normalizeResponseFormat(
  responseFormat: unknown,
): NormalizedResponseFormat | undefined {
  if (!responseFormat) return undefined;
  if (responseFormat === 'json' || responseFormat === 'json_object') {
    return { type: 'json_object' };
  }
  if (typeof responseFormat === 'object') {
    const obj = responseFormat as Record<string, unknown>;
    if (obj.type === 'json_object') return { type: 'json_object' };
    if (obj.type === 'json_schema' && obj.json_schema && typeof obj.json_schema === 'object') {
      return { type: 'json_schema', json_schema: obj.json_schema as Record<string, unknown> };
    }
  }
  return undefined;
}
