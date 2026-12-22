/**
 * FU-KTDH-PHONE-SIGHT-AGE: PhoneVoiceService bounds the age of the KeyToolSight
 * carried on a live CallContext so long calls re-resolve once CARRIED_SIGHT_MAX_AGE_MS
 * elapses or invalidateKeyToolSight(businessId) fires.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CARRIED_SIGHT_MAX_AGE_MS,
  invalidateKeyToolSight,
  keyToolSightFrom,
  type KeyToolSight,
} from '../ai/key-tool-sight';
import { PhoneVoiceService } from './phone-voice.service';
import type { HttpAdapterHost } from '@nestjs/core';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { FlowOrchestratorService } from '../ai/flow-orchestrator.service';
import type { RealtimeBridgeService } from './realtime-bridge.service';

type PhoneServicePrivate = {
  executeVoiceTool: (
    businessId: string,
    name: string,
    args: Record<string, unknown>,
    ctx: {
      streamSid: string;
      callSid: string;
      businessId: string;
      send: (b64: string) => void;
      close: () => void;
      transcript: Array<{ role: 'user' | 'assistant'; text: string }>;
      toolSight?: KeyToolSight;
      noHandoffNext?: string;
    },
  ) => Promise<unknown>;
};

describe('FU-KTDH-PHONE-SIGHT-AGE: PhoneVoiceService carried sight freshness', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function makeService() {
    const toolSightFor = vi.fn<() => Promise<KeyToolSight>>();
    const executeToolByName = vi.fn(async () => ({ ok: true }));
    const httpAdapterHost = {} as unknown as HttpAdapterHost;
    const bridge = {} as unknown as RealtimeBridgeService;
    const prisma = { client: {} } as unknown as PrismaService;
    const flow = { toolSightFor, executeToolByName } as unknown as FlowOrchestratorService;
    const svc = new PhoneVoiceService(httpAdapterHost, bridge, flow, prisma);
    return { svc: svc as unknown as PhoneServicePrivate, toolSightFor, executeToolByName };
  }

  it('reuses a fresh carried sight within CARRIED_SIGHT_MAX_AGE_MS and refreshes once expired or invalidated', async () => {
    vi.useFakeTimers();
    const initialSight = keyToolSightFrom('biz_phone_age', ['helpdesk'], {});
    const { svc, toolSightFor, executeToolByName } = makeService();

    const ctx = {
      streamSid: 'MZ_age_1',
      callSid: 'CA_age_1',
      businessId: 'biz_phone_age',
      send: vi.fn(),
      close: vi.fn(),
      transcript: [],
      toolSight: initialSight,
    };

    // 1. Fresh within CARRIED_SIGHT_MAX_AGE_MS -> carried sight reused without calling toolSightFor.
    vi.advanceTimersByTime(CARRIED_SIGHT_MAX_AGE_MS - 1);
    await svc.executeVoiceTool('biz_phone_age', 'helpdesk_create_ticket', { subject: 'Question' }, ctx);
    expect(toolSightFor).not.toHaveBeenCalled();
    expect(executeToolByName).toHaveBeenLastCalledWith(
      'biz_phone_age',
      'helpdesk_create_ticket',
      { subject: 'Question' },
      expect.objectContaining({ surface: 'PHONE_STREAM', toolSight: initialSight }),
    );

    // 2. Aged past CARRIED_SIGHT_MAX_AGE_MS -> re-resolved via toolSightFor and stored on ctx with fresh timestamp.
    vi.advanceTimersByTime(1);
    let refreshedSight!: KeyToolSight;
    toolSightFor.mockImplementationOnce(async () => {
      refreshedSight = keyToolSightFrom('biz_phone_age', [], {});
      return refreshedSight;
    });
    await svc.executeVoiceTool('biz_phone_age', 'helpdesk_create_ticket', { subject: 'Follow-up' }, ctx);
    expect(toolSightFor).toHaveBeenCalledTimes(1);
    expect(toolSightFor).toHaveBeenCalledWith('biz_phone_age');
    expect(ctx.toolSight).toBe(refreshedSight);
    expect(executeToolByName).toHaveBeenLastCalledWith(
      'biz_phone_age',
      'helpdesk_create_ticket',
      { subject: 'Follow-up' },
      expect.objectContaining({ surface: 'PHONE_STREAM', toolSight: refreshedSight }),
    );

    // 3. Invalidated well within TTL (only 10ms after refreshedSight was built) -> immediately re-resolved.
    vi.advanceTimersByTime(5);
    invalidateKeyToolSight('biz_phone_age');
    vi.advanceTimersByTime(5);
    let postInvSight!: KeyToolSight;
    toolSightFor.mockImplementationOnce(async () => {
      postInvSight = keyToolSightFrom('biz_phone_age', [], {});
      return postInvSight;
    });
    await svc.executeVoiceTool('biz_phone_age', 'helpdesk_create_ticket', { subject: 'After invalidation' }, ctx);
    expect(toolSightFor).toHaveBeenCalledTimes(2);
    expect(ctx.toolSight).toBe(postInvSight);
    expect(executeToolByName).toHaveBeenLastCalledWith(
      'biz_phone_age',
      'helpdesk_create_ticket',
      { subject: 'After invalidation' },
      expect.objectContaining({ surface: 'PHONE_STREAM', toolSight: postInvSight }),
    );
  });
});
