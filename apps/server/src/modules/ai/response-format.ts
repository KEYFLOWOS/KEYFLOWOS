/**
 * RR-RESPONSE-FORMAT-HONEST (D-261, D-262, D-17):
 * Provider-honest structured output formatting for ModelGatewayService.
 *
 * - Supports `{ type: 'text' }`, `{ type: 'json_object' }`, and
 *   `{ type: 'json_schema', name, schema, strict? }`.
 * - Uses provider-native `response_format` when the provider supports it
 *   (`native_schema` or `native_json`), ensuring the word `JSON` is present in
 *   the message list so OpenAI-compatible endpoints never reject `json_object`.
 * - Falls back to an explicit system instruction (`prompted`) for Anthropic and
 *   any provider lacking native support, stripping at most one surrounding
 *   markdown code fence before returning.
 * - Reports `contentParse: 'valid' | 'invalid'` on `json_*` responses so
 *   unparseable output is never silently passed off as valid JSON.
 */

import type OpenAI from 'openai';

export type GatewayResponseFormat =
  | { type: 'text' }
  | { type: 'json_object' }
  | { type: 'json_schema'; name: string; schema: Record<string, unknown>; strict?: boolean };

export type GatewayOutputStrategy = 'native_schema' | 'native_json' | 'prompted' | 'none';
export type GatewayContentParseState = 'valid' | 'invalid';

export type ResponseFormatContentPart = {
  type: string;
  text?: string;
  image_url?: { url: string; detail?: string };
};

export interface ResponseFormatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | ResponseFormatContentPart[] | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

export interface ProviderResponseFormatCapabilities {
  readonly jsonObject: boolean;
  readonly jsonSchema: boolean;
}

export const PROVIDER_RESPONSE_FORMAT_SUPPORT: Record<string, ProviderResponseFormatCapabilities> = {
  openai: { jsonObject: true, jsonSchema: true },
  xai: { jsonObject: true, jsonSchema: true },
  google: { jsonObject: true, jsonSchema: true },
  kimi: { jsonObject: true, jsonSchema: false },
  native: { jsonObject: true, jsonSchema: false },
  ollama: { jsonObject: true, jsonSchema: false },
  openrouter: { jsonObject: true, jsonSchema: false },
  opensource: { jsonObject: true, jsonSchema: false },
  anthropic: { jsonObject: false, jsonSchema: false },
};

const JSON_OBJECT_HINT =
  'Respond ONLY with a valid JSON object. Do not wrap the JSON in markdown code fences or include surrounding prose.';

function messagesMentionJson<M extends ResponseFormatMessage>(messages: M[]): boolean {
  return messages.some((m) => {
    if (typeof m.content === 'string') return /\bjson\b/i.test(m.content);
    if (Array.isArray(m.content)) {
      return m.content.some((part) => typeof part.text === 'string' && /\bjson\b/i.test(part.text));
    }
    return false;
  });
}

function appendSystemHint<M extends ResponseFormatMessage>(messages: M[], hint: string): M[] {
  const idx = messages.findIndex((m) => m.role === 'system' && typeof m.content === 'string');
  if (idx >= 0) {
    return messages.map((m, i) =>
      i === idx ? ({ ...m, content: `${m.content}\n\n${hint}` } as M) : m,
    );
  }
  return [{ role: 'system', content: hint } as M, ...messages];
}

