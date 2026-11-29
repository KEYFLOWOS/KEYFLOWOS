import { BadRequestException } from '@nestjs/common';
import { describe, it, expect, vi } from 'vitest';
import { SubscriptionsService } from './subscriptions.service';

const BIZ = 'biz_p312_val';
const OWNER = { id: 'u_owner_val', role: 'USER' };

function makeService() {
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    subscription: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      create: vi.fn(),
    },
    subscriptionPayment: { create: vi.fn() },
    teamActivityLog: { create: vi.fn() },
  };
  const db = {
    business: {
      findFirst: vi.fn().mockResolvedValue({ ownerId: OWNER.id }),
    },
    membership: {
      findFirst: vi.fn().mockResolvedValue({ role: 'OWNER' }),
      findUnique: vi.fn().mockResolvedValue({ role: 'OWNER' }),
    },
    subscription: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const prisma = { client: db } as any;
  const service = new SubscriptionsService(prisma);
  return { service, db, tx };
}

describe('P312 R1: plan lookup fails closed on Object.prototype keys and invalid plan strings', () => {
  const badPlans = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'flow', 'FLOW ', 'free', ''];

  it('getPlan returns null for prototype keys and invalid/case-variant strings', () => {
    const { service } = makeService();
    for (const plan of badPlans) {
      expect(service.getPlan(plan), `getPlan(${JSON.stringify(plan)})`).toBeNull();
    }
    expect(service.getPlan('FREE')?.id).toBe('FREE');
    expect(service.getPlan('FLOW')?.id).toBe('FLOW');
    expect(service.getPlan('KEYFLOW')?.id).toBe('KEYFLOW');
  });

  it('activateSubscription rejects prototype keys and invalid strings with 400 BadRequestException and zero writes', async () => {
    for (const plan of badPlans) {
      const { service, db, tx } = makeService();
      await expect(
        service.activateSubscription(BIZ, OWNER, plan, 'USD', 'manual'),
        `activateSubscription(${JSON.stringify(plan)})`,
      ).rejects.toThrow(BadRequestException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(tx.subscription.create).not.toHaveBeenCalled();
    }
  });

  it('startTrial, createCheckout, and recordManualPayment reject prototype keys with 400 Invalid plan and zero writes', async () => {
    for (const plan of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']) {
      const { service, db, tx } = makeService();
      await expect(service.startTrial(BIZ, OWNER, plan, 'USD')).rejects.toThrow('Invalid plan');
      await expect(service.createCheckout(BIZ, OWNER, plan, 'USD', 'wipay')).rejects.toThrow('Invalid plan');
      await expect(service.recordManualPayment(BIZ, OWNER, plan, 'USD', 'manual')).rejects.toThrow('Invalid plan');
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(tx.subscription.create).not.toHaveBeenCalled();
    }
  });

  it('getActiveSubscription falls back safely to PLANS.FREE if a legacy row has a prototype-key plan string', async () => {
    const { service, db } = makeService();
    db.subscription.findFirst.mockResolvedValueOnce({
      id: 'sub_corrupt',
      businessId: BIZ,
      plan: 'constructor',
      status: 'ACTIVE',
      trialEndsAt: null,
    });
    const active = await service.getActiveSubscription(BIZ);
    expect(active.limits).toBeDefined();
    expect(active.limits.invoicesPerMonth).toBe(5);
  });
});
