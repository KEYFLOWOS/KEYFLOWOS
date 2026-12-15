import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  assertDiscountAuthorizedByPolicy,
  assertRefundAuthorizedByPolicy,
  resolveAuthoritativeActorRole,
  type PolicyAuthorityDbClient,
} from './commerce-policy-authority';
import { KEY_SYSTEM_ACTOR_ID } from '../../core/auth/system-actor';

function makeDb(opts: {
  ownerId?: string | null;
  membership?: { role: string; maxApprovalTier?: number | null } | null;
  throwOnLookup?: boolean;
}): PolicyAuthorityDbClient {
  return {
    business: {
      findUnique: opts.throwOnLookup
        ? vi.fn().mockRejectedValue(new Error('DB connection lost'))
        : vi.fn().mockResolvedValue(opts.ownerId !== undefined ? { ownerId: opts.ownerId } : null),
    },
    membership: {
      findUnique: opts.throwOnLookup
        ? vi.fn().mockRejectedValue(new Error('DB connection lost'))
        : vi.fn().mockResolvedValue(opts.membership ?? null),
    },
  };
}

describe('U03: CommercePolicyAuthority (Engine E03 DISCOUNT_AND_REFUND_POLICY)', () => {
  describe('resolveAuthoritativeActorRole (server facts only, fail-closed)', () => {
    it('identifies business owner from Business.ownerId even without explicit membership row', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: null });
      const facts = await resolveAuthoritativeActorRole(db, 'biz_1', 'user_owner');
      expect(facts.role).toBe('OWNER');
      expect(facts.maxApprovalTier).toBeGreaterThanOrEqual(3);
    });

    it('returns UNKNOWN for non-members (cross-tenant / unauthorized actor)', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: null });
      const facts = await resolveAuthoritativeActorRole(db, 'biz_1', 'user_outsider');
      expect(facts.role).toBe('UNKNOWN');
      expect(facts.maxApprovalTier).toBe(0);
    });

    it('fails closed with ForbiddenException when DB lookup throws', async () => {
      const db = makeDb({ throwOnLookup: true });
      await expect(resolveAuthoritativeActorRole(db, 'biz_1', 'user_staff')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('assertRefundAuthorizedByPolicy (native refund authority)', () => {
    it('allows OWNER to execute refunds above 500', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'OWNER', maxApprovalTier: 3 } });
      const res = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: 'user_owner',
        amount: 1250,
      });
      expect(res.allowed).toBe(true);
      expect(res.actorRole).toBe('OWNER');
      expect(res.policyResult?.matchedRuleId).toBe('ALLOW-OWNER-REFUND');
    });

    it('allows STAFF to execute refunds <= 500', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 0 } });
      const res = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: 'user_staff',
        amount: 350,
      });
      expect(res.allowed).toBe(true);
      expect(res.policyResult?.matchedRuleId).toBe('ALLOW-SMALL-STAFF-REFUND');
    });

    it('NEGATIVE CONTROL: refuses STAFF refund > 500 with POLICY_ESCALATION_REQUIRED (tier 3)', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 1 } });
      await expect(
        assertRefundAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorId: 'user_staff',
          amount: 750,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('NEGATIVE CONTROL: KEY AI cannot bypass > 500 refund ceiling for a STAFF initiator', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 0 } });
      await expect(
        assertRefundAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorId: KEY_SYSTEM_ACTOR_ID,
          initiatedBy: 'user_staff',
          amount: 900,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows STAFF refund > 500 ONLY when server-stored Membership.maxApprovalTier >= 3', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'ADMIN', maxApprovalTier: 3 } });
      const res = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: 'user_admin',
        amount: 900,
      });
      expect(res.allowed).toBe(true);
      expect(res.approvedViaServerTier).toBe(true);
    });

    it('NEGATIVE CONTROL: refuses non-member / foreign tenant refund fail-closed even for small amount', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: null });
      await expect(
        assertRefundAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorId: 'user_foreign',
          amount: 25,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('permits already-settled provider webhook bookkeeping (allowApiGatewayBookkeeping)', async () => {
      const db = makeDb({ throwOnLookup: true });
      const res = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: null,
        amount: 2500,
        allowApiGatewayBookkeeping: true,
      });
      expect(res.allowed).toBe(true);
      expect(res.bypassedForSettledProviderWebhook).toBe(true);
    });

    it('bounds unattributed internal service & system-actor refunds (PA-17c / SOT-10e) to <= 500 ceiling', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: null });
      const smallService = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: null,
        amount: 40,
      });
      expect(smallService.allowed).toBe(true);

      const smallCortex = await assertRefundAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorId: KEY_SYSTEM_ACTOR_ID,
        initiatedBy: 'key_cortex',
        amount: 10,
      });
      expect(smallCortex.allowed).toBe(true);

      await expect(
        assertRefundAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorId: KEY_SYSTEM_ACTOR_ID,
          initiatedBy: 'key_cortex',
          amount: 750,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('assertDiscountAuthorizedByPolicy (native invoice/quote discount authority)', () => {
    it('allows STAFF discounts <= 20% without escalation', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 0 } });
      const res = await assertDiscountAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorUserId: 'user_staff',
        discountType: 'PERCENT',
        discountValue: 15,
        subtotal: 1000,
        discountAmount: 150,
      });
      expect(res.allowed).toBe(true);
      expect(res.policyResult?.matchedRuleId).toBe('ALLOW-STANDARD-DISCOUNT');
    });

    it('allows OWNER discounts > 20% (e.g. 60%)', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'OWNER', maxApprovalTier: 3 } });
      const res = await assertDiscountAuthorizedByPolicy(db, {
        businessId: 'biz_1',
        actorUserId: 'user_owner',
        discountType: 'PERCENT',
        discountValue: 60,
        subtotal: 20,
        discountAmount: 12,
      });
      expect(res.allowed).toBe(true);
      expect(res.policyResult?.matchedRuleId).toBe('ALLOW-OWNER-DISCOUNT');
    });

    it('NEGATIVE CONTROL: refuses STAFF PERCENT discount > 20%', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 0 } });
      await expect(
        assertDiscountAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorUserId: 'user_staff',
          discountType: 'PERCENT',
          discountValue: 25,
          subtotal: 1000,
          discountAmount: 250,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('NEGATIVE CONTROL: refuses STAFF FIXED discount exceeding 20% of subtotal', async () => {
      const db = makeDb({ ownerId: 'user_owner', membership: { role: 'STAFF', maxApprovalTier: 0 } });
      await expect(
        assertDiscountAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorUserId: 'user_staff',
          discountType: 'FIXED',
          discountValue: 250,
          subtotal: 1000,
          discountAmount: 250,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('NEGATIVE CONTROL: fails closed when DB lookup throws on > 20% discount', async () => {
      const db = makeDb({ throwOnLookup: true });
      await expect(
        assertDiscountAuthorizedByPolicy(db, {
          businessId: 'biz_1',
          actorUserId: 'user_staff',
          discountType: 'PERCENT',
          discountValue: 35,
          subtotal: 1000,
          discountAmount: 350,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
