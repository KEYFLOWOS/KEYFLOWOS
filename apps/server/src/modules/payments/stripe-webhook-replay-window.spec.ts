import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { PaymentsService } from './payments.service';

function makeService() {
  const prisma = {
    client: {
      webhookEvent: {
        create: vi.fn().mockResolvedValue({ id: 'we_1' }),
      },
    },
  } as any;
  const invoiceWorkflow = { reconcileFromPayments: vi.fn().mockResolvedValue(undefined) } as any;
  const postingService = { post: vi.fn().mockResolvedValue(undefined) } as any;
  return new PaymentsService(
    prisma,
    undefined as never,
    invoiceWorkflow,
    postingService,
  );
}

function signStripe(rawPayload: string, secret: string, timestampSec: number): string {
  const sig = createHmac('sha256', secret)
    .update(`${timestampSec}.${rawPayload}`)
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

describe('AUDIT-P0-WAVE-1: Stripe webhook 300-second replay-window enforcement', () => {
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
  });

  it('rejects a validly signed Stripe webhook whose timestamp is older than 300 seconds', async () => {
    const secret = 'whsec_test_replay_window';
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    const svc = makeService();
    const rawPayload = JSON.stringify({ id: 'evt_stale_1', type: 'payment_intent.created', data: { object: {} } });
    const staleTs = Math.floor(Date.now() / 1000) - 301;
    const sig = signStripe(rawPayload, secret, staleTs);

    expect((svc as any).verifyStripeSignature(rawPayload, sig, secret)).toBe(false);
    await expect(svc.handleStripeWebhook(rawPayload, sig)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a validly signed Stripe webhook whose timestamp is more than 300 seconds in the future', () => {
    const secret = 'whsec_test_replay_window';
    const svc = makeService();
    const rawPayload = JSON.stringify({ id: 'evt_future_1', type: 'payment_intent.created', data: { object: {} } });
    const futureTs = Math.floor(Date.now() / 1000) + 301;
    const sig = signStripe(rawPayload, secret, futureTs);

    expect((svc as any).verifyStripeSignature(rawPayload, sig, secret)).toBe(false);
  });

  it('rejects non-numeric timestamp values even if HMAC matches', () => {
    const secret = 'whsec_test_replay_window';
    const svc = makeService();
    const rawPayload = '{}';
    const ts = '12345abc';
    const hmac = createHmac('sha256', secret).update(`${ts}.${rawPayload}`).digest('hex');

    expect((svc as any).verifyStripeSignature(rawPayload, `t=${ts},v1=${hmac}`, secret)).toBe(false);
  });

  it('accepts a validly signed Stripe webhook within the 300-second tolerance window', () => {
    const secret = 'whsec_test_replay_window';
    const svc = makeService();
    const rawPayload = JSON.stringify({ id: 'evt_fresh_1', type: 'payment_intent.created', data: { object: {} } });
    const freshTs = Math.floor(Date.now() / 1000) - 10;
    const sig = signStripe(rawPayload, secret, freshTs);

    expect((svc as any).verifyStripeSignature(rawPayload, sig, secret)).toBe(true);
  });
});
