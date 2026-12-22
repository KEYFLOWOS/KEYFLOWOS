/**
 * V1-72 (RR-HEALTH-TIGHTENS-CONTROL) — real Postgres integration proof.
 *
 * Self-contained real-DB suite (fixture prefix `v72e_`, registered in
 * `test/helpers/fixture-prefixes.json`, cleaned with `sqlLikePrefix(P)`) that
 * proves against real PostgreSQL:
 *   1. When the per-business health reader throws, preparing
 *      `helpdesk_create_ticket` tightens to `HUMAN_APPROVAL` (`AWAITING_APPROVAL`,
 *      status `PENDING`) and creates ZERO helpdesk tickets.
 *   2. With healthy readings (`{ cognitive: 'OK', governance: 'OK' }`), the
 *      existing flow stays unchanged (does not tighten to `HUMAN_APPROVAL`).
 *   3. Per-business isolation: business A with a failing health reader is
 *      tightened to `HUMAN_APPROVAL` while business B with healthy readings is
 *      unaffected.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { HelpdeskService } from '../src/modules/helpdesk/helpdesk.service';
import { AiOversightService } from '../src/modules/ai/ai-oversight.service';
import { AiExecutionLogService } from '../src/modules/ai/ai-execution-log.service';
import { CapabilityContractService } from '../src/modules/capabilities/capability-contract.service';
import { TemporalFlowService } from '../src/modules/temporal-flow/temporal-flow.service';
import { KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import { sqlLikePrefix } from './helpers/sql-like';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const helpdeskSight = vi.hoisted(() => ({ seesHelpdesk: true }));
vi.mock('@keyflow/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@keyflow/shared')>();
  const capabilityModule = actual.V1_HIDDEN_MODULES.find((m) =>
    (m.keyTools as readonly string[]).includes('helpdesk_create_ticket'),
  )?.key;
  return {
    ...actual,
    v1ModuleSight: (...args: Parameters<typeof actual.v1ModuleSight>) =>
      helpdeskSight.seesHelpdesk && args[0].key === capabilityModule ? 'full' : actual.v1ModuleSight(...args),
  };
});

const P = 'v72e_';
const TOOL = 'helpdesk_create_ticket';

describe('V1-72 (RR-HEALTH-TIGHTENS-CONTROL): real Postgres action boundary health tightening', () => {
  const prisma = new PrismaService();
  const ts = Date.now();
  const ownerA = `${P}owner_a_${ts}`;
  const ownerB = `${P}owner_b_${ts}`;
  const bizA = `${P}biz_a_${ts}`;
  const bizB = `${P}biz_b_${ts}`;

  let boundary: KeyActionBoundaryService;

  async function cleanup() {
    await prisma.client.$executeRawUnsafe(`DELETE FROM helpdesk_tickets WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
  }

  beforeAll(async () => {
    await prisma.client.$connect();
    await cleanup();

    await prisma.client.user.createMany({
      data: [
        { id: ownerA, email: `${P}owner_a_${ts}@keyflowos.local`, name: `V72E Owner A ${ts}` },
        { id: ownerB, email: `${P}owner_b_${ts}@keyflowos.local`, name: `V72E Owner B ${ts}` },
      ],
    });
    await prisma.client.business.createMany({
      data: [
        { id: bizA, name: `V72E Biz A ${ts}`, slug: `${P}biz-a-${ts}`, currency: 'TTD', ownerId: ownerA },
        { id: bizB, name: `V72E Biz B ${ts}`, slug: `${P}biz-b-${ts}`, currency: 'TTD', ownerId: ownerB },
      ],
    });
    await prisma.client.membership.createMany({
      data: [
        { userId: ownerA, businessId: bizA, role: 'OWNER' },
        { userId: ownerB, businessId: bizB, role: 'OWNER' },
      ],
    });

    const emitter = new EventEmitter2();
    const helpdesk = new HelpdeskService(prisma, emitter);
    const oversight = new AiOversightService(prisma, {} as any, {} as any, {} as any, {} as any, {} as any);
    const capabilities = new CapabilityContractService();
    const temporal = { emit: vi.fn(async () => undefined) };
    const executionLog = { logToolExecution: vi.fn(async () => `${P}log_1`) };

    const registry = new Map<unknown, unknown>([
      [CapabilityContractService, capabilities],
      [AiOversightService, oversight],
      [HelpdeskService, helpdesk],
      [TemporalFlowService, temporal],
      [AiExecutionLogService, executionLog],
    ]);
    const moduleRef = {
      get(token: unknown) {
        if (!registry.has(token)) throw new Error(`no provider for ${String(token)}`);
        return registry.get(token);
      },
    } as unknown as ModuleRef;

    boundary = new KeyActionBoundaryService(prisma, moduleRef);
    registry.set(KeyActionBoundaryService, boundary);
  }, 120_000);

  afterAll(async () => {
    boundary?.registerHealthReader(null);
    await cleanup();
    await prisma.client.$disconnect();
  });

  beforeEach(async () => {
    helpdeskSight.seesHelpdesk = true;
    boundary.registerHealthReader(null);
    await prisma.client.$executeRawUnsafe(`DELETE FROM helpdesk_tickets WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await prisma.client.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  });

  afterEach(() => {
    boundary.registerHealthReader(null);
  });

  it('a throwing health reader tightens helpdesk_create_ticket to PENDING HUMAN_APPROVAL and creates no ticket', async () => {
    const readFor: string[] = [];
    boundary.registerHealthReader(async (businessId) => {
      readFor.push(businessId);
      throw new Error('homeostasis unavailable');
    });

    const prepared = await boundary.prepare(
      bizA,
      TOOL,
      { title: `${P}Health fail-closed ticket` },
      { surface: 'CHAT', principalUserId: ownerA },
    );

    expect(readFor).toContain(bizA);
    expect(prepared.disposition).toBe('AWAITING_APPROVAL');
    expect(prepared.requirement.kind).toBe('HUMAN_APPROVAL');
    expect(prepared.actionId).toBeTruthy();

    const row = await prisma.client.keyActionProposal.findUnique({ where: { id: prepared.actionId! } });
    expect(row?.status).toBe('PENDING');

    const tickets = await prisma.client.helpdeskTicket.findMany({ where: { businessId: bizA } });
    expect(tickets).toHaveLength(0);
  });

  it('healthy readings leave the existing flow unchanged and per-business health never crosses tenants', async () => {
    boundary.registerHealthReader(async (businessId) => {
      if (businessId === bizA) throw new Error('bizA homeostasis failed');
      return { cognitive: 'OK', governance: 'OK' };
    });

    const prepA = await boundary.prepare(
      bizA,
      TOOL,
      { title: `${P}Biz A held ticket` },
      { surface: 'CHAT', principalUserId: ownerA },
    );
    expect(prepA.disposition).toBe('AWAITING_APPROVAL');
    expect(prepA.requirement.kind).toBe('HUMAN_APPROVAL');

    const prepB = await boundary.prepare(
      bizB,
      TOOL,
      { title: `${P}Biz B healthy ticket` },
      { surface: 'CHAT', principalUserId: ownerB },
    );
    expect(prepB.disposition).not.toBe('AWAITING_APPROVAL');
    expect(prepB.requirement.kind).not.toBe('HUMAN_APPROVAL');

    const ticketsA = await prisma.client.helpdeskTicket.findMany({ where: { businessId: bizA } });
    expect(ticketsA).toHaveLength(0);
  });
});
