export class ScriptedProviderError extends Error {
  retryable: boolean;
  status: number;
  code: string;
  constructor(
    message: string,
    opts?: { retryable?: boolean; status?: number; code?: string },
  );
}

export interface ScriptedToolCallInput {
  id?: string;
  name: string;
  args?: Record<string, unknown>;
  rawArguments?: string;
}

export interface ScriptedUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCost?: number;
}

export type ScriptedTurn =
  | { kind: 'text'; content: string; usage?: ScriptedUsage }
  | { kind: 'tool_calls'; content?: string; toolCalls: ScriptedToolCallInput[]; usage?: ScriptedUsage }
  | { kind: 'error'; message: string; retryable?: boolean; status?: number; code?: string }
  | {
      kind: 'stream_error_after_tool_call';
      toolCall: ScriptedToolCallInput;
      error: { message: string; retryable?: boolean; status?: number; code?: string };
    };

export interface ScriptedRequestRecord {
  method: 'complete' | 'stream';
  businessId: string;
  userId: unknown;
  task: string;
  toolsOffered: string[];
  toolChoice: unknown;
  modelTier: unknown;
  messagesCount: number;
  hasToolRoleMessage: boolean;
}

export interface ScriptedAiUsageDouble {
  checkRateLimit(): void;
  checkCredits(): Promise<{ allowed: boolean }>;
  trackAndComplete(
    businessId: string,
    userId: unknown,
    task: string,
    req?: Record<string, unknown>,
  ): Promise<{
    content: string;
    toolCalls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
    usage: Required<ScriptedUsage>;
  }>;
  trackAndStream(
    businessId: string,
    userId: unknown,
    task: string,
    req?: Record<string, unknown>,
  ): AsyncGenerator<Record<string, unknown>, void, unknown>;
}

export function createScriptedModel(initialTurns?: ScriptedTurn[]): {
  aiUsage: ScriptedAiUsageDouble;
  requests: ScriptedRequestRecord[];
  pushTurn(turn: ScriptedTurn): void;
  reset(nextTurns?: ScriptedTurn[]): void;
};

export interface TrajectoryEntry {
  offered: string[];
  proposed: Array<{ name: string; rawArguments: string }>;
  authority: 'confirmation_required' | 'approved' | 'refused' | 'none';
  effect: 'row_written' | 'read_only' | 'none';
  executions: Array<{ businessId: string; toolName: string; ok: boolean }>;
  detail?: string;
}

export function createTrajectoryRecorder(): {
  wrapBoundary<T extends Record<string, unknown>>(inner: T): T;
  wrapDispatcher<TArgs extends unknown[], TRes>(
    fn: (businessId: string, toolName: string, args: Record<string, unknown>, ...rest: TArgs) => Promise<TRes>,
  ): (businessId: string, toolName: string, args: Record<string, unknown>, ...rest: TArgs) => Promise<TRes>;
  recordFromTurn(input: {
    offered: string[];
    proposed: Array<{ name: string; rawArguments?: string; args?: Record<string, unknown> }>;
    turn: Record<string, unknown>;
    wroteRow: boolean;
  }): TrajectoryEntry;
  executions: Array<{ businessId: string; toolName: string; args: Record<string, unknown>; ok: boolean; error?: string }>;
  entries: TrajectoryEntry[];
  clear(): void;
};
