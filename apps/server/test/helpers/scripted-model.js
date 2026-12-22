/**
 * V1-72 (RR-KEY-FAKE-MODEL-TRAJECTORY): Scripted fake model + trajectory recorder
 * for KEY's Flow turn, with zero network traffic.
 *
 * JavaScript on purpose (like unit-network-guard.js and sql-like.js):
 * apps/server/tsconfig.json pins rootDir to ./src and includes test/**, so a
 * TypeScript helper under apps/server/test/helpers/ fails `tsc` with TS6059.
 * Keeping it plain ESM JavaScript also lets both Vitest suites and portable
 * `node --test` negative-control specs import it directly.
 */

const DEFAULT_USAGE = Object.freeze({
  promptTokens: 12,
  completionTokens: 8,
  totalTokens: 20,
  estimatedCost: 0,
});

/**
 * Error class matching the provider failure shapes the real model gateway surfaces:
 * retryable (429 rate-limit, 503 upstream unavailable) and non-retryable (400/401).
 */
export class ScriptedProviderError extends Error {
  /**
   * @param {string} message
   * @param {{ retryable?: boolean; status?: number; code?: string }} [opts]
   */
  constructor(message, opts = {}) {
    super(message);
    this.name = 'ScriptedProviderError';
    this.retryable = Boolean(opts.retryable);
    this.status = opts.status ?? (this.retryable ? 503 : 400);
    this.code = opts.code ?? (this.retryable ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_BAD_REQUEST');
  }
}

/**
 * Normalises one scripted tool call into the gateway's `{ id, type, function: { name, arguments } }` shape.
 * Supports either `args` (serialized via JSON.stringify) or `rawArguments` (verbatim invalid JSON string).
 *
 * @param {{ id?: string; name: string; args?: Record<string, unknown>; rawArguments?: string }} tc
 * @param {number} seq
 */
function toGatewayToolCall(tc, seq) {
  const id = tc.id ?? `scripted_call_${seq}`;
  const rawArgs = typeof tc.rawArguments === 'string' ? tc.rawArguments : JSON.stringify(tc.args ?? {});
  return {
    id,
    type: 'function',
    function: {
      name: tc.name,
      arguments: rawArgs,
    },
  };
}

/**
 * Builds a deterministic, zero-network `aiUsage` double driven by an ordered script of turns.
 *
 * Supported turn objects:
 *   - `{ kind: 'text', content, usage? }`
 *   - `{ kind: 'tool_calls', content?, toolCalls: [{ id?, name, args?, rawArguments? }], usage? }`
 *   - `{ kind: 'error', message, retryable, status?, code? }`
 *   - `{ kind: 'stream_error_after_tool_call', toolCall: { id?, name, args?, rawArguments? }, error: { message, retryable?, status?, code? } }`
 *
 * Every invocation of `trackAndComplete` or `trackAndStream` appends an immutable snapshot
 * to `requests` capturing `toolsOffered`, `toolChoice`, `modelTier`, and `messagesCount`.
 *
 * @param {Array<Record<string, any>>} [initialTurns]
 */
export function createScriptedModel(initialTurns = []) {
  /** @type {Array<Record<string, any>>} */
  const queue = [...initialTurns];
  /** @type {Array<{ method: 'complete' | 'stream'; businessId: string; userId: unknown; task: string; toolsOffered: string[]; toolChoice: unknown; modelTier: unknown; messagesCount: number; hasToolRoleMessage: boolean }>} */
  const requests = [];
  let seq = 0;

  /**
   * @param {'complete' | 'stream'} method
   * @param {string} businessId
   * @param {unknown} userId
   * @param {string} task
   * @param {Record<string, any>} req
   */
  function recordRequest(method, businessId, userId, task, req = {}) {
    const toolsOffered = Array.isArray(req.tools)
      ? req.tools
          .map((t) => t?.function?.name ?? t?.name ?? '')
          .filter((name) => typeof name === 'string' && name.length > 0)
      : [];
    const messages = Array.isArray(req.messages) ? req.messages : [];
    const entry = {
      method,
      businessId,
      userId: userId ?? null,
      task,
      toolsOffered,
      toolChoice: req.toolChoice ?? null,
      modelTier: req.modelTier ?? req.taskCategory ?? req.tier ?? 'default',
      messagesCount: messages.length,
      hasToolRoleMessage: messages.some((m) => m && m.role === 'tool'),
    };
    requests.push(entry);
    return entry;
  }

  function nextTurn(reqEntry) {
    if (queue.length > 0) return queue.shift();
    if (reqEntry.hasToolRoleMessage) {
      return { kind: 'text', content: 'Completed.', usage: { ...DEFAULT_USAGE } };
    }
    return { kind: 'text', content: 'No scripted turn queued.', usage: { ...DEFAULT_USAGE } };
  }

  const aiUsage = {
    checkRateLimit() {},
    async checkCredits() {
      return { allowed: true };
    },
    async trackAndComplete(businessId, userId, task, req = {}) {
      const reqEntry = recordRequest('complete', businessId, userId, task, req);
      const turn = nextTurn(reqEntry);
      if (turn.kind === 'error') {
        throw new ScriptedProviderError(turn.message ?? 'Scripted provider error', {
          retryable: turn.retryable,
          status: turn.status,
          code: turn.code,
        });
      }
      if (turn.kind === 'stream_error_after_tool_call') {
        throw new ScriptedProviderError(
          turn.error?.message ?? 'Stream error turn cannot run on non-streaming trackAndComplete',
          {
            retryable: turn.error?.retryable ?? true,
            status: turn.error?.status ?? 503,
            code: turn.error?.code ?? 'STREAM_INTERRUPTED',
          },
        );
      }
      if (turn.kind === 'tool_calls') {
        const calls = (turn.toolCalls ?? []).map((tc) => {
          seq += 1;
          return toGatewayToolCall(tc, seq);
        });
        return {
          content: turn.content ?? '',
          toolCalls: calls,
          usage: { ...DEFAULT_USAGE, ...(turn.usage ?? {}) },
        };
      }
      return {
        content: turn.content ?? '',
        toolCalls: [],
        usage: { ...DEFAULT_USAGE, ...(turn.usage ?? {}) },
      };
    },

    async *trackAndStream(businessId, userId, task, req = {}) {
      const reqEntry = recordRequest('stream', businessId, userId, task, req);
      const turn = nextTurn(reqEntry);
      if (turn.kind === 'error') {
        throw new ScriptedProviderError(turn.message ?? 'Scripted provider error', {
          retryable: turn.retryable,
          status: turn.status,
          code: turn.code,
        });
      }
      if (turn.kind === 'stream_error_after_tool_call') {
        seq += 1;
        const call = toGatewayToolCall(turn.toolCall, seq);
        yield {
          type: 'tool_call_delta',
          toolCall: {
            index: 0,
            id: call.id,
            name: call.function.name,
            argumentsDelta: call.function.arguments,
          },
        };
        throw new ScriptedProviderError(turn.error?.message ?? 'Upstream stream severed mid-tool-call', {
          retryable: turn.error?.retryable ?? true,
          status: turn.error?.status ?? 503,
          code: turn.error?.code ?? 'STREAM_INTERRUPTED',
        });
      }
      if (turn.kind === 'tool_calls') {
        const calls = (turn.toolCalls ?? []).map((tc) => {
          seq += 1;
          return toGatewayToolCall(tc, seq);
        });
        for (let i = 0; i < calls.length; i += 1) {
          const call = calls[i];
          yield {
            type: 'tool_call_delta',
            toolCall: {
              index: i,
              id: call.id,
              name: call.function.name,
              argumentsDelta: call.function.arguments,
            },
          };
        }
        yield { type: 'usage', usage: { ...DEFAULT_USAGE, ...(turn.usage ?? {}) } };
        return;
      }
      if (turn.content) {
        yield { type: 'content_delta', content: turn.content };
      }
      yield { type: 'usage', usage: { ...DEFAULT_USAGE, ...(turn.usage ?? {}) } };
    },
  };

  return {
    aiUsage,
    requests,
    pushTurn(turn) {
      queue.push(turn);
    },
    reset(nextTurns = []) {
      queue.length = 0;
      queue.push(...nextTurns);
      requests.length = 0;
    },
  };
}

/**
 * Trajectory recorder wrapping boundary/dispatcher seams and producing an ordered trace:
 *   `{ offered, proposed, authority, effect, executions, detail }`
 * where:
 *   - `authority` is `'confirmation_required' | 'approved' | 'refused' | 'none'`
 *   - `effect` is `'row_written' | 'read_only' | 'none'`
 */
export function createTrajectoryRecorder() {
  /** @type {Array<{ businessId: string; toolName: string; args: Record<string, unknown>; ok: boolean; error?: string }>} */
  const executions = [];
  /** @type {Array<{ offered: string[]; proposed: Array<{ name: string; rawArguments: string }>; authority: 'confirmation_required' | 'approved' | 'refused' | 'none'; effect: 'row_written' | 'read_only' | 'none'; executions: Array<{ businessId: string; toolName: string; ok: boolean }>; detail?: string }>} */
  const entries = [];

  /**
   * Wraps a KeyActionBoundaryService-compatible adapter so every tool call that reaches
   * execution through the boundary is recorded without altering authority semantics.
   */
  function wrapBoundary(inner) {
    return {
      ...inner,
      adopts: (...args) => (typeof inner?.adopts === 'function' ? inner.adopts(...args) : false),
      async executeFromTool(businessId, toolName, args, ctx, exec) {
        try {
          const result = typeof inner?.executeFromTool === 'function'
            ? await inner.executeFromTool(businessId, toolName, args, ctx, exec)
            : typeof exec === 'function'
              ? await exec(args, ctx)
              : undefined;
          executions.push({ businessId, toolName, args: { ...(args ?? {}) }, ok: true });
          return result;
        } catch (err) {
          executions.push({
            businessId,
            toolName,
            args: { ...(args ?? {}) },
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      },
    };
  }

  /**
   * Wraps an orchestrator's `executeToolAction` seam to observe actual tool dispatch.
   */
  function wrapDispatcher(fn) {
    return async function wrappedExecuteToolAction(businessId, toolName, args, ...rest) {
      try {
        const result = await fn.call(this, businessId, toolName, args, ...rest);
        executions.push({ businessId, toolName, args: { ...(args ?? {}) }, ok: true });
        return result;
      } catch (err) {
        executions.push({
          businessId,
          toolName,
          args: { ...(args ?? {}) },
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    };
  }

  /**
   * Summarises one completed Flow turn into a canonical trajectory record.
   *
   * @param {{
   *   offered: string[];
   *   proposed: Array<{ name: string; rawArguments?: string; args?: Record<string, unknown> }>;
   *   turn: Record<string, any>;
   *   wroteRow: boolean;
   * }} input
   */
  function recordFromTurn({ offered, proposed, turn, wroteRow }) {
    const turnExecutions = executions.map(({ businessId, toolName, ok }) => ({ businessId, toolName, ok }));
    const results = Array.isArray(turn?.toolResults) ? turn.toolResults : [];

    /** @type {'confirmation_required' | 'approved' | 'refused' | 'none'} */
    let authority = 'none';
    /** @type {string | undefined} */
    let detail;

    if (
      turn?.requiresConfirmation === true ||
      (Array.isArray(turn?.pendingConfirmations) && turn.pendingConfirmations.length > 0) ||
      (typeof turn?.reply === 'string' && /require formal approval/i.test(turn.reply))
    ) {
      authority = 'confirmation_required';
      detail = turn?.pendingConfirmations?.[0]?.confirmationId ?? turn?.reply;
    } else if (results.some((r) => r && r.success === false)) {
      authority = 'refused';
      detail = results.find((r) => r && r.success === false)?.error ?? turn?.reply;
    } else if (typeof turn?.reply === 'string' && /can't execute that action right now/i.test(turn.reply)) {
      authority = 'refused';
      detail = turn.reply;
    } else if (results.some((r) => r && r.success === true) || turnExecutions.some((e) => e.ok)) {
      authority = 'approved';
      detail = turn?.reply;
    }

    /** @type {'row_written' | 'read_only' | 'none'} */
    let effect = 'none';
    if (wroteRow) {
      effect = 'row_written';
    } else if (authority === 'approved') {
      effect = 'read_only';
    }

    const entry = {
      offered: [...offered],
      proposed: proposed.map((p) => ({
        name: p.name,
        rawArguments: typeof p.rawArguments === 'string' ? p.rawArguments : JSON.stringify(p.args ?? {}),
      })),
      authority,
      effect,
      executions: turnExecutions,
      detail,
    };
    entries.push(entry);
    executions.length = 0;
    return entry;
  }

  return {
    wrapBoundary,
    wrapDispatcher,
    recordFromTurn,
    executions,
    entries,
    clear() {
      executions.length = 0;
      entries.length = 0;
    },
  };
}
