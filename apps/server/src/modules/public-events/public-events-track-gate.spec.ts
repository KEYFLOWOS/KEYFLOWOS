import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PublicEventsController } from './public-events.controller';
import { PublicEventsService } from './public-events.service';

/**
 * V1-AR-ACCESS-1 (D-373): POST /public-events/businesses/:businessId/track is
 * unauthenticated, so it records only public storefront engagement.
 *
 * The rule now:
 *   - only the public engagement events the storefront itself sends are taken: storefront.viewed,
 *     product.viewed, service.viewed, cart.created, checkout.started, storefront.shared. A payment is
 *     recorded by the server when it happens (store-order.service), never by the browser;
 *   - the business must have an open storefront (deletedAt null, storeEnabled), the public-surface rule
 *     CatalogService.assertPublicStore applies to the public booking and catalogue routes; otherwise 404,
 *     before anything is read or written;
 *   - the answer names the visitor id and the event id, never the contact id.
 *
 *   PET-01 RED-BEFORE  a non-public type (a payment, an invoice, a deal, a deletion) is refused; nothing is tracked
 *   PET-02             each public engagement type is still tracked
 *   PET-03 RED-BEFORE  the answer has no contactId
 *   PET-04 RED-BEFORE  a business with no open storefront: 404, and no event, contact or timeline write
 *   PET-05             a business with an open storefront is tracked as before
 *   PET-06 RED-BEFORE  a non-string type is refused as invalid_type (not a server error); nothing is tracked
 */

const PUBLIC_TYPES = [
  'storefront.viewed',
  'product.viewed',
  'service.viewed',
  'cart.created',
  'checkout.started',
  'storefront.shared',
] as const;

const FORBIDDEN_TYPES = ['payment.completed', 'invoice.paid', 'payment.received', 'deal.won', 'contact.deleted'] as const;

function controllerWith(track: ReturnType<typeof vi.fn>) {
  return new PublicEventsController({ track } as unknown as PublicEventsService);
}

const req = { headers: {} } as never;
const res = { setHeader: vi.fn() } as never;

describe('V1-AR-ACCESS-1: public event tracking takes public engagement only, for an open storefront (C-2)', () => {
  it.each(FORBIDDEN_TYPES)('PET-01 RED-BEFORE: %s is refused and nothing is tracked', async (type) => {
    const track = vi.fn().mockResolvedValue({ visitorId: 'v_1', contactId: 'c_1', eventId: 'e_1' });
    const answer = await controllerWith(track).track('biz-1', { type }, req, res);
    expect(answer).toMatchObject({ tracked: false });
    expect(track).not.toHaveBeenCalled();
  });

  it.each(PUBLIC_TYPES)('PET-02: %s is still tracked', async (type) => {
    const track = vi.fn().mockResolvedValue({ visitorId: 'v_1', contactId: null, eventId: 'e_1' });
    const answer = await controllerWith(track).track('biz-1', { type }, req, res);
    expect(answer).toMatchObject({ tracked: true, visitorId: 'v_1', eventId: 'e_1' });
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('PET-03 RED-BEFORE: the answer never names the contact id', async () => {
    const track = vi.fn().mockResolvedValue({ visitorId: 'v_1', contactId: 'c_secret', eventId: 'e_1' });
    const answer = await controllerWith(track).track(
      'biz-1',
      { type: 'storefront.viewed', identity: { email: 'a@x.test' } },
      req,
      res,
    );
    expect(answer).not.toHaveProperty('contactId');
    expect(JSON.stringify(answer)).not.toContain('c_secret');
  });

  it.each([[123], [['storefront.viewed']], [{ x: 1 }]])('PET-06 RED-BEFORE: type %j is refused as invalid_type, not a server error', async (type) => {
    const track = vi.fn().mockResolvedValue({ visitorId: 'v_1', contactId: null, eventId: 'e_1' });
    const answer = await controllerWith(track).track('biz-1', { type } as never, req, res);
    expect(answer).toEqual({ tracked: false, reason: 'invalid_type' });
    expect(track).not.toHaveBeenCalled();
  });

  function serviceWith(storefront: { id: string } | null) {
    const service = Object.create(PublicEventsService.prototype) as PublicEventsService;
    const model = () => ({
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'row_1' }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      upsert: vi.fn().mockResolvedValue({}),
    });
    const publicVisitorEvent = { ...model(), create: vi.fn().mockResolvedValue({ id: 'e_1' }) };
    const prisma = {
      client: {
        business: { ...model(), findFirst: vi.fn().mockResolvedValue(storefront) },
        publicVisitorEvent,
        publicVisitor: model(),
        contact: model(),
      },
    };
    const crm = { findOrCreateContact: vi.fn().mockResolvedValue({ id: 'c_new' }) };
    const timeline = new Proxy({} as Record<string, ReturnType<typeof vi.fn>>, {
      get: (t, prop) => {
        if (typeof prop !== 'string' || prop === 'then') return undefined;
        t[prop] ??= vi.fn().mockResolvedValue({});
        return t[prop];
      },
    });
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    Object.assign(service as object, { prisma, crm, timeline, logger });
    return { service, prisma, crm, timeline };
  }

  it('PET-04 RED-BEFORE: a business with no open storefront is a 404, and nothing is written', async () => {
    const { service, prisma, crm } = serviceWith(null);
    await expect(
      service.track({
        businessId: 'biz-private',
        visitorId: null,
        type: 'storefront.viewed',
        identity: { email: 'a@x.test' },
      } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.client.business.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.client.business.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'biz-private',
      deletedAt: null,
      storeEnabled: true,
    });
    expect(prisma.client.publicVisitorEvent.create).not.toHaveBeenCalled();
    expect(crm.findOrCreateContact).not.toHaveBeenCalled();
  });

  it('PET-05: a business with an open storefront records the anonymous event', async () => {
    const { service, prisma } = serviceWith({ id: 'biz-store' });
    const result = await service.track({ businessId: 'biz-store', visitorId: 'v_1', type: 'storefront.viewed' } as never);
    expect(result.eventId).toBe('e_1');
    expect(prisma.client.publicVisitorEvent.create).toHaveBeenCalledTimes(1);
  });
});
