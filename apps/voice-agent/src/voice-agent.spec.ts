import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cli, defineAgent, voice, WorkerOptions } from '@livekit/agents';
import * as openai from '@livekit/agents-plugin-openai';
import {
  keyDisabled,
  screenJobRequest,
  voiceAgentEgressDisabled,
  type JobRequestLike,
} from './key-switch.js';
import { resolveVoiceAgentPorts } from './ports.js';
import {
  MAX_VOICE_TRANSCRIPT_CHARS,
  MAX_VOICE_TURNS,
  VoiceTranscriptRecorder,
  type VoicePersistenceDbClient,
} from './transcript-recorder.js';

describe('W03 voice-agent LiveKit + OpenTelemetry runtime boot contract', () => {
  it('loads @livekit/agents and @livekit/agents-plugin-openai cleanly under OTel SDK v2', () => {
    assert.equal(typeof defineAgent, 'function');
    assert.equal(typeof WorkerOptions, 'function');
    assert.equal(typeof cli.runApp, 'function');
    assert.equal(typeof voice.AgentSession, 'function');
    assert.equal(typeof openai.realtime.RealtimeModel, 'function');
  });

  it('keeps LiveKit WorkerOptions HTTP port distinct from VOICE_AGENT_HEALTH_PORT (prevents EADDRINUSE on 8081)', () => {
    const defaults = resolveVoiceAgentPorts({});
    assert.equal(defaults.healthPort, 8081);
    assert.equal(defaults.workerHttpPort, 8082);
    assert.notEqual(defaults.healthPort, defaults.workerHttpPort);

    const collided = resolveVoiceAgentPorts({
      VOICE_AGENT_HEALTH_PORT: '8081',
      LIVEKIT_WORKER_HTTP_PORT: '8081',
    });
    assert.equal(collided.healthPort, 8081);
    assert.equal(collided.workerHttpPort, 8082);

    const opts = new WorkerOptions({ agent: __filename, port: defaults.workerHttpPort });
    assert.equal(opts.port, 8082);
  });
});

describe('W03 voice-agent kill-switch & egress guards (key-switch.ts)', () => {
  it('evaluates KEY_DISABLED and U05-R1 model egress switches case-insensitively', () => {
    assert.equal(keyDisabled({}), false);
    assert.equal(keyDisabled({ KEY_DISABLED: 'false' }), false);
    assert.equal(keyDisabled({ KEY_DISABLED: ' TRUE ' }), true);
    assert.equal(keyDisabled({ KEY_DISABLED: '1' }), true);

    assert.equal(voiceAgentEgressDisabled({}), null);
    assert.equal(voiceAgentEgressDisabled({ KEY_DISABLED: 'true' }), 'key_disabled');
    assert.equal(
      voiceAgentEgressDisabled({ ALL_MODEL_EGRESS_DISABLED: '1' }),
      'all_model_egress_disabled',
    );
    assert.equal(voiceAgentEgressDisabled({ LLM_DISABLED: 'True' }), 'llm_disabled');
    assert.equal(
      voiceAgentEgressDisabled({ SPEECH_MODELS_DISABLED: ' 1 ' }),
      'speech_models_disabled',
    );
  });

  it('rejects LiveKit job requests when any egress kill-switch is active and accepts when clear', async () => {
    let accepted = 0;
    let rejected = 0;
    const req: JobRequestLike = {
      accept: async () => {
        accepted += 1;
      },
      reject: async () => {
        rejected += 1;
      },
    };

    await screenJobRequest(req, { SPEECH_MODELS_DISABLED: 'true' });
    assert.equal(accepted, 0);
    assert.equal(rejected, 1);

    await screenJobRequest(req, {});
    assert.equal(accepted, 1);
    assert.equal(rejected, 1);
  });
});

