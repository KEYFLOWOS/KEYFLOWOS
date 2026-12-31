import { describe, it, expect } from 'vitest';
import { canReadStreamEvent, type StreamEnvelope } from './event-stream.service';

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
});
