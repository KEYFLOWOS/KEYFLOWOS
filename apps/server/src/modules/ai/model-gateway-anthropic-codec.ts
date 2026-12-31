import { logNonFatalError } from '../../core/observability/non-fatal-error';
import {
  closeJsonSchemaObject,
  getToolByName,
  toProviderToolSchema,
} from './flow-tool-registry';
import type { AiProvider, GatewayMessage, GatewayToolDefinition } from './model-gateway.types';

/**
 * Pure stateless message normalization & Anthropic / OpenAI-compatible tool-schema codec
 * extracted from `ModelGatewayService` (Wave 12 hotspot decomposition).
 */

export function normalizeGatewayMessages(
  messages: GatewayMessage[],
  provider: AiProvider,
): GatewayMessage[] {
  if (
    provider === 'openai' ||
    provider === 'xai' ||
    provider === 'kimi' ||
    provider === 'google' ||
    provider === 'native' ||
    provider === 'ollama' ||
    provider === 'openrouter' ||
    provider === 'opensource'
  ) {
    return messages;
  }

  if (provider === 'anthropic') {
    return messages.map((msg) => {
      if (msg.role === 'system') {
        return msg;
      }
      return msg;
    });
  }

  return messages;
}

export function toAnthropicContent(
  content: GatewayMessage['content'],
): string | Array<Record<string, unknown>> {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return String(content);

  const blocks: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (part.type === 'text' && typeof part.text === 'string') {
      blocks.push({ type: 'text', text: part.text });
    } else if (part.type === 'image_url' && part.image_url?.url) {
      const url = part.image_url.url;
      if (url.startsWith('data:')) {
        const match = /^data:([^;]+);base64,(.+)$/.exec(url);
        if (match) {
          blocks.push({
            type: 'image',
            source: { type: 'base64', media_type: match[1], data: match[2] },
          });
        } else {
          blocks.push({ type: 'text', text: '[Unsupported image data URL]' });
        }
      } else {
        blocks.push({ type: 'image', source: { type: 'url', url } });
      }
    } else {
      blocks.push({ type: 'text', text: JSON.stringify(part) });
    }
  }
  return blocks;
}

export function sanitizeAnthropicToolObject(value: unknown, depth = 0): unknown {
  if (depth > 32 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAnthropicToolObject(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
      continue;
    }
    clean[k] = sanitizeAnthropicToolObject(v, depth + 1);
  }
  return clean;
}

export function formatUnparseableToolArgs(raw: string): string {
  const MAX_LEN = 8_192;
  const bounded = raw.length > MAX_LEN ? `${raw.slice(0, MAX_LEN)}...[truncated]` : raw;
  return `[Unparseable tool arguments]: ${bounded}`;
}

export function parseAnthropicToolArguments(rawArgs: unknown): {
  input: Record<string, unknown>;
  unparseableRaw: string | null;
} {
  if (rawArgs == null) {
    return { input: {}, unparseableRaw: null };
  }
  if (typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    return {
      input: sanitizeAnthropicToolObject(rawArgs) as Record<string, unknown>,
      unparseableRaw: null,
    };
  }
  if (typeof rawArgs !== 'string') {
    let serialized: string;
    try {
      serialized = JSON.stringify(rawArgs);
    } catch (__nfErr) {
      logNonFatalError('model-gateway.service', __nfErr);
      serialized = String(rawArgs);
    }
    return { input: {}, unparseableRaw: formatUnparseableToolArgs(serialized) };
  }
  const trimmed = rawArgs.trim();
  if (!trimmed) {
    return { input: {}, unparseableRaw: null };
  }
  try {
    const parsed: unknown = JSON.parse(rawArgs, (key, val) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val,
    );
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return {
        input: sanitizeAnthropicToolObject(parsed) as Record<string, unknown>,
        unparseableRaw: null,
      };
    }
    return { input: {}, unparseableRaw: formatUnparseableToolArgs(rawArgs) };
  } catch (__nfErr) {
    logNonFatalError('model-gateway.service', __nfErr);
    return { input: {}, unparseableRaw: formatUnparseableToolArgs(rawArgs) };
  }
}

export function buildAnthropicToolSchema(tool: GatewayToolDefinition): Record<string, unknown> {
  const flowTool = getToolByName(tool.function.name);
  return flowTool
    ? toProviderToolSchema(flowTool, 'anthropic').schema
    : closeJsonSchemaObject(tool.function.parameters);
}

export interface OpenAiCompatFunctionTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export function buildOpenAiCompatTool(t: GatewayToolDefinition): OpenAiCompatFunctionTool {
  return {
    type: 'function' as const,
    function: {
      name: t.function.name,
      description: t.function.description || '',
      parameters: buildAnthropicToolSchema(t),
    },
  };
}

export function buildOpenAiCompatTools(tools: GatewayToolDefinition[]): OpenAiCompatFunctionTool[] {
  return tools.map((t) => buildOpenAiCompatTool(t));
}