export function prepareProviderResponseFormat<M extends ResponseFormatMessage>(
  provider: string,
  messages: M[],
  responseFormat?: GatewayResponseFormat,
): {
  messages: M[];
  responseFormatParam?: Record<string, unknown>;
  outputStrategy: GatewayOutputStrategy;
} {
  if (!responseFormat || responseFormat.type === 'text') {
    return { messages, outputStrategy: 'none' };
  }

  const caps = PROVIDER_RESPONSE_FORMAT_SUPPORT[provider] ?? { jsonObject: false, jsonSchema: false };

  if (responseFormat.type === 'json_object') {
    if (caps.jsonObject) {
      const nextMessages = messagesMentionJson(messages)
        ? messages
        : appendSystemHint(messages, 'Respond with valid JSON.');
      return {
        messages: nextMessages,
        responseFormatParam: { type: 'json_object' },
        outputStrategy: 'native_json',
      };
    }
    return {
      messages: appendSystemHint(messages, JSON_OBJECT_HINT),
      outputStrategy: 'prompted',
    };
  }

  if (responseFormat.type === 'json_schema') {
    if (caps.jsonSchema) {
      const nextMessages = messagesMentionJson(messages)
        ? messages
        : appendSystemHint(messages, 'Respond with valid JSON matching the schema.');
      return {
        messages: nextMessages,
        responseFormatParam: {
          type: 'json_schema',
          json_schema: {
            name: responseFormat.name,
            schema: responseFormat.schema,
            ...(responseFormat.strict !== undefined ? { strict: responseFormat.strict } : {}),
          },
        },
        outputStrategy: 'native_schema',
      };
    }

    const schemaHint =
      `Respond ONLY with valid JSON matching the "${responseFormat.name}" schema ` +
      `(no markdown code fences or prose): ${JSON.stringify(responseFormat.schema)}`;

    if (caps.jsonObject) {
      return {
        messages: appendSystemHint(messages, schemaHint),
        responseFormatParam: { type: 'json_object' },
        outputStrategy: 'native_json',
      };
    }

    return {
      messages: appendSystemHint(messages, schemaHint),
      outputStrategy: 'prompted',
    };
  }

  return { messages, outputStrategy: 'none' };
}

/** Strip at most one surrounding markdown code fence (```json ... ``` or ``` ... ```). */
export function stripOneCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json|JSON)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
  return match ? match[1].trim() : trimmed;
}

export function finalizeResponseFormatOutput(
  rawContent: string | null,
  responseFormat: GatewayResponseFormat | undefined,
  outputStrategy: GatewayOutputStrategy,
): {
  content: string | null;
  outputStrategy: GatewayOutputStrategy;
  contentParse?: GatewayContentParseState;
} {
  if (!responseFormat || responseFormat.type === 'text') {
    return { content: rawContent, outputStrategy: 'none' };
  }

  if (rawContent === null) {
    return { content: null, outputStrategy, contentParse: 'invalid' };
  }

  const content = outputStrategy === 'prompted' ? stripOneCodeFence(rawContent) : rawContent;
  try {
    JSON.parse(content);
    return { content, outputStrategy, contentParse: 'valid' };
  } catch (parseErr: unknown) {
    void parseErr;
    return { content, outputStrategy, contentParse: 'invalid' };
  }
}

export interface OpenAiCompatRequestOptions {
  maxTokens?: number;
  temperature?: number;
  responseFormat?: GatewayResponseFormat;
}

export function buildOpenAiCompatParams<M extends ResponseFormatMessage>(
  provider: string,
  model: string,
  messages: M[],
  request: OpenAiCompatRequestOptions,
): {
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;
  outputStrategy: GatewayOutputStrategy;
} {
  const prepared = prepareProviderResponseFormat(provider, messages, request.responseFormat);
  const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model,
    messages: prepared.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    max_tokens: request.maxTokens ?? 500,
    temperature: request.temperature ?? 0.7,
  };
  if (prepared.responseFormatParam) {
    params.response_format = prepared.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'];
  }
  return { params, outputStrategy: prepared.outputStrategy };
}

export function buildOpenAiCompatStreamParams<M extends ResponseFormatMessage>(
  provider: string,
  model: string,
  messages: M[],
  request: OpenAiCompatRequestOptions,
): {
  params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming;
  outputStrategy: GatewayOutputStrategy;
} {
  const prepared = prepareProviderResponseFormat(provider, messages, request.responseFormat);
  const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming = {
    model,
    messages: prepared.messages as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    max_tokens: request.maxTokens ?? 500,
    temperature: request.temperature ?? 0.7,
    stream: true,
    stream_options: { include_usage: true },
  };
  if (prepared.responseFormatParam) {
    params.response_format = prepared.responseFormatParam as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming['response_format'];
  }
  return { params, outputStrategy: prepared.outputStrategy };
}
