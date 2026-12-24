import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { ConsentService } from './consent.service';
import type { InteractionClassifierService } from './interaction-classifier.service';
import { OmnichannelController } from './omnichannel.controller';
import type { ProfitTrajectoryService } from './profit-trajectory.service';
import type { ResponseDraftService } from './response-draft.service';
import type { TriggerDefinitionService } from './trigger-definition.service';

describe('OmnichannelController Prisma relation hydration (Bug #8)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  function makeController() {
    const prismaClient = {
      channelAccount: { findMany: vi.fn().mockResolvedValue([]) },
      interactionIntent: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'int_1', businessId: 'biz_1', contactId: 'c_1', intentType: 'booking_request', confidence: 90 },
          { id: 'int_2', businessId: 'biz_1', contactId: null, intentType: 'spam', confidence: 80 },
        ]),
        count: vi.fn().mockResolvedValue(2),
        findFirst: vi.fn().mockResolvedValue({
          id: 'int_1',
          businessId: 'biz_1',
          contactId: 'c_1',
          messageId: 'msg_1',
          intentType: 'booking_request',
        }),
      },
      responseDraft: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'dr_1', businessId: 'biz_1', contactId: 'c_1', status: 'PENDING_APPROVAL', body: 'Hello' },
        ]),
      },
      keyInboxThread: {
        findMany: vi.fn().mockResolvedValue([{ id: 'th_1', businessId: 'biz_1' }]),
      },
      keyInboxMessage: {
        findFirst: vi.fn().mockResolvedValue({ contentText: 'Need a hearing test Friday' }),
      },
      contact: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'c_1', firstName: 'Asha', lastName: 'Singh', email: 'asha@example.com', phone: '+18685551234' },
        ]),
      },
    };
    const prisma = { client: prismaClient } as unknown as PrismaService;
    const profit = {
      scoreInteraction: vi.fn().mockResolvedValue({ profitPotential: 500 }),
    } as unknown as ProfitTrajectoryService;

    const controller = new OmnichannelController(
      {} as InteractionClassifierService,
      profit,
      {} as ResponseDraftService,
      {} as ConsentService,
      {} as TriggerDefinitionService,
      prisma,
    );

    return { controller, prismaClient, profit };
  }

  it('listIntents queries InteractionIntent without invalid Prisma include and batch-hydrates contacts', async () => {
    const { controller, prismaClient } = makeController();
    const res = await controller.listIntents('biz_1', 'booking_request', '25', '0');

    const findManyArg = prismaClient.interactionIntent.findMany.mock.calls[0][0];
    expect(findManyArg).not.toHaveProperty('include');
    expect(findManyArg.where).toEqual({ businessId: 'biz_1', intentType: 'booking_request' });

    expect(res.total).toBe(2);
    expect(res.items[0].contact).toMatchObject({ id: 'c_1', firstName: 'Asha' });
    expect(res.items[1].contact).toBeNull();
  });

  it('scoreIntent queries InteractionIntent without invalid includes and reads KeyInboxMessage.contentText', async () => {
    const { controller, prismaClient, profit } = makeController();
    const score = await controller.scoreIntent('biz_1', 'int_1');

    const findFirstArg = prismaClient.interactionIntent.findFirst.mock.calls[0][0];
    expect(findFirstArg).not.toHaveProperty('include');
    expect(prismaClient.keyInboxMessage.findFirst).toHaveBeenCalledWith({
      where: { id: 'msg_1', businessId: 'biz_1' },
      select: { contentText: true },
    });
    expect(profit.scoreInteraction).toHaveBeenCalledWith(
      'biz_1',
      'c_1',
      'booking_request',
      'Need a hearing test Friday',
    );
    expect(score).toEqual({ profitPotential: 500 });
  });

  it('unifiedInbox hydrates contacts for responseDrafts and interactionIntents without invalid Prisma includes', async () => {
    const { controller, prismaClient } = makeController();
    const inbox = await controller.unifiedInbox('biz_1', '20', '0');

    expect(prismaClient.responseDraft.findMany.mock.calls[0][0]).not.toHaveProperty('include');
    expect(prismaClient.interactionIntent.findMany.mock.calls[0][0]).not.toHaveProperty('include');
    expect(inbox.drafts.items[0].contact).toMatchObject({ id: 'c_1', firstName: 'Asha' });
    expect(inbox.intents.items[0].contact).toMatchObject({ id: 'c_1', firstName: 'Asha' });
    expect(inbox.intents.items[1].contact).toBeNull();
  });
});
