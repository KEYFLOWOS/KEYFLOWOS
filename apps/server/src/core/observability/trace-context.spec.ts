import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import {
  buildOutboundTraceHeaders,
  createTraceContextFromHeaders,
  formatTraceparent,
  getCurrentCorrelationId,
  getCurrentSpanId,
  getCurrentTraceId,
  getTraceContext,
  parseTraceparent,
  runWithTraceContext,
  sanitizeCorrelationId,
} from './trace-context';
import { CorrelationIdMiddleware } from '../middleware/correlation-id.middleware';

describe('W3C Trace Context (Dapper / OpenTelemetry) propagation', () => {
  it('parses valid W3C traceparent headers and preserves traceId + flags', () => {
    const valid = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const parsed = parseTraceparent(valid);
    expect(parsed).toEqual({
      version: '00',
      traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
      parentId: '00f067aa0ba902b7',
      traceFlags: '01',
    });
  });

  it('rejects malformed, version-ff, all-zero, and CR/LF-injected traceparent headers', () => {
    expect(parseTraceparent(undefined)).toBeNull();
    expect(parseTraceparent('')).toBeNull();
    expect(parseTraceparent('ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01')).toBeNull();
    expect(parseTraceparent('00-00000000000000000000000000000000-00f067aa0ba902b7-01')).toBeNull();
    expect(parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01')).toBeNull();
    expect(parseTraceparent('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01\r\nX-Evil: 1')).toBeNull();
  });

  it('sanitizes X-Request-ID against header injection and oversized payloads', () => {
    expect(sanitizeCorrelationId('req_123-abc')).toBe('req_123-abc');
    const injected = sanitizeCorrelationId('abc\r\nSet-Cookie: evil=1');
    expect(injected).not.toContain('\r');
    expect(injected).not.toContain('\n');
    expect(injected).toMatch(/^[0-9a-f-]{36}$/);

    const oversized = sanitizeCorrelationId('x'.repeat(256));
    expect(oversized.length).toBeLessThanOrEqual(128);
  });

  it('isolates concurrent async requests via AsyncLocalStorage and mints distinct child spans', async () => {
    const ctxA = createTraceContextFromHeaders({
      traceparent: '00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-1111111111111111-01',
      tracestate: 'kf=tenantA',
      'x-request-id': 'corr-A',
    });
    const ctxB = createTraceContextFromHeaders({
      traceparent: '00-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-2222222222222222-00',
      tracestate: 'kf=tenantB',
      'x-request-id': 'corr-B',
    });

    const [resA, resB] = await Promise.all([
      runWithTraceContext(ctxA, async () => {
        await new Promise((r) => setTimeout(r, 10));
        const outbound = buildOutboundTraceHeaders();
        const parsedOut = parseTraceparent(outbound.traceparent);
        return {
          traceId: getCurrentTraceId(),
          spanId: getCurrentSpanId(),
          corr: getCurrentCorrelationId(),
          outbound,
          parsedOut,
        };
      }),
      runWithTraceContext(ctxB, async () => {
        await new Promise((r) => setTimeout(r, 5));
        const outbound = buildOutboundTraceHeaders();
        const parsedOut = parseTraceparent(outbound.traceparent);
        return {
          traceId: getCurrentTraceId(),
          spanId: getCurrentSpanId(),
          corr: getCurrentCorrelationId(),
          outbound,
          parsedOut,
        };
      }),
    ]);

    expect(resA.traceId).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(resB.traceId).toBe('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    expect(resA.corr).toBe('corr-A');
    expect(resB.corr).toBe('corr-B');
    expect(resA.parsedOut?.traceId).toBe(resA.traceId);
    expect(resA.parsedOut?.parentId).not.toBe(resA.spanId);
    expect(resA.outbound.tracestate).toBe('kf=tenantA');
    expect(resB.parsedOut?.traceId).toBe(resB.traceId);
    expect(resB.parsedOut?.traceFlags).toBe('00');
  });

  it('CorrelationIdMiddleware populates req/res headers and scopes AsyncLocalStorage for downstream handlers', () => {
    const mw = new CorrelationIdMiddleware();
    const headersMap = new Map<string, string>();
    const req = {
      headers: {
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
        tracestate: 'vendor=k1',
        'x-request-id': 'req-42',
      },
    } as unknown as Request;
    const res = {
      setHeader: vi.fn((k: string, v: string) => {
        headersMap.set(k.toLowerCase(), v);
      }),
    } as unknown as Response;

    let observedInNext: ReturnType<typeof getTraceContext>;
    mw.use(req, res, () => {
      observedInNext = getTraceContext();
    });

    expect(req.correlationId).toBe('req-42');
    expect(req.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(req.spanId).toMatch(/^[0-9a-f]{16}$/);
    expect(req.spanId).not.toBe('00f067aa0ba902b7');
    expect(req.traceparent).toBe(
      formatTraceparent({
        traceId: req.traceId!,
        spanId: req.spanId!,
        traceFlags: '01',
      }),
    );
    expect(headersMap.get('x-request-id')).toBe('req-42');
    expect(headersMap.get('traceparent')).toBe(req.traceparent);
    expect(headersMap.get('tracestate')).toBe('vendor=k1');
    expect(observedInNext?.traceId).toBe('4bf92f3577b34da6a3ce929d0e0e4736');
    expect(observedInNext?.parentSpanId).toBe('00f067aa0ba902b7');
  });
});
