/**
 * P312 (FG-SUBSCRIPTION-PAID-ACTIVATE, CRITICAL, D-331, D-334 N-3, D-335):
 *
 * Owner ruling D-335: Paid plan activation and `COMPLETED` payment status
 * require verified provider payment or platform-admin (`SUPER_ADMIN`) action;
 * owner self-service / manual payment recording stays `PENDING` and must never
 * activate a paid plan or mark a payment `COMPLETED`.
 */
import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

const BIZ = 'biz_p312';
const OWNER = { id: 'u_owner_p312', role: 'USER' };
const STAFF = { id: 'u_staff_p312', role: 'USER' };
const SUPER = { id: 'u_super_p312', role: 'SUPER_ADMIN' };

const ACTIVE_FLOW = {
  id: 'sub_active_flow',
  businessId: BIZ,
  plan: 'FLOW',
  status: 'ACTIVE',
  currency: 'TTD',
  priceMonthly: 99,
};

interface Call {
  model: string;
  method: string;
  args: any;
  inTx: boolean;
}

const WRITE_METHODS = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);

function makeHarness(activeSub: Record<string, unknown> | null = ACTIVE_FLOW) {
  const calls: Call[] = [];
  const subs: Record<string, any>[] = activeSub ? [{ ...activeSub }] : [];
  const payments: Record<string, any>[] = [];
  let txDepth = 0;

  const model = (name: string) =>
    new Proxy(
      {},
      {
        get(_t, method) {
          if (typeof method !== 'string' || method === 'then') return undefined;
          return async (args: any) => {
            calls.push({ model: name, method, args, inTx: txDepth > 0 });
            if (name === 'membership') {
              const userId = args?.where?.userId_businessId?.userId ?? args?.where?.userId;
              const roles: Record<string, string> = { [OWNER.id]: 'OWNER', [STAFF.id]: 'STAFF' };
              return roles[userId] ? { userId, businessId: BIZ, role: roles[userId] } : null;
            }
            if (name === 'business') {
              const some = args?.where?.members?.some;
              if (some) {
                const roles: Record<string, string> = { [OWNER.id]: 'OWNER', [STAFF.id]: 'STAFF' };
                const role = roles[some.userId];
                if (!role || (some.role !== undefined && some.role !== role)) return null;
              }
              return { id: BIZ, ownerId: OWNER.id };
            }
            if (name === 'subscription') {
              if (method === 'create') {
                const row = {
                  id: `sub_${calls.length}`,
                  currentPeriodStart: new Date(),
                  currentPeriodEnd: new Date(),
                  ...(args?.data ?? {}),
                };
                subs.push(row);
                return row;
              }
              if (method === 'updateMany') {
                const statuses = args?.where?.status?.in as string[] | undefined;
                const ids = args?.where?.id?.in as string[] | undefined;
                let count = 0;
                for (const s of subs) {
                  const statusOk = !statuses || statuses.includes(s.status);
                  const idOk = !ids || ids.includes(s.id);
                  if (s.businessId === args?.where?.businessId && statusOk && idOk) {
                    Object.assign(s, args?.data ?? {});
                    count++;
                  }
                }
                return { count };
              }
              if (method === 'findMany') {
                const statuses = args?.where?.status?.in as string[] | undefined;
                return subs.filter(
                  (s) => s.businessId === args?.where?.businessId && (!statuses || statuses.includes(s.status)),
                );
              }
              if (method === 'findFirst') {
                const statuses = args?.where?.status?.in as string[] | undefined;
                const matches = subs.filter(
                  (s) => s.businessId === args?.where?.businessId && (!statuses || statuses.includes(s.status)),
                );
                return matches[matches.length - 1] ?? null;
              }
            }
            if (name === 'subscriptionPayment' && method === 'create') {
              const row = { id: `pay_${calls.length}`, ...(args?.data ?? {}) };
              payments.push(row);
              return row;
            }
            if (WRITE_METHODS.has(method)) {
              if (method.endsWith('Many')) return { count: 1 };
              return { id: `fake_${name}_${calls.length}`, ...(args?.data ?? {}) };
            }
            if (method === 'findMany') return [];
            if (method === 'count') return 0;
            return null;
          };
        },
      },
    );

  const client: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (typeof prop !== 'string' || prop === 'then') return undefined;
        if (prop === '$transaction') {
          return async (arg: any) => {
            txDepth++;
            try {
              return await arg(client);
            } finally {
              txDepth--;
            }
          };
        }
        if (prop === '$executeRaw') {
          return async (strings: TemplateStringsArray, ...values: unknown[]) => {
            calls.push({ model: '$raw', method: 'executeRaw', args: { sql: strings.join('?'), values }, inTx: txDepth > 0 });
            return 1;
          };
        }
        if (prop.startsWith('$')) return undefined;
        return model(prop);
      },
    },
  );

  const service = new SubscriptionsService({ client } as any);
  const controller = new SubscriptionsController(service);
  return {
    controller,
    service,
    calls: () => calls,
    writes: () => calls.filter((c) => WRITE_METHODS.has(c.method)),
    auditWrites: () => calls.filter((c) => c.model === 'teamActivityLog' && WRITE_METHODS.has(c.method)),
    subs: () => subs,
    payments: () => payments,
  };
}

