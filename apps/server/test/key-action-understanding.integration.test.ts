/**
 * V1-72 (RR-ACTION-UNDERSTANDING-SERVER) — Real-DB PostgreSQL integration proof.
 *
 * Verifies against real PostgreSQL (`key_action_proposals` table):
 *   1. An executed action with boundary `outcomeEvidence.status === 'SUCCEEDED'`
 *      reads `understanding.phase === 'VERIFIED'`, `outcome.verified === true`,
 *      and exposes its verified entity id to the business owner.
 *   2. An executed action with no `outcomeEvidence` reads
 *      `understanding.phase === 'EXECUTED_UNVERIFIED'` and `outcome.verified === false`.
 *   3. Reader-scoped revenue & module isolation (D-100, D-238):
 *      - A financial proposal is omitted from `listForReader` and 404 on
 *        `getForReader` for a member without `revenue:read`, while the owner
 *        sees its full `understanding` (negative control).
 *      - A non-financial proposal whose `executionResult` is withheld from a
 *        scoped reader ALSO withholds `understanding.outcome.entity` and
 *        redacts any money-bearing reason text.
 *
 * Fixture prefix: `v72g_` (registered in test/helpers/fixture-prefixes.json).
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { KeyActionProposalService } from '../src/modules/key-autonomy/key-action-proposal.service';
import { sqlLikePrefix } from './helpers/sql-like';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72g_';

describe('V1-72 (RR-ACTION-UNDERSTANDING-SERVER): real Postgres ActionUnderstanding projection & reader scope', () => {
  const prisma = new PrismaService();
  const ts = Date.now();
  const ownerId = `${P}owner_${ts}`;
  const staffId = `${P}staff_${ts}`;
  const businessId = `${P}biz_${ts}`;

  async function cleanup() {
    await prisma.client.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
  }

  let service: KeyActionProposalService;

  beforeAll(async () => {
    await prisma.client.$connect();
    await cleanup();
    await prisma.client.user.createMany({
      data: [
        { id: ownerId, email: `${P}owner_${ts}@keyflowos.local`, name: `V72 Owner ${ts}` },
        { id: staffId, email: `${P}staff_${ts}@keyflowos.local`, name: `V72 Staff ${ts}` },
      ],
    });
    await prisma.client.business.create({
      data: {
        id: businessId,
        name: `V72 Biz ${ts}`,
        slug: `${P}biz-${ts}`,
        currency: 'TTD',
        ownerId,
      },
    });
    await prisma.client.membership.createMany({
      data: [
        { userId: ownerId, businessId, role: 'OWNER' },
        {
          userId: staffId,
          businessId,
          role: 'STAFF',
          permissionScopes: { crm: 'read' } as never,
        },
      ],
    });

    service = Object.assign(Object.create(KeyActionProposalService.prototype), {
      prisma,
      logger: { log() {}, warn() {}, error() {}, debug() {} },
    }) as unknown as KeyActionProposalService;
  });

  afterAll(async () => {
    await cleanup();
    await prisma.client.$disconnect();
  });

  it('reads VERIFIED with ticket entity for owner and EXECUTED_UNVERIFIED when outcomeEvidence is absent', async () => {
    const verifiedRow = await prisma.client.keyActionProposal.create({
      data: {
        businessId,
        userId: ownerId,
        sourceType: 'KEY_CORTEX',
        title: 'Create support ticket',
        actionType: 'EXECUTE_TOOL',
        toolName: 'helpdesk_create_ticket',
        module: 'operations',
        riskLevel: 'LOW',
        status: 'EXECUTED',
        requiresApproval: false,
        carriesMoney: false,
        executedBy: ownerId,
        executionResult: { ticketId: `${P}tkt_1` } as never,
        outcomeEvidence: {
          v: 1,
          status: 'SUCCEEDED',
          capability: 'helpdesk_create_ticket',
          entity: { kind: 'HelpdeskTicket', id: `${P}tkt_1` },
        } as never,
      },
    });

    const unverifiedRow = await prisma.client.keyActionProposal.create({
      data: {
        businessId,
        userId: ownerId,
        sourceType: 'KEY_CORTEX',
        title: 'Legacy executed action without evidence',
        actionType: 'CREATE_TASK',
        module: 'crm',
        riskLevel: 'LOW',
        status: 'EXECUTED',
        requiresApproval: false,
        carriesMoney: false,
        executedBy: ownerId,
        outcomeEvidence: null as never,
      },
    });

    const ownerView = await service.getForReader(businessId, verifiedRow.id, { id: ownerId });
    expect(ownerView.understanding).toMatchObject({
      phase: 'VERIFIED',
      outcome: {
        verified: true,
        entity: { kind: 'HelpdeskTicket', id: `${P}tkt_1` },
      },
    });

    const unverifiedView = await service.getForReader(businessId, unverifiedRow.id, { id: ownerId });
    expect(unverifiedView.understanding).toMatchObject({
      phase: 'EXECUTED_UNVERIFIED',
      outcome: { verified: false, entity: null },
    });

    // Staff member without operations read scope: executionResult is withheld, so understanding.outcome.entity MUST also be null.
    const staffHelpdeskView = await service.getForReader(businessId, verifiedRow.id, { id: staffId });
    expect(staffHelpdeskView.executionResult).toBeNull();
    expect(staffHelpdeskView.understanding?.phase).toBe('VERIFIED');
    expect(staffHelpdeskView.understanding?.outcome).toEqual({ verified: true, entity: null });
  }, 30_000);

  it('withholds financial proposal understanding from a reader without revenue:read while owner sees full details', async () => {
    const finRow = await prisma.client.keyActionProposal.create({
      data: {
        businessId,
        userId: ownerId,
        sourceType: 'EXECUTIVE_BRIEF',
        title: 'Send invoice for TTD 5,000',
        actionType: 'EXECUTE_TOOL',
        toolName: 'commerce_send_invoice',
        module: 'commerce',
        riskLevel: 'HIGH',
        status: 'BLOCKED',
        requiresApproval: true,
        carriesMoney: true,
        failureReason: 'Invoice TTD 5,000 exceeds auto-send threshold',
        controlRequirement: {
          kind: 'HUMAN_APPROVAL',
          reason: 'Requires owner approval for TTD 5,000 invoice',
        } as never,
      },
    });

    // Negative control: owner sees full understanding and money-bearing reason.
    const ownerFin = await service.getForReader(businessId, finRow.id, { id: ownerId });
    expect(ownerFin.understanding).toMatchObject({
      phase: 'BLOCKED',
      blockedReason: 'Invoice TTD 5,000 exceeds auto-send threshold',
      authority: {
        requirementKind: 'HUMAN_APPROVAL',
        reason: 'Requires owner approval for TTD 5,000 invoice',
      },
    });

    // Staff without revenue:read cannot retrieve the financial proposal at all (404), and viewForReader returns redacted view with no leaked money text.
    await expect(service.getForReader(businessId, finRow.id, { id: staffId })).rejects.toThrow(NotFoundException);
    const staffList = await service.listForReader(businessId, {}, { id: staffId });
    expect(staffList.some((p) => p.id === finRow.id)).toBe(false);

    const redacted = await service.viewForReader(businessId, ownerFin, { id: staffId });
    expect(JSON.stringify(redacted)).not.toContain('5,000');
  });
});
