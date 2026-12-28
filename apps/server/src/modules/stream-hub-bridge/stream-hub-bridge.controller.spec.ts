import { describe, expect, it, vi } from 'vitest';
import { StreamHubBridgeController } from './stream-hub-bridge.controller';
import { StreamHubBridgeService } from './stream-hub-bridge.service';

describe('StreamHubBridgeController', () => {
  it('delegates status, vitals, sources, and events to the bridge service', async () => {
    const bridge = {
      getStatus: vi.fn().mockResolvedValue({
        available: true,
        hubUrl: 'http://127.0.0.1:4310',
        data: { status: 'ok', storageAdapter: 'sqlite', sourceCount: 2, lastSeq: 10 },
      }),
      getVitals: vi.fn().mockResolvedValue({
        available: true,
        hubUrl: 'http://127.0.0.1:4310',
        data: { host: 'sach', services: [], ollamaModels: ['qwen2.5-coder:7b'] },
      }),
      getSources: vi.fn().mockResolvedValue({
        available: true,
        hubUrl: 'http://127.0.0.1:4310',
        data: { sources: [] },
      }),
      getEvents: vi.fn().mockResolvedValue({
        available: true,
        hubUrl: 'http://127.0.0.1:4310',
        data: { events: [], lastSeq: 10 },
      }),
      askLocalKeyAboutStreams: vi.fn().mockResolvedValue({
        available: true,
        answer: 'All 9 streams healthy.',
        model: 'qwen2.5-coder:7b',
        costUsd: 0,
        latencyMs: 120,
        sourceCount: 9,
        eventCount: 25,
      }),
    } as unknown as StreamHubBridgeService;

    const controller = new StreamHubBridgeController(bridge);
    const status = await controller.getStatus('biz-1');
    expect(status.available).toBe(true);
    expect(bridge.getStatus).toHaveBeenCalledTimes(1);

    await controller.getEvents('biz-1', 'local:api', 'local', 'error', 'ollama', '50');
    expect(bridge.getEvents).toHaveBeenCalledWith({
      sourceId: 'local:api',
      origin: 'local',
      level: 'error',
      q: 'ollama',
      limit: '50',
    });

    const askRes = await controller.askStreams('biz-1', { question: 'Status?' });
    expect(askRes.available).toBe(true);
    expect(askRes.costUsd).toBe(0);
    expect(bridge.askLocalKeyAboutStreams).toHaveBeenCalledWith({
      question: 'Status?',
      sourceId: undefined,
      level: undefined,
    });
  });

  it('degrades gracefully when local Stream Hub is offline', async () => {
    const prevUrl = process.env.STREAM_HUB_URL;
    process.env.STREAM_HUB_URL = 'http://127.0.0.1:1';
    try {
      const service = new StreamHubBridgeService();
      const res = await service.getStatus();
      expect(res.available).toBe(false);
      expect(typeof res.reason).toBe('string');
    } finally {
      if (prevUrl === undefined) {
        delete process.env.STREAM_HUB_URL;
      } else {
        process.env.STREAM_HUB_URL = prevUrl;
      }
    }
  });
});
