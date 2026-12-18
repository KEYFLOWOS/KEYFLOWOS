/**
 * UK-01 — Voice Session Transcript, Tool-Call & Unit-Economics Metering Recorder.
 *
 * Closes two critical gaps in KEY's live voice stack:
 *  1. Every live voice call previously dropped its transcript on hangup.
 *     This recorder captures user & KEY turns plus tool call receipts and
 *     persists them onto the tenant-scoped `VoiceSession` row (`transcript`,
 *     `summary`, `toolCalls`, `endedAt`).
 *  2. Live OpenAI Realtime voice sessions previously ran with zero `AiUsageLog`
 *     metering. On flush/finalize this recorder estimates session cost from
 *     elapsed duration and records a billable `AiUsageLog` entry so gross
 *     margin per tenant is never blind.
 */

export interface VoiceTranscriptTurn {
  readonly speaker: 'USER' | 'KEY';
  readonly text: string;
  readonly at: string;
}

export interface VoiceToolCallReceipt {
  readonly tool: string;
  readonly ok: boolean;
  readonly at: string;
  readonly summary: string;
}

export interface VoicePersistenceDbClient {
  voiceSession: {
    findFirst(args: Record<string, unknown>): Promise<{ id: string } | null>;
    findMany?(args: Record<string, unknown>): Promise<Array<{ id: string; commandItems?: unknown }>>;
    update(args: Record<string, unknown>): Promise<unknown>;
    updateMany?(args: Record<string, unknown>): Promise<unknown>;
  };
  aiUsageLog?: {
    create(args: Record<string, unknown>): Promise<unknown>;
  };
}

export const MAX_VOICE_TRANSCRIPT_CHARS = 32_000;
export const MAX_VOICE_TURNS = 250;
/** Conservative USD-per-minute estimate for OpenAI Realtime voice audio (`gpt-realtime`). */
export const REALTIME_AUDIO_USD_PER_MINUTE = 0.06;

export class VoiceTranscriptRecorder {
  private readonly turns: VoiceTranscriptTurn[] = [];
  private readonly toolCalls: VoiceToolCallReceipt[] = [];
  private readonly startedAtMs: number;
  private usageRecorded = false;

  constructor(
    private readonly params: {
      readonly businessId: string;
      readonly userId?: string | null;
      readonly sessionId?: string | null;
      readonly roomName?: string | null;
      readonly model: string;
      readonly startedAtMs?: number;
    },
  ) {
    this.startedAtMs = params.startedAtMs ?? Date.now();
  }

  recordTurn(speaker: 'USER' | 'KEY', text: string, now: Date = new Date()): void {
    const clean = (text || '').trim().slice(0, 1500);
    if (!clean) return;
    if (this.turns.length >= MAX_VOICE_TURNS) return;
    const prev = this.turns[this.turns.length - 1];
    if (
      prev &&
      prev.speaker === speaker &&
      prev.text === clean &&
      Math.abs(now.getTime() - Date.parse(prev.at)) < 5_000
    ) {
      return;
    }
    this.turns.push({
      speaker,
      text: clean,
      at: now.toISOString(),
    });
  }

  recordToolCall(tool: string, ok: boolean, summary: string, now: Date = new Date()): void {
    if (this.toolCalls.length >= 100) return;
    this.toolCalls.push({
      tool,
      ok,
      at: now.toISOString(),
      summary: (summary || '').slice(0, 300),
    });
  }

  formatTranscript(): string {
    const lines = this.turns.map((t) => `[${t.at.slice(11, 19)} UTC] ${t.speaker}: ${t.text}`);
    const joined = lines.join('\n');
    return joined.length > MAX_VOICE_TRANSCRIPT_CHARS
      ? `${joined.slice(0, MAX_VOICE_TRANSCRIPT_CHARS - 16)}\n...[truncated]`
      : joined;
  }

  buildSummary(): string {
    const uniqueTools = [...new Set(this.toolCalls.map((t) => t.tool))];
    const userTurns = this.turns.filter((t) => t.speaker === 'USER');
    const leadTopic = userTurns[0]?.text
      ? `"${userTurns[0].text.slice(0, 80)}${userTurns[0].text.length > 80 ? '…' : ''}"`
      : 'Live voice session';
    const toolsPart = uniqueTools.length > 0 ? ` · Tools: ${uniqueTools.join(', ')}` : '';
    return `${leadTopic} (${this.turns.length} turn${this.turns.length === 1 ? '' : 's'}${toolsPart})`;
  }

