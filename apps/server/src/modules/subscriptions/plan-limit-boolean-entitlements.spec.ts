import { describe, expect, it, vi } from 'vitest';
import { PLANS } from './plans';
import { SubscriptionsService } from './subscriptions.service';

const BOOLEAN_RESOURCE_MAP: ReadonlyArray<
  readonly [resource: string, limitKey: keyof (typeof PLANS)['FREE']['limits']]
> = [
  ['ai_suggestions', 'aiSuggestions'],
  ['custom_branding', 'customBranding'],
  ['priority_support', 'prioritySupport'],
  ['quotes', 'quotesEnabled'],
  ['online_store', 'onlineStore'],
  ['community_access', 'communityAccess'],
  ['education_access', 'educationAccess'],
  ['calendar_sync', 'calendarSync'],
  ['advanced_analytics', 'advancedAnalytics'],
];

function makeServiceForPlan(planId: 'FREE' | 'FLOW' | 'KEYFLOW'): SubscriptionsService {
  const prismaStub = { client: {} } as any;
  const svc = new SubscriptionsService(prismaStub);
  vi.spyOn(svc, 'getActiveSubscription').mockResolvedValue({
    plan: planId,
    status: 'ACTIVE',
    limits: PLANS[planId].limits,
  } as any);
  return svc;
}

describe('SubscriptionsService.checkLimit boolean entitlements (LC-D41 Wave 38a)', () => {
  for (const planId of ['FREE', 'FLOW', 'KEYFLOW'] as const) {
    it(`honours all 9 boolean entitlements accurately on ${planId} tier`, async () => {
      const svc = makeServiceForPlan(planId);
      for (const [resource, limitKey] of BOOLEAN_RESOURCE_MAP) {
        const expected = Boolean(PLANS[planId].limits[limitKey]);
        const res = await svc.checkLimit('biz_test', resource);
        expect(res.allowed, `${planId}.${resource}`).toBe(expected);
        expect(res.limit, `${planId}.${resource} limit`).toBe(expected ? -1 : 0);
        expect(res.current, `${planId}.${resource} current`).toBe(0);
      }
    });
  }
});
