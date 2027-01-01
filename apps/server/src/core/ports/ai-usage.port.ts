/**
 * Hexagonal Architecture Port for Metered AI Usage (Dependency Inversion Principle).
 *
 * Allows feature modules (`seo`, `call-tasks`, `growth-intelligence`, `keyflow-command`,
 * etc.) to invoke metered LLM/audio completions without importing `AiModule`
 * or `modules/ai/ai-usage.service.ts` directly — eliminating circular SCC edges while
 * keeping `AiUsageService` in place for constitutional AST enforcement (`u05-r1-model-auth-ast`).
 */

export const AI_USAGE_PORT = Symbol.for('KEYFLOWOS.PORT.AI_USAGE');

export interface AiUsageCallResult {
  content: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    estimatedCost?: number;
    creditsUsed?: number;
  };
  model?: string;
  provider?: string;
  [key: string]: unknown;
}

export interface AiUsageGatewayResponse {
  content: string;
  model?: string;
  provider?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  [key: string]: unknown;
}

export interface AiUsagePort {
  callAi(options: {
    businessId: string;
    userId?: string;
    feature: string;
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    maxTokens?: number;
    temperature?: number;
    outputCategory?: string;
    taskCategory?: string;
    responseMode?: 'text' | 'structured_json';
    responseFormat?: unknown;
    skipQualityDirectives?: boolean;
    [key: string]: unknown;
  }): Promise<AiUsageCallResult>;

  trackAndComplete(
    businessId: string,
    userId: string | undefined,
    feature: string,
    request: {
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      maxTokens?: number;
      temperature?: number;
      model?: string;
      taskCategory?: string;
      operationId?: string;
      [key: string]: unknown;
    },
  ): Promise<AiUsageGatewayResponse>;

  trackAudio(
    businessId: string,
    userId: string | undefined,
    feature: string,
    mode: 'tts' | 'stt',
    params: {
      text?: string;
      voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer' | 'ash' | 'coral' | 'sage';
      audioFile?: Buffer;
      fileName?: string;
      model?: string;
    },
  ): Promise<Buffer | string>;

  trackVision(
    businessId: string,
    userId: string | undefined,
    feature: string,
    messages: Array<{ role: string; content: any }>,
    maxTokens?: number,
    temperature?: number,
    model?: string,
  ): Promise<{
    content: string | null;
    usage: {
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCost: number;
    };
  }>;
}