  estimateSessionCost(endedAtMs: number = Date.now()): {
    durationSeconds: number;
    estimatedCostUsd: number;
    creditsUsed: number;
  } {
    const durationSeconds = Math.max(1, Math.round((endedAtMs - this.startedAtMs) / 1000));
    const minutes = durationSeconds / 60;
    const estimatedCostUsd = Math.max(0.001, Math.round(minutes * REALTIME_AUDIO_USD_PER_MINUTE * 1_000_000) / 1_000_000);
    const creditsUsed = Math.max(1, Math.ceil(minutes) * 3);
    return { durationSeconds, estimatedCostUsd, creditsUsed };
  }

  getTurns(): readonly VoiceTranscriptTurn[] {
    return this.turns;
  }

  getToolCalls(): readonly VoiceToolCallReceipt[] {
    return this.toolCalls;
  }

  /**
   * Persists transcript, summary, and tool call receipts onto the tenant's
   * `VoiceSession` row. Strictly matches `sessionId` or exact `roomName` —
   * never falls back to an unrelated prior session row. When `finalize` is true,
   * marks the session `ENDED` and writes a single idempotent `AiUsageLog` row.
   */
  async persist(
    db: VoicePersistenceDbClient,
    options: { finalize?: boolean; endedAt?: Date } = {},
  ): Promise<{ persistedSessionId: string | null; usageLogged: boolean }> {
    const businessId = (this.params.businessId || '').trim();
    if (!businessId) {
      return { persistedSessionId: null, usageLogged: false };
    }

    const endedAt = options.endedAt ?? new Date();
    const transcript = this.formatTranscript();
    const summary = this.buildSummary();

    let targetId: string | null = null;
    if (this.params.sessionId) {
      const owned = await db.voiceSession.findFirst({
        where: { id: this.params.sessionId, businessId },
        select: { id: true },
      });
      targetId = owned?.id ?? null;
    } else if (this.params.roomName && typeof db.voiceSession.findMany === 'function') {
      const recent = await db.voiceSession.findMany({
        where: { businessId, mode: 'livekit_full_duplex' },
        orderBy: { startedAt: 'desc' },
        take: 15,
        select: { id: true, commandItems: true },
      });
      const matched = recent.find(
        (row) =>
          Array.isArray(row.commandItems) &&
          (row.commandItems as Array<{ roomName?: string }>).some((item) => item?.roomName === this.params.roomName),
      );
      // Fail closed: never fall back to `recent[0]?.id` (would overwrite an earlier call).
      targetId = matched?.id ?? null;
    }

    if (targetId) {
      const updateData: Record<string, unknown> = {
        transcript: transcript || null,
        summary,
        toolCalls: this.toolCalls,
      };
      if (options.finalize) {
        updateData.status = 'ENDED';
        updateData.endedAt = endedAt;
      }
      if (typeof db.voiceSession.updateMany === 'function') {
        await db.voiceSession.updateMany({
          where: { id: targetId, businessId },
          data: updateData,
        });
      } else {
        await db.voiceSession.update({
          where: { id: targetId },
          data: updateData,
        });
      }
    }

    let usageLogged = false;
    if (options.finalize && !this.usageRecorded && db.aiUsageLog) {
      const { durationSeconds, estimatedCostUsd, creditsUsed } = this.estimateSessionCost(endedAt.getTime());
      await db.aiUsageLog.create({
        data: {
          businessId,
          userId: this.params.userId ?? null,
          feature: 'voice_realtime_session',
          model: this.params.model,
          provider: 'openai',
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCost: estimatedCostUsd,
          creditsUsed,
          billable: true,
          latencyMs: durationSeconds * 1000,
          taskCategory: 'voice',
          metadata: {
            sessionId: targetId,
            roomName: this.params.roomName ?? null,
            durationSeconds,
            turnCount: this.turns.length,
            toolCallCount: this.toolCalls.length,
            costBasis: 'realtime_audio_minutes',
          },
        },
      });
      // Mark recorded ONLY after the DB write resolves so transient failures can retry.
      this.usageRecorded = true;
      usageLogged = true;
    }

    return { persistedSessionId: targetId, usageLogged };
  }
}
