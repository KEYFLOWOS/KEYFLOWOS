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
import * as path from 'path';

// Env: prefer the repo-root .env over any inherited shell/user env (a stale
// Windows user-level DATABASE_URL points at the wrong database).
dotenv.config({
  path: [path.resolve(process.cwd(), '../../.env'), path.resolve(__dirname, '../../../.env'), '.env'],
  override: true,
});

// The valid OpenAI key lives in .env as AI_INTEGRATIONS_OPENAI_API_KEY; a stale
// user-level OPENAI_API_KEY may exist in the shell env, so overwrite unconditionally.
if (process.env.AI_INTEGRATIONS_OPENAI_API_KEY) {
  process.env.OPENAI_API_KEY = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
}

// @keyflow/db reads DATABASE_URL at import time — require it only after env is set.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { db } = require('@keyflow/db');

import { cli, defineAgent, JobContext, llm, voice, WorkerOptions } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import { z } from 'zod';
import { keyDisabled, KEY_DISABLED_JOB_NOTICE, screenJobRequest, voiceAgentEgressDisabled } from './key-switch';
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

interface RoomMeta {
  businessId?: string;
  userId?: string | null;
  sessionId?: string | null;
}

async function buildInstructions(businessId: string | undefined): Promise<{ instructions: string; businessName: string }> {
  let businessName = 'your business';
  let context = '';
  if (businessId) {
    try {
      const [business, blueprint] = await Promise.all([
        db.business.findUnique({ where: { id: businessId }, select: { name: true } }),
        db.businessBlueprint.findUnique({ where: { businessId } }),
      ]);
      const identity = (blueprint?.identity as Record<string, unknown>) ?? {};
      const brand = (blueprint?.brand as Record<string, unknown>) ?? {};
      const operating = (blueprint?.operatingModel as Record<string, unknown>) ?? {};
      businessName = (identity.name as string) ?? business?.name ?? businessName;
      const bits = [
        identity.industry ? `Industry: ${identity.industry}` : null,
        identity.missionStatement ? `Mission: ${identity.missionStatement}` : null,
        operating.revenueModel ? `Revenue model: ${operating.revenueModel}` : null,
        brand.voice || brand.tone ? `Brand voice/tone: ${[brand.voice, brand.tone].filter(Boolean).join(', ')}` : null,
      ].filter(Boolean);
      if (bits.length) context = `\nBusiness context:\n${bits.join('\n')}`;
    } catch (err) {
      console.warn('[voice-agent] blueprint load failed (continuing with defaults):', (err as Error).message);
    }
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
    try { meta = JSON.parse(ctx.room.metadata || '{}'); } catch { /* no metadata */ }
    const { instructions, businessName } = await buildInstructions(meta.businessId);
    const realtimeModelName = process.env.KEY_VOICE_REALTIME_MODEL ?? 'gpt-realtime';

    const toolCtx: VoiceToolContext = {
      businessId: meta.businessId ?? null,
      userId: meta.userId ?? null,
      sessionId: meta.sessionId ?? null,
    };
    const typedDb = db as unknown as VoiceToolDbClient & VoicePersistenceDbClient;
    const recorder = new VoiceTranscriptRecorder({
      businessId: meta.businessId ?? '',
      userId: meta.userId ?? null,
      sessionId: meta.sessionId ?? null,
      roomName: ctx.room.name ?? null,
      model: realtimeModelName,
    });

    const persistQuietly = async (finalize: boolean) => {
      if (!meta.businessId) return;
      try {
        await recorder.persist(typedDb, { finalize });
      } catch (err) {
        console.warn('[voice-agent] transcript persistence failed:', (err as Error).message);
      }
    };

    const runTool = async (
      name: string,
      fn: () => Promise<{ ok: boolean; spokenSummary: string; data?: Record<string, unknown> }>,
    ): Promise<string> => {
      try {
        const res = await fn();
        recorder.recordToolCall(name, res.ok, res.spokenSummary);
        void persistQuietly(false);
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

    session.on('user_input_transcribed' as never, ((ev: unknown) => {
      const { text } = extractTextFromEvent(ev);
      if (text) {
        recorder.recordTurn('USER', text);
        void persistQuietly(false);
      }
    }) as never);

    session.on('conversation_item_added' as never, ((ev: unknown) => {
      const { speaker, text } = extractTextFromEvent(ev);
      if (speaker && text) {
        recorder.recordTurn(speaker, text);
        void persistQuietly(false);
      }
    }) as never);

    session.on('agent_speech_committed' as never, ((ev: unknown) => {
      const { text } = extractTextFromEvent(ev);
      if (text) {
        recorder.recordTurn('KEY', text);
        void persistQuietly(false);
      }
    }) as never);

    ctx.addShutdownCallback(async () => {
      await persistQuietly(true);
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
    // Windows: first-load of the native inference/rtc runtimes in the spawned
    // job process can take far longer than the default allowance.
    initializeProcessTimeout: 120_000,
  }),
);