describe('W03 voice-agent transcript, tool-call & metering recorder', () => {
  it('records turns, deduplicates identical turns within 5s, and caps at MAX_VOICE_TURNS', () => {
    const rec = new VoiceTranscriptRecorder({
      businessId: 'biz_1',
      model: 'gpt-realtime',
      startedAtMs: 1_700_000_000_000,
    });

    const t0 = new Date(1_700_000_000_000);
    const t2s = new Date(1_700_000_002_000);
    const t7s = new Date(1_700_000_007_000);

    rec.recordTurn('USER', '   ', t0);
    rec.recordTurn('USER', 'Show my invoices', t0);
    rec.recordTurn('USER', 'Show my invoices', t2s); // deduplicated (<5s)
    rec.recordTurn('USER', 'Show my invoices', t7s); // kept (>=5s)
    rec.recordTurn('KEY', 'You have 3 open invoices.', t7s);

    assert.equal(rec.getTurns().length, 3);
    assert.match(rec.buildSummary(), /"Show my invoices"/);
    assert.match(rec.buildSummary(), /3 turns/);

    // Fill beyond MAX_VOICE_TURNS to prove cap enforcement
    for (let i = 0; i < MAX_VOICE_TURNS + 20; i += 1) {
      rec.recordTurn('KEY', `turn-${i}`, new Date(1_700_000_010_000 + i * 10_000));
    }
    assert.equal(rec.getTurns().length, MAX_VOICE_TURNS);
    assert.ok(rec.formatTranscript().length <= MAX_VOICE_TRANSCRIPT_CHARS);
  });

  it('estimates realtime session cost and credits deterministically', () => {
    const startedAtMs = 1_700_000_000_000;
    const rec = new VoiceTranscriptRecorder({
      businessId: 'biz_1',
      model: 'gpt-realtime',
      startedAtMs,
    });

    const cost = rec.estimateSessionCost(startedAtMs + 120_000); // 2 minutes
    assert.equal(cost.durationSeconds, 120);
    assert.equal(cost.estimatedCostUsd, 0.12);
    assert.equal(cost.creditsUsed, 6);
  });

  it('fails closed on empty businessId or unmatched roomName (never overwrites unrelated sessions)', async () => {
    const updates: unknown[] = [];
    const db: VoicePersistenceDbClient = {
      voiceSession: {
        findFirst: async () => null,
        findMany: async () => [
          { id: 'sess_other', commandItems: [{ roomName: 'room-unrelated' }] },
        ],
        update: async (args) => {
          updates.push(args);
        },
        updateMany: async (args) => {
          updates.push(args);
        },
      },
      aiUsageLog: {
        create: async () => undefined,
      },
    };

    const emptyBiz = new VoiceTranscriptRecorder({
      businessId: '   ',
      roomName: 'room-target',
      model: 'gpt-realtime',
    });
    const r0 = await emptyBiz.persist(db, { finalize: true });
    assert.deepEqual(r0, { persistedSessionId: null, usageLogged: false });

    const unmatchedRoom = new VoiceTranscriptRecorder({
      businessId: 'biz_1',
      roomName: 'room-target',
      model: 'gpt-realtime',
    });
    const r1 = await unmatchedRoom.persist(db, { finalize: false });
    assert.equal(r1.persistedSessionId, null);
    assert.equal(updates.length, 0);
  });

  it('persists matched tenant session and writes idempotent AiUsageLog once on finalize', async () => {
    const updatedPayloads: Array<Record<string, unknown>> = [];
    const usagePayloads: Array<Record<string, unknown>> = [];
    let failFirstUsageWrite = true;

    const db: VoicePersistenceDbClient = {
      voiceSession: {
        findFirst: async (args) => {
          const where = args.where as { id?: string; businessId?: string };
          if (where.id === 'sess_42' && where.businessId === 'biz_42') {
            return { id: 'sess_42' };
          }
          return null;
        },
        update: async () => undefined,
        updateMany: async (args) => {
          updatedPayloads.push(args);
        },
      },
      aiUsageLog: {
        create: async (args) => {
          if (failFirstUsageWrite) {
            failFirstUsageWrite = false;
            throw new Error('transient DB timeout');
          }
          usagePayloads.push(args);
        },
      },
    };

    const rec = new VoiceTranscriptRecorder({
      businessId: 'biz_42',
      userId: 'user_7',
      sessionId: 'sess_42',
      roomName: 'kf-room-42',
      model: 'gpt-realtime',
      startedAtMs: 1_700_000_000_000,
    });
    rec.recordTurn('USER', 'Create invoice for Acme');
    rec.recordToolCall('create_invoice', true, 'Draft #104 created');

    // First finalize throws on usage write — must NOT mark usageRecorded=true
    await assert.rejects(
      () => rec.persist(db, { finalize: true, endedAt: new Date(1_700_000_060_000) }),
      /transient DB timeout/,
    );

    // Retry succeeds and logs usage once
    const res1 = await rec.persist(db, { finalize: true, endedAt: new Date(1_700_000_060_000) });
    assert.deepEqual(res1, { persistedSessionId: 'sess_42', usageLogged: true });
    assert.equal(usagePayloads.length, 1);

    // Second finalize is strictly idempotent (does NOT double-bill AiUsageLog)
    const res2 = await rec.persist(db, { finalize: true, endedAt: new Date(1_700_000_060_000) });
    assert.deepEqual(res2, { persistedSessionId: 'sess_42', usageLogged: false });
    assert.equal(usagePayloads.length, 1);
    assert.ok(updatedPayloads.length >= 2);
  });
});
