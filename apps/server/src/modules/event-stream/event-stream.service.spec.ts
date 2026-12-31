import { describe, it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import {
  canReadStreamEvent,
  EventStreamService,
  SSE_REDIS_PUBSUB_CHANNEL,
  type StreamEnvelope,
} from './event-stream.service';

function makeEnvelope(type: string, payload: Record<string, unknown> = {}): StreamEnvelope {
  return {
    data: {
      type,
      timestamp: '2026-12-27T00:00:00.000Z',
      businessId: 'biz_1',
      payload,
    },
  };
}

describe('SEC-SWEEP-1 EventStreamService canReadStreamEvent: fail-closed SSE module-sight & secret backstop', () => {
  const fullSight = () => true;
  const noSight = () => false;

  it('fails closed on malformed envelopes and unconditionally blocks secrets even for full-sight callers', () => {
    expect(canReadStreamEvent(null as never, fullSight)).toBe(false);
    expect(canReadStreamEvent({ data: { type: '', timestamp: '', businessId: 'b', payload: {} } }, fullSight)).toBe(false);

    expect(
      canReadStreamEvent(
        makeEnvelope('task.created', { taskType: 'ContactTask', note: 'api_key=sk-live-secret-123456' }),
        fullSight,
      ),
    ).toBe(false);
  });

  it('enforces module sight on task.*, content_request.*, and money/expense backstops', () => {
    const crmOnlySight = (mod: string) => mod === 'operations' || mod === 'crm';
    const contentOnlySight = (mod: string) => mod === 'content';

    expect(
      canReadStreamEvent(makeEnvelope('task.created', { taskType: 'ContactTask', title: 'Follow up' }), crmOnlySight),
    ).toBe(true);
    expect(
      canReadStreamEvent(makeEnvelope('task.created', { taskType: 'ProjectTask', title: 'Build site' }), crmOnlySight),
    ).toBe(false);
    expect(
      canReadStreamEvent(makeEnvelope('task.created', { taskType: 'UnknownTask' }), fullSight),
    ).toBe(false);

    expect(canReadStreamEvent(makeEnvelope('content_request.created', { title: 'Post' }), contentOnlySight)).toBe(true);
    expect(canReadStreamEvent(makeEnvelope('content_request.created', { title: 'Post' }), noSight)).toBe(false);

    // Money backstop denies revenue content to non-revenue callers
    expect(
      canReadStreamEvent(
        makeEnvelope('task.created', { taskType: 'ContactTask', note: 'Collect invoice $450.00' }),
        crmOnlySight,
      ),
    ).toBe(false);
  });

  it('Wave 8: fans out SSE events across pods via Redis Pub/Sub with origin deduplication and per-subscriber sight enforcement', async () => {
    const broker = new EventEmitter();
    const makeRedis = () => {
      const sub = Object.assign(new EventEmitter(), {
        subscribe: async (ch: string) => {
          broker.on(ch, (msg: string) => sub.emit('message', ch, msg));
          return 1;
        },
        unsubscribe: async () => 0,
        quit: async () => 'OK',
      });
      return {
        publish: async (ch: string, msg: string) => {
          broker.emit(ch, msg);
          return 1;
        },
        createSubscriber: () => sub,
      } as any;
    };

    const podA = new EventStreamService(makeRedis());
    const podB = new EventStreamService(makeRedis());
    podA.onModuleInit();
    podB.onModuleInit();

    const receivedOnA: StreamEnvelope[] = [];
    const receivedOnB: StreamEnvelope[] = [];
    const receivedOnOtherTenant: StreamEnvelope[] = [];

    const subA = podA.subscribe('biz_1', (env) => canReadStreamEvent(env, () => true));
    const subB = podB.subscribe('biz_1', (env) => canReadStreamEvent(env, (m) => m === 'operations' || m === 'crm'));
    const subOther = podB.subscribe('biz_2', (env) => canReadStreamEvent(env, () => true));

    subA.observable.subscribe((e) => receivedOnA.push(e));
    subB.observable.subscribe((e) => receivedOnB.push(e));
    subOther.observable.subscribe((e) => receivedOnOtherTenant.push(e));

    // Broadcast on Pod A -> Pod A gets it ONCE (origin dedup), Pod B gets it via Redis Pub/Sub, biz_2 gets NOTHING!
    podA.broadcast('biz_1', 'task.assigned', { taskType: 'ContactTask', taskId: 't-1' });
    // Secret event -> blocked on Pod B even though delivered over Redis Pub/Sub!
    podA.broadcast('biz_1', 'task.assigned', { taskType: 'ContactTask', note: 'api_key=sk-secret-999' });

    await new Promise((r) => setTimeout(r, 20));

    expect(SSE_REDIS_PUBSUB_CHANNEL).toBe('kf:sse:events:v1');
    expect(receivedOnA).toHaveLength(1);
    expect(receivedOnB).toHaveLength(1);
    expect(receivedOnB[0].data.payload.taskId).toBe('t-1');
    expect(receivedOnOtherTenant).toHaveLength(0);

    subA.cleanup();
    subB.cleanup();
    subOther.cleanup();
    await podA.onModuleDestroy();
    await podB.onModuleDestroy();
  });
});
