import { describe, expect, it, vi } from 'vitest';
import { ContactPrivacyService } from './contact-privacy.service';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import type { ContactAuditService } from './contact-audit.service';

describe('ContactPrivacyService — Wave 8 GDPR Art. 17 extended personal-table erasure', () => {
  it('erases/scrubs all 21 extended personal, profiling, messaging, and portal-access tables inside the purge transaction', async () => {
    const deleteCalls: string[] = [];
    const updateCalls: string[] = [];
    let createdAuditEntry: Record<string, unknown> | null = null;

    const makeDel = (name: string, count = 1) =>
      vi.fn(async () => {
        deleteCalls.push(name);
        return { count };
      });
    const makeUpd = (name: string, count = 1) =>
      vi.fn(async () => {
        updateCalls.push(name);
        return { count };
      });

    const tx = {
      contactForgetRequest: {
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      contact: {
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      $queryRaw: vi.fn(async () => []),
      $executeRaw: vi.fn(async () => 0),
      mergeOperation: {
        findMany: vi.fn(async () => []),
        update: vi.fn(async () => ({})),
      },
      contactEvent: { deleteMany: makeDel('contactEvent') },
      contactNote: { deleteMany: makeDel('contactNote') },
      contactTask: { deleteMany: makeDel('contactTask') },
      contactMedia: { deleteMany: makeDel('contactMedia') },
      contactCustomFieldValue: { deleteMany: makeDel('contactCustomFieldValue') },
      contactTag: { deleteMany: makeDel('contactTag') },
      contactExportJob: {
        findMany: vi.fn(async () => []),
        deleteMany: makeDel('contactExportJob', 0),
      },
      contactImportContact: { updateMany: makeUpd('contactImportContact', 0) },
      contactDataIssue: { deleteMany: makeDel('contactDataIssue') },
      contactExternalMapping: { deleteMany: makeDel('contactExternalMapping') },
      crmActivity: { deleteMany: makeDel('crmActivity') },
      crmTask: { deleteMany: makeDel('crmTask') },
      contactRelationship: { deleteMany: makeDel('contactRelationship') },
      crmSequenceEnrollment: { deleteMany: makeDel('crmSequenceEnrollment') },
      consentRecord: { deleteMany: makeDel('consentRecord') },
      bookingWaitlistEntry: { deleteMany: makeDel('bookingWaitlistEntry') },
      callLog: { updateMany: makeUpd('callLog') },
      outboundDelivery: { updateMany: makeUpd('outboundDelivery') },
      keyInboxThread: {
        findMany: vi.fn(async () => []),
        updateMany: makeUpd('keyInboxThread', 0),
      },
      keyInboxMessage: { updateMany: makeUpd('keyInboxMessage', 0) },
      leadFormSubmission: { updateMany: makeUpd('leadFormSubmission') },
      // Wave 8 extended tables
      contactShare: { deleteMany: makeDel('contactShare', 2) },
      contactSyncAudit: { deleteMany: makeDel('contactSyncAudit', 1) },
      contactReadState: { deleteMany: makeDel('contactReadState', 1) },
      contactChannelStat: { deleteMany: makeDel('contactChannelStat', 1) },
      conversationAIInsight: { deleteMany: makeDel('conversationAIInsight', 3) },
      contactInsightSnapshot: { deleteMany: makeDel('contactInsightSnapshot', 1) },
      contactPlaybook: { deleteMany: makeDel('contactPlaybook', 1) },
      contactListMember: { deleteMany: makeDel('contactListMember', 2) },
      whatsAppContact: { deleteMany: makeDel('whatsAppContact', 1) },
      emailCampaignContact: { deleteMany: makeDel('emailCampaignContact', 4) },
      contactMomentum: { deleteMany: makeDel('contactMomentum', 1) },
      contactMomentumSnapshot: { deleteMany: makeDel('contactMomentumSnapshot', 2) },
      momentumRecommendation: { deleteMany: makeDel('momentumRecommendation', 1) },
      customerNotificationLog: { updateMany: makeUpd('customerNotificationLog', 5) },
      portalAccess: { deleteMany: makeDel('portalAccess', 1) },
      publicVisitor: { updateMany: makeUpd('publicVisitor', 1) },
      publicVisitorEvent: { deleteMany: makeDel('publicVisitorEvent', 3) },
      botConversationState: { deleteMany: makeDel('botConversationState', 1) },
      responseDraft: { deleteMany: makeDel('responseDraft', 2) },
      interactionIntent: { deleteMany: makeDel('interactionIntent', 1) },
      customerJourney: { deleteMany: makeDel('customerJourney', 1) },
      contactAuditEntry: {
        updateMany: vi.fn(async () => ({ count: 2 })),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          createdAuditEntry = data;
          return { id: 'audit-1' };
        }),
      },
      invoice: { aggregate: vi.fn(async () => ({ _count: { _all: 1 } })) },
      quote: { aggregate: vi.fn(async () => ({ _count: { _all: 0 } })) },
      booking: { aggregate: vi.fn(async () => ({ _count: { _all: 2 } })) },
    };

    const prisma = {
      client: {
        contactForgetRequest: {
          findMany: vi.fn(async () => [
            { id: 'req_1', businessId: 'biz_1', contactId: 'ct_1' },
          ]),
        },
        $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
        $queryRaw: vi.fn(async () => []),
      },
    } as unknown as PrismaService;

    const audit = {
      hashContact: vi.fn((b: string, c: string) => `sha256:${b}:${c}`),
    } as unknown as ContactAuditService;

    const svc = new ContactPrivacyService(prisma, audit);
    const outcome = await svc.runPurgeCycle();

    expect(outcome.purged).toBe(1);
    for (const expectedDel of [
      'contactShare',
      'contactSyncAudit',
      'contactReadState',
      'contactChannelStat',
      'conversationAIInsight',
      'contactInsightSnapshot',
      'contactPlaybook',
      'contactListMember',
      'whatsAppContact',
      'emailCampaignContact',
      'contactMomentum',
      'contactMomentumSnapshot',
      'momentumRecommendation',
      'portalAccess',
      'publicVisitorEvent',
      'botConversationState',
      'responseDraft',
      'interactionIntent',
      'customerJourney',
    ]) {
      expect(deleteCalls).toContain(expectedDel);
    }
    expect(updateCalls).toContain('customerNotificationLog');
    expect(updateCalls).toContain('publicVisitor');

    const erased = (createdAuditEntry as unknown as { after: { erased: Record<string, number> } }).after.erased;
    expect(erased).toMatchObject({
      contactShares: 2,
      conversationAiInsights: 3,
      whatsAppContacts: 1,
      emailCampaignContacts: 4,
      customerNotificationLogsScrubbed: 5,
      portalAccessTokensRevoked: 1,
      publicVisitorsUnlinked: 1,
      customerJourneys: 1,
    });
  });
});