describe('P312 (D-335): paid plan activation & COMPLETED payments require verified provider payment or SUPER_ADMIN', () => {
  it('[P312-01] OWNER calling POST /activate for a paid plan (FLOW or KEYFLOW, any gateway) is refused 403 SUBSCRIPTION_PAYMENT_VERIFICATION_REQUIRED with zero writes', async () => {
    for (const [plan, gateway] of [
      ['KEYFLOW', 'manual'],
      ['FLOW', 'wipay'],
      ['KEYFLOW', 'paypal'],
    ] as const) {
      const h = makeHarness(ACTIVE_FLOW);
      const err = await h.controller
        .activateSubscription(BIZ, { plan, currency: 'USD', gateway }, OWNER as any)
        .then(() => null, (e: unknown) => e);
      expect(err, `${plan}/${gateway}`).toBeInstanceOf(ForbiddenException);
      expect((err as ForbiddenException).getResponse(), `${plan}/${gateway}`).toMatchObject({
        code: 'SUBSCRIPTION_PAYMENT_VERIFICATION_REQUIRED',
      });
      expect(h.writes(), `${plan}/${gateway}: zero writes`).toEqual([]);
      expect(h.subs()).toEqual([ACTIVE_FLOW]);
    }
  });

  it('[P312-02] OWNER calling POST /activate for FREE plan succeeds (not a paid plan)', async () => {
    const h = makeHarness(ACTIVE_FLOW);
    const res = await h.controller.activateSubscription(BIZ, { plan: 'FREE', currency: 'TTD', gateway: 'manual' }, OWNER as any);
    expect(res).toMatchObject({ businessId: BIZ, plan: 'FREE', status: 'ACTIVE' });
    expect(h.auditWrites()).toHaveLength(1);
  });

  it('[P312-03] SUPER_ADMIN calling POST /activate for a paid plan activates ACTIVE and cancels prior live subscription', async () => {
    const h = makeHarness(ACTIVE_FLOW);
    const res = await h.controller.activateSubscription(BIZ, { plan: 'KEYFLOW', currency: 'USD', gateway: 'manual' }, SUPER as any);
    expect(res).toMatchObject({ businessId: BIZ, plan: 'KEYFLOW', status: 'ACTIVE' });
    expect(h.subs().filter((s) => s.status === 'ACTIVE')).toHaveLength(1);
    expect(h.auditWrites()).toHaveLength(1);
    expect(h.auditWrites()[0].args.data.meta).toMatchObject({ actorStanding: 'SUPER_ADMIN' });
  });

  it('[P312-04] OWNER calling POST /record-payment for a paid plan creates a PENDING payment and PENDING subscription — never ACTIVE, never COMPLETED, and leaves existing live subscription untouched', async () => {
    const h = makeHarness(ACTIVE_FLOW);
    const res: any = await h.controller.recordSubscriptionPayment(
      BIZ,
      { plan: 'KEYFLOW', currency: 'USD', method: 'bank_transfer', reference: 'TX-999', notes: 'Wire sent' },
      OWNER as any,
    );
    expect(res).toMatchObject({ businessId: BIZ, plan: 'KEYFLOW', status: 'PENDING', paymentStatus: 'PENDING' });

    // Existing ACTIVE FLOW subscription must NOT be cancelled or upgraded
    const active = await h.service.getActiveSubscription(BIZ);
    expect(active.plan).toBe('FLOW');
    expect(active.status).toBe('ACTIVE');
    expect(h.subs().filter((s) => s.status === 'ACTIVE').map((s) => s.id)).toEqual([ACTIVE_FLOW.id]);

    // Payment row must be PENDING, never COMPLETED
    expect(h.payments()).toHaveLength(1);
    expect(h.payments()[0]).toMatchObject({
      businessId: BIZ,
      method: 'bank_transfer',
      status: 'PENDING',
      currency: 'USD',
      reference: 'TX-999',
    });

    // Exactly one audit row recording pending manual payment
    expect(h.auditWrites()).toHaveLength(1);
    expect(h.auditWrites()[0].args.data).toMatchObject({
      businessId: BIZ,
      userId: OWNER.id,
      module: 'billing',
      action: 'subscription_payment_pending',
    });
  });

  it('[P312-05] OWNER on FREE tier submitting POST /record-payment for FLOW stays on FREE until platform admin confirms', async () => {
    const h = makeHarness(null);
    const res: any = await h.controller.recordSubscriptionPayment(
      BIZ,
      { plan: 'FLOW', currency: 'TTD', method: 'manual', reference: 'CASH-1' },
      OWNER as any,
    );
    expect(res).toMatchObject({ businessId: BIZ, plan: 'FLOW', status: 'PENDING', paymentStatus: 'PENDING' });

    const active = await h.service.getActiveSubscription(BIZ);
    expect(active.plan).toBe('FREE');
    expect(active.subscription).toBeNull();

    expect(h.payments()).toHaveLength(1);
    expect(h.payments()[0].status).toBe('PENDING');
  });

  it('[P312-06] SUPER_ADMIN calling POST /record-payment for a paid plan activates ACTIVE and records payment COMPLETED', async () => {
    const h = makeHarness(ACTIVE_FLOW);
    const res = await h.controller.recordSubscriptionPayment(
      BIZ,
      { plan: 'KEYFLOW', currency: 'USD', method: 'manual', reference: 'ADMIN-VERIFIED-1' },
      SUPER as any,
    );
    expect(res).toMatchObject({ businessId: BIZ, plan: 'KEYFLOW', status: 'ACTIVE' });
    expect(h.payments()).toHaveLength(1);
    expect(h.payments()[0]).toMatchObject({ status: 'COMPLETED', reference: 'ADMIN-VERIFIED-1' });
    const active = await h.service.getActiveSubscription(BIZ);
    expect(active.plan).toBe('KEYFLOW');
    expect(active.status).toBe('ACTIVE');
  });

  it('[P312-07] STAFF member is still refused 403 SUBSCRIPTION_OWNER_ONLY before payment-verification check', async () => {
    const h = makeHarness(ACTIVE_FLOW);
    const err = await h.controller
      .activateSubscription(BIZ, { plan: 'KEYFLOW', currency: 'USD', gateway: 'manual' }, STAFF as any)
      .then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).getResponse()).toMatchObject({
      code: 'SUBSCRIPTION_OWNER_ONLY',
    });
    expect(h.writes()).toEqual([]);
  });
});
