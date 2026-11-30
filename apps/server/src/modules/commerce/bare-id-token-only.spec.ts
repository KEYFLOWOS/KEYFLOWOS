/**
 * V1-AR-ACCESS-2 (AR-04, owner ruling D-374): a customer opens an invoice only
 * through its payment-link token. The bare-id public routes (the invoice read,
 * the status poll, the gateway list and the generic checkout's invoice
 * payables) all pass CommerceService.isBareIdPublicAccessOpen; it is open only
 * while the invoice has a live link of its own tenant. An invoice that never
 * had a link answers like an unknown id. The operator branch of the read is
 * unchanged.
 */
import { describe, it, expect, vi } from 'vitest';
import { CommerceService } from './commerce.service';

const INVOICE = 'inv_ar04';
const BIZ = 'biz_ar04';

function serviceWith(links: Array<{ active: boolean; expiresAt: Date | null }>) {
  const prisma = {
    client: {
      invoice: { findUnique: vi.fn(async () => ({ businessId: BIZ })) },
      paymentLink: { findMany: vi.fn(async () => links) },
      membership: { findUnique: vi.fn(async () => null) },
    },
  };
  const svc = Object.create(CommerceService.prototype) as CommerceService;
  (svc as unknown as { prisma: unknown }).prisma = prisma;
  vi.spyOn(svc, 'getInvoicePublicView').mockResolvedValue({ id: INVOICE, status: 'SENT' } as never);
  return { svc, prisma };
}

describe('AR-04 (D-374): the bare-id public routes open an invoice only while it has a live link', () => {
  it('ARB-01 RED-BEFORE: an invoice that never had a payment link is closed on the bare-id gate', async () => {
    const { svc } = serviceWith([]);
    expect(await svc.isBareIdPublicAccessOpen(INVOICE)).toBe(false);
  });

  it('ARB-02 RED-BEFORE: an anonymous or non-member reader of a never-linked invoice gets the unknown-id answer (null), not the projection', async () => {
    const { svc } = serviceWith([]);
    expect(await svc.getInvoiceForViewer(INVOICE, null)).toBeNull();
    expect(await svc.getInvoiceForViewer(INVOICE, { id: 'user_not_a_member', role: 'USER' })).toBeNull();
  });

  it('ARB-02b control: an invoice with a live link keeps the projection; one whose links are all revoked stays closed', async () => {
    const live = serviceWith([{ active: true, expiresAt: null }]);
    expect(await live.svc.isBareIdPublicAccessOpen(INVOICE)).toBe(true);
    expect(await live.svc.getInvoiceForViewer(INVOICE, null)).toMatchObject({ id: INVOICE });
    const revoked = serviceWith([{ active: false, expiresAt: null }]);
    expect(await revoked.svc.isBareIdPublicAccessOpen(INVOICE)).toBe(false);
  });
});
