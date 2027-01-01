/**
 * KEY voice agent worker.
 *
 * Registers with the LiveKit server under the agent name `key-voice-agent`
 * (the NestJS LivekitService dispatches every voice room to that name), joins
 * each dispatched room, and holds a full-duplex voice conversation as KEY —
 * the business's AI co-founder — through the OpenAI Realtime API.
 *
 * Run:  pnpm dev        (tsx, watches nothing — the agents CLI spawns workers)
 *       pnpm build && pnpm start
 */
import * as dotenv from 'dotenv';
import * as http from 'node:http';
import * as path from 'path';

// Env: in local dev only, load repo-root .env so a stale user-level shell var
// does not point at the wrong DB. Never clobber container env in production.
if (process.env.NODE_ENV !== 'production') {
  dotenv.config({
    path: [path.resolve(process.cwd(), '../../.env'), path.resolve(__dirname, '../../../.env'), '.env'],
    override: true,
  });
}

// The valid OpenAI key lives in env as AI_INTEGRATIONS_OPENAI_API_KEY; overwrite
// OPENAI_API_KEY when AI_INTEGRATIONS_OPENAI_API_KEY is supplied.
if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
  process.env.OPENAI_API_KEY = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
}

if (process.env.NODE_ENV === 'production') {
  const missing = ['LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'OPENAI_API_KEY', 'DATABASE_URL'].filter(
    (k) => !process.env[k]?.trim(),
  );
  if (missing.length > 0) {
    console.error(`[voice-agent] FATAL: missing required production env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
}

// Lazy-load @keyflow/db on first job execution rather than at module import time:
// LiveKit spawns multiple pre-warmed worker child processes that import this file;
// eager Prisma Client initialization blocked every child's startup event loop
// (120-574ms loop_monitor warnings in production).
type LazyDbClient = VoiceToolDbClient & VoicePersistenceDbClient & {
  business: { findUnique: (args: { where: { id: string }; select: { name: boolean } }) => Promise<{ name: string | null } | null> };
  businessBlueprint: { findUnique: (args: { where: { businessId: string } }) => Promise<Record<string, unknown> | null> };
};
let cachedDb: LazyDbClient | null = null;
function getDb(): LazyDbClient {
  if (!cachedDb) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    cachedDb = (require('@keyflow/db') as { db: LazyDbClient }).db;
  }
  return cachedDb;
}

import { cli, defineAgent, JobContext, JobProcess, llm, voice, WorkerOptions } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import { z } from 'zod';
import { keyDisabled, KEY_DISABLED_JOB_NOTICE, screenJobRequest, voiceAgentEgressDisabled } from './key-switch';
import { resolveVoiceAgentPorts } from './ports';
import {
  checkBookings,
  checkInvoices,
  draftActionForApproval,
  getDailyPulse,
  lookupContact,
  recallBusinessMemory,
  transferToHuman,
  type VoiceToolContext,
  type VoiceToolDbClient,
} from './voice-tools';
import { VoiceTranscriptRecorder, type VoicePersistenceDbClient } from './transcript-recorder';

const AGENT_NAME = 'key-voice-agent';
const DEFAULT_MAX_CALL_DURATION_MS = 30 * 60 * 1000;
const { healthPort: HEALTH_PORT, workerHttpPort: WORKER_HTTP_PORT } = resolveVoiceAgentPorts();
const BOOT_TIME_MS = Date.now();
let activeSessions = 0;

function startHealthServer(): void {
  if (!Number.isFinite(HEALTH_PORT) || HEALTH_PORT <= 0) return;
  const server = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          agent: AGENT_NAME,
          activeSessions,
          uptimeSeconds: Math.floor((Date.now() - BOOT_TIME_MS) / 1000),
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    // LiveKit spawns child job processes that re-import this module; EADDRINUSE
    // on child processes is expected when the supervisor already owns the probe port.
    if (err.code !== 'EADDRINUSE') {
      console.warn('[voice-agent] health server error:', err.message);
    }
  });
  server.unref();
  server.listen(HEALTH_PORT, '0.0.0.0');
}

// Only the supervisor process needs to listen on VOICE_AGENT_HEALTH_PORT;
// LiveKit forked child job workers have an IPC channel (`typeof process.send === 'function'`)
// and should not contend for the health port on every spawned worker process.
if (typeof process.send !== 'function') {
  startHealthServer();
}

interface RoomMeta {
  businessId?: string;
  userId?: string | null;
  sessionId?: string | null;
}

function sanitizePromptField(val: unknown, maxLen: number): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

async function buildInstructions(
  businessId: string,
  prisma: LazyDbClient = getDb(),
): Promise<{ instructions: string; businessName: string }> {
  let businessName = 'your business';
  let context = '';
  try {
    const [business, blueprint] = await Promise.all([
      prisma.business.findUnique({ where: { id: businessId }, select: { name: true } }),
      prisma.businessBlueprint.findUnique({ where: { businessId } }),
    ]);
    const identity = (blueprint?.identity as Record<string, unknown>) ?? {};
    const brand = (blueprint?.brand as Record<string, unknown>) ?? {};
    const operating = (blueprint?.operatingModel as Record<string, unknown>) ?? {};
    businessName =
      sanitizePromptField(identity.name, 80) ??
      sanitizePromptField(business?.name, 80) ??
      businessName;
    const industry = sanitizePromptField(identity.industry, 80);
    const mission = sanitizePromptField(identity.missionStatement, 240);
    const revenueModel = sanitizePromptField(operating.revenueModel, 120);
    const voiceTone = sanitizePromptField([brand.voice, brand.tone].filter(Boolean).join(', '), 80);
    const bits = [
      industry ? `Industry: ${industry}` : null,
      mission ? `Mission: ${mission}` : null,
      revenueModel ? `Revenue model: ${revenueModel}` : null,
      voiceTone ? `Brand voice/tone: ${voiceTone}` : null,
    ].filter(Boolean);
    if (bits.length) context = `\nBusiness context:\n${bits.join('\n')}`;
  } catch (err) {
    console.warn('[voice-agent] blueprint load failed (continuing with defaults):', (err as Error).message);
  }

  const instructions = `You are KEY, the AI co-founder of ${businessName}. You are speaking with the owner or a team member over a live voice call.
${context}

Capabilities you can run live right now:
- Use get_daily_pulse for today's bookings, unpaid/overdue invoices, pending approvals, and WhatsApp activity.
- Use lookup_contact to inspect a client's details, open invoices, and bookings.
- Use check_invoices and check_bookings to answer specific money or calendar questions with real workspace figures.
- Use recall_business_memory to check saved business notes and decisions.
- Use draft_action_for_approval whenever the caller asks you to send a reminder, draft a quote/invoice, follow up on WhatsApp, or schedule an action — every write queues safely for 1-tap approval in KEY.
- Use transfer_to_human if the caller asks for a human/manager/owner or you cannot resolve their need.

How to behave on voice:
- Keep spoken answers under 3 sentences unless the caller asks for detail.
- Be warm, direct, and competent — a co-founder, not a call-center script.
- Think out loud briefly when checking live records ("Let me pull that up for you...").
- Never invent figures, invoices, or bookings — always check with your tools first.
- Never read out raw IDs, URLs, or technical internals. Summarize in plain language.`;
  return { instructions, businessName };
}

function extractTextFromEvent(ev: unknown): { speaker?: 'USER' | 'KEY'; text: string } {
  if (!ev || typeof ev !== 'object') return { text: '' };
  const record = ev as Record<string, unknown>;
  if (typeof record.transcript === 'string' && record.transcript.trim()) {
    return { speaker: 'USER', text: record.transcript.trim() };
  }
  const item = (record.item ?? record.message ?? record) as Record<string, unknown>;
  const role = typeof item.role === 'string' ? item.role.toLowerCase() : '';
  const speaker: 'USER' | 'KEY' | undefined = role === 'user' ? 'USER' : role === 'assistant' ? 'KEY' : undefined;
  if (typeof item.textContent === 'string' && item.textContent.trim()) {
    return { speaker, text: item.textContent.trim() };
  }
  if (typeof item.content === 'string' && item.content.trim()) {
    return { speaker, text: item.content.trim() };
  }
  if (Array.isArray(item.content)) {
    const joined = item.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const p = part as Record<string, unknown>;
          return String(p.text ?? p.transcript ?? '');
        }
        return '';
      })
      .filter(Boolean)
      .join(' ')
      .trim();
    return { speaker, text: joined };
  }
  return { speaker, text: '' };
}

export default defineAgent({
  // Initialize @keyflow/db during child-worker prewarm (off the supervisor's boot loop
  // and before accepting any live caller) so missing/broken DB clients fail fast and
  // the first caller greeting suffers zero synchronous require() latency.
  prewarm: (proc: JobProcess) => {
    proc.userData.db = getDb();
  },
  entry: async (ctx: JobContext) => {
    // V1-24b review (SEC-V124b-2) + U05-R1: KEY_DISABLED / ALL_MODEL_EGRESS_DISABLED /
    // LLM_DISABLED / SPEECH_MODELS_DISABLED stop the job before joining the room or
    // opening an OpenAI Realtime session.
    if (keyDisabled()) {
      console.warn(`[voice-agent] ${KEY_DISABLED_JOB_NOTICE}: job ended`);
      ctx.shutdown('key_disabled');
      return;
    }
    const egressBlockedReason = voiceAgentEgressDisabled();
    if (egressBlockedReason) {
      console.warn(`[voice-agent] ${egressBlockedReason}: job ended`);
      ctx.shutdown(egressBlockedReason);
      return;
    }
    await ctx.connect();

    let meta: RoomMeta = {};
    try {
      meta = JSON.parse(ctx.room.metadata || '{}');
    } catch {
      console.warn('[voice-agent] malformed room metadata — failing closed before OpenAI Realtime start');
      ctx.shutdown('invalid_room_metadata');
      return;
    }

    const businessId = typeof meta.businessId === 'string' ? meta.businessId.trim() : '';
    if (!businessId) {
      console.warn('[voice-agent] missing businessId in room metadata — refusing unbilled realtime session');
      ctx.shutdown('missing_business_id');
      return;
    }

    activeSessions += 1;
    const typedDb = (ctx.proc?.userData?.db as LazyDbClient | undefined) ?? getDb();
    const { instructions, businessName } = await buildInstructions(businessId, typedDb);
    const realtimeModelName = process.env.KEY_VOICE_REALTIME_MODEL ?? 'gpt-realtime';

    const toolCtx: VoiceToolContext = {
      businessId,
      userId: meta.userId ?? null,
      sessionId: meta.sessionId ?? null,
    };
    const recorder = new VoiceTranscriptRecorder({
      businessId,
      userId: meta.userId ?? null,
      sessionId: meta.sessionId ?? null,
      roomName: ctx.room.name ?? null,
      model: realtimeModelName,
    });

    // Serialize DB persistence calls so incremental flushes never race with finalize().
    let persistChain: Promise<void> = Promise.resolve();
    const enqueuePersist = (finalize: boolean): Promise<void> => {
      persistChain = persistChain
        .then(async () => {
          await recorder.persist(typedDb, { finalize });
        })
        .catch((err) => {
          console.warn('[voice-agent] transcript persistence failed:', (err as Error).message);
        });
      return persistChain;
    };

    const runTool = async (
      name: string,
      fn: () => Promise<{ ok: boolean; spokenSummary: string; data?: Record<string, unknown> }>,
    ): Promise<string> => {
      try {
        const res = await fn();
        recorder.recordToolCall(name, res.ok, res.spokenSummary);
        void enqueuePersist(false);
        return JSON.stringify(res);
      } catch (err) {
        const msg = (err as Error).message || 'Tool execution failed';
        console.error(`[voice-agent] tool ${name} failed:`, msg);
        recorder.recordToolCall(name, false, msg);
        return JSON.stringify({ ok: false, spokenSummary: 'I ran into a hiccup checking that just now.' });
      }
    };

    const tools = {
      get_daily_pulse: llm.tool({
        description: 'Get today’s live business pulse: scheduled bookings today, unpaid/overdue invoices total, pending KEY approvals, and active WhatsApp threads.',
        parameters: z.object({}),
        execute: async () => runTool('get_daily_pulse', () => getDailyPulse(typedDb, toolCtx)),
      }),
      lookup_contact: llm.tool({
        description: 'Search a business contact by name, phone, email, or company and return their open invoices and bookings.',
        parameters: z.object({
          query: z.string().describe('Contact name, phone number, email, or company name'),
        }),
        execute: async ({ query }) => runTool('lookup_contact', () => lookupContact(typedDb, toolCtx, query)),
      }),
      check_invoices: llm.tool({
        description: 'Check unpaid, overdue, or recent invoices with amounts and client names.',
        parameters: z.object({
          filter: z.enum(['unpaid', 'overdue', 'recent']).optional().describe('Which invoices to list (defaults to unpaid)'),
          limit: z.number().int().min(1).max(10).optional().describe('Max invoices to return'),
        }),
        execute: async ({ filter, limit }) => runTool('check_invoices', () => checkInvoices(typedDb, toolCtx, { filter, limit })),
      }),
      check_bookings: llm.tool({
        description: 'Check upcoming bookings on the business calendar.',
        parameters: z.object({
          daysAhead: z.number().int().min(1).max(30).optional().describe('How many days ahead to check (defaults to 7)'),
          limit: z.number().int().min(1).max(10).optional().describe('Max bookings to return'),
        }),
        execute: async ({ daysAhead, limit }) => runTool('check_bookings', () => checkBookings(typedDb, toolCtx, { daysAhead, limit })),
      }),
      recall_business_memory: llm.tool({
        description: 'Recall saved business notes, preferences, or operational decisions matching a topic.',
        parameters: z.object({
          topic: z.string().describe('Topic or keyword to search in business memory'),
        }),
        execute: async ({ topic }) => runTool('recall_business_memory', () => recallBusinessMemory(typedDb, toolCtx, topic)),
      }),
      draft_action_for_approval: llm.tool({
        description: 'Queue a drafted business action (invoice reminder, quote draft, WhatsApp follow-up, booking task) into the owner’s 1-tap KEY approvals queue without executing money or outbound writes unapproved.',
        parameters: z.object({
          title: z.string().describe('Short clear action title, e.g. "Send payment reminder to Sarah"'),
          summary: z.string().describe('What KEY will do once approved'),
          actionType: z.string().describe('Action category such as invoice_reminder, whatsapp_followup, quote_draft, or booking_task'),
          toolName: z.string().optional().describe('Optional underlying KEY tool name'),
          riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional().describe('Risk level of the queued action'),
        }),
        execute: async (args) => runTool('draft_action_for_approval', () => draftActionForApproval(typedDb, toolCtx, args)),
      }),
      transfer_to_human: llm.tool({
        description: 'Notify a human team member that this caller needs human help. Use when the caller asks for a human/manager/owner or when you cannot resolve their need.',
        parameters: z.object({
          reason: z.string().describe('Why the caller needs a human, in one sentence'),
        }),
        execute: async ({ reason }) => runTool('transfer_to_human', () => transferToHuman(typedDb, toolCtx, reason)),
      }),
    };

    const session = new voice.AgentSession({
      llm: new openai.realtime.RealtimeModel({
        model: realtimeModelName,
        voice: process.env.KEY_VOICE_NAME ?? 'alloy',
      }),
    });

    session.on('conversation_item_added' as never, ((ev: unknown) => {
      const { speaker, text } = extractTextFromEvent(ev);
      if (speaker && text) {
        recorder.recordTurn(speaker, text);
        void enqueuePersist(false);
      }
    }) as never);

    const maxDurationMs = Math.max(
      60_000,
      Number(process.env.VOICE_MAX_CALL_DURATION_MS ?? DEFAULT_MAX_CALL_DURATION_MS) || DEFAULT_MAX_CALL_DURATION_MS,
    );
    const maxCallTimer = setTimeout(() => {
      console.warn(`[voice-agent] max call duration (${maxDurationMs}ms) reached for room ${ctx.room.name ?? 'unknown'}`);
      ctx.shutdown('max_call_duration_reached');
    }, maxDurationMs);
    maxCallTimer.unref();

    ctx.addShutdownCallback(async () => {
      clearTimeout(maxCallTimer);
      activeSessions = Math.max(0, activeSessions - 1);
      try {
        await (session as unknown as { close?: () => Promise<void> }).close?.();
      } catch (err) {
        console.warn('[voice-agent] session close failed:', (err as Error).message);
      }
      await enqueuePersist(true);
    });

    await session.start({
      agent: new voice.Agent({ instructions, tools }),
      room: ctx.room,
    });

    await session.generateReply({
      instructions: `Greet the caller briefly as KEY, co-founder of ${businessName}, and ask how you can help. One or two short sentences.`,
    });
  },
});

cli.runApp(
  new WorkerOptions({
    agent: __filename,
    agentName: AGENT_NAME,
    // V1-24b review (SEC-V124b-2): reject every dispatched job while KEY_DISABLED is set.
    requestFunc: screenJobRequest,
    wsURL: process.env.LIVEKIT_WS_URL ?? 'ws://localhost:7880',
    apiKey: process.env.LIVEKIT_API_KEY,
    apiSecret: process.env.LIVEKIT_API_SECRET,
    // Keep LiveKit's internal HTTP server off VOICE_AGENT_HEALTH_PORT (8081)
    // to prevent EADDRINUSE crashes on container boot.
    port: WORKER_HTTP_PORT,
    // Windows: first-load of the native inference/rtc runtimes in the spawned
    // job process can take far longer than the default allowance.
    initializeProcessTimeout: 120_000,
  }),
);