export function mergeAnthropicMessages(
  messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>,
): Array<{ role: string; content: string | Array<Record<string, unknown>> }> {
  const merged: Array<{ role: string; content: string | Array<Record<string, unknown>> }> = [];
  for (const msg of messages) {
    const last = merged[merged.length - 1];
    if (last && last.role === msg.role) {
      if (typeof last.content === 'string' && typeof msg.content === 'string') {
        last.content += '\n\n' + msg.content;
      } else if (Array.isArray(last.content) && Array.isArray(msg.content)) {
        last.content = [...last.content, ...msg.content];
      } else if (typeof last.content === 'string' && Array.isArray(msg.content)) {
        last.content =
          last.content.length > 0
            ? [{ type: 'text', text: last.content }, ...msg.content]
            : [...msg.content];
      } else if (Array.isArray(last.content) && typeof msg.content === 'string') {
        last.content =
          msg.content.length > 0
            ? [...last.content, { type: 'text', text: msg.content }]
            : [...last.content];
      }
    } else {
      merged.push({
        role: msg.role,
        content: Array.isArray(msg.content) ? [...msg.content] : msg.content,
      });
    }
  }

  // SEC-P157-2: Anthropic requires tool_result blocks in a user message to precede any text/other blocks.
  for (const msg of merged) {
    if (msg.role === 'user' && Array.isArray(msg.content)) {
      const hasToolResult = msg.content.some((b) => b.type === 'tool_result');
      if (hasToolResult) {
        const toolResults = msg.content.filter((b) => b.type === 'tool_result');
        const others = msg.content.filter((b) => b.type !== 'tool_result');
        msg.content = [...toolResults, ...others];
      }
    }
  }

  return merged;
}

export function buildAnthropicMessages(messages: GatewayMessage[]): {
  systemPrompt: string;
  messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }>;
} {
  let systemPrompt = '';
  const nonSystemMessages: Array<{ role: string; content: string | Array<Record<string, unknown>> }> = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemPrompt += (systemPrompt ? '\n\n' : '') + (typeof msg.content === 'string' ? msg.content : '');
    } else if (msg.role === 'tool') {
      const toolContent =
        typeof msg.content === 'string'
          ? msg.content
          : msg.content == null
            ? ''
            : JSON.stringify(msg.content);
      const toolUseId = typeof msg.tool_call_id === 'string' ? msg.tool_call_id.trim() : '';
      if (!toolUseId) {
        // SEC-P157-1: Anthropic rejects tool_result blocks with empty tool_use_id; degrade safely to text.
        nonSystemMessages.push({
          role: 'user',
          content: [{ type: 'text', text: toolContent || '[Tool result]' }],
        });
      } else {
        nonSystemMessages.push({
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: toolUseId,
              content: toolContent,
            },
          ],
        });
      }
    } else if (msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0) {
      const blocks: Array<Record<string, unknown>> = [];
      if (typeof msg.content === 'string') {
        if (msg.content.length > 0) {
          blocks.push({ type: 'text', text: msg.content });
        }
      } else if (Array.isArray(msg.content)) {
        const mapped = toAnthropicContent(msg.content);
        if (Array.isArray(mapped)) {
          blocks.push(...mapped);
        } else if (mapped.length > 0) {
          blocks.push({ type: 'text', text: mapped });
        }
      }

      const usedIds = new Set<string>();
      let synthSeq = 0;
      for (const tc of msg.tool_calls) {
        if (!tc || !tc.function || typeof tc.function.name !== 'string' || !tc.function.name.trim()) {
          continue;
        }
        const rawId = typeof tc.id === 'string' ? tc.id.trim() : '';
        let toolUseId = rawId;
        if (!toolUseId || usedIds.has(toolUseId)) {
          do {
            synthSeq += 1;
            toolUseId = rawId ? `${rawId}_dedup_${synthSeq}` : `call_synth_${synthSeq}`;
          } while (usedIds.has(toolUseId));
        }
        usedIds.add(toolUseId);

        const { input, unparseableRaw } = parseAnthropicToolArguments(tc.function.arguments ?? '');
        blocks.push({
          type: 'tool_use',
          id: toolUseId,
          name: tc.function.name,
          input,
        });
        if (unparseableRaw !== null) {
          blocks.push({ type: 'text', text: unparseableRaw });
        }
      }

      if (blocks.length > 0) {
        nonSystemMessages.push({
          role: 'assistant',
          content: blocks,
        });
      }
    } else {
      nonSystemMessages.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: toAnthropicContent(msg.content),
      });
    }
  }

  if (nonSystemMessages.length === 0) {
    nonSystemMessages.push({ role: 'user', content: 'Please respond.' });
  }

  const mergedMessages = mergeAnthropicMessages(nonSystemMessages);

  if (mergedMessages.length > 0 && mergedMessages[0].role !== 'user') {
    mergedMessages.unshift({ role: 'user', content: 'Continue.' });
  }

  return { systemPrompt, messages: mergedMessages };
}
