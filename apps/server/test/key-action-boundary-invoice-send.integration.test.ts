import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvoiceStatus, PrismaClient } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { HelpdeskService } from '../src/modules/helpdesk/helpdesk.service';
import { AiOversightService } from '../src/modules/ai/ai-oversight.service';
import { AiExecutionLogService } from '../src/modules/ai/ai-execution-log.service';
import { CapabilityContractService } from '../src/modules/capabilities/capability-contract.service';
import { TemporalFlowService } from '../src/modules/temporal-flow/temporal-flow.service';
import {
  ActionNotClearedError,
  KeyActionBoundaryService,
} from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import {
  COMMERCE_SEND_INVOICE,
  buildCommerceSendInvoiceEnvelope,
  fingerprintEnvelope,
} from '../src/modules/key-autonomy/action-boundary/action-envelope';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v72h_';

const ID = {
  bizA: `${P}bizA`,
  owner: `${P}owner`,
  admin: `${P}admin`,
  staff: `${P}staff`,
};

async function settle<T>(p: Promise<T>): Promise<{ value?: T; err?: unknown }> {
  try {
    return { value: await p };
  } catch (err) {
    return { err };
  }
}

describe('RR-ACTION-BOUNDARY-NEXT-CAPABILITY: commerce_send_invoice real-Postgres action boundary proof', () => {
  let db: PrismaClient;
  let boundary: KeyActionBoundaryService;
  let invoiceSeq = 0;

  async function cleanup() {
    await db.$executeRawUnsafe(`DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
  }

  async function resetPerTest() {
    await db.$executeRawUnsafe(`DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)}`);
  }

  async function seedInvoice(opts: { email?: string; total?: number; status?: InvoiceStatus } = {}) {
    invoiceSeq += 1;
    const contactId = `${P}contact_${invoiceSeq}`;
    const invoiceId = `${P}invoice_${invoiceSeq}`;
    await db.contact.create({
      data: {
        id: contactId,
        businessId: ID.bizA,
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: opts.email ?? `${P}ada_${invoiceSeq}@example.test`,
      },
    });
    await db.invoice.create({
      data: {
        id: invoiceId,
        businessId: ID.bizA,
        contactId,
        invoiceNumber: `INV-${P}${invoiceSeq}`,
        status: opts.status ?? 'DRAFT',
        subtotal: opts.total ?? 250,
        taxAmount: 0,
        total: opts.total ?? 250,
        currency: 'TTD',
      },
    });
    return { contactId, invoiceId };
  }

  beforeAll(async () => {
    db = new PrismaClient();
    await db.$connect();
    await cleanup();

    await db.user.createMany({
      data: [
        { id: ID.owner, email: `${P}owner@example.test`, name: 'Owner' },
        { id: ID.admin, email: `${P}admin@example.test`, name: 'Admin' },
        { id: ID.staff, email: `${P}staff@example.test`, name: 'Staff' },
      ],
    });
    await db.business.create({
      data: {
        id: ID.bizA,
        name: 'Invoice Send Boundary Biz',
        slug: `${P}biz-a`,
        ownerId: ID.owner,
      },
    });
    await db.membership.createMany({
      data: [
        {
          userId: ID.owner,
          businessId: ID.bizA,
          role: 'OWNER',
          maxApprovalTier: 4,
          permissionScopes: { revenue: 'admin', crm: 'admin', operations: 'admin', content: 'admin', settings: 'admin' },
        },
        {
          userId: ID.admin,
          businessId: ID.bizA,
          role: 'ADMIN',
          maxApprovalTier: 3,
          permissionScopes: { revenue: 'write', crm: 'write', operations: 'write' },
        },
        {
          userId: ID.staff,
          businessId: ID.bizA,
          role: 'STAFF',
          maxApprovalTier: 1,
          permissionScopes: { revenue: 'read', crm: 'write', operations: 'write' },
        },
      ],
    });

    const prismaWrapper = { client: db } as unknown as PrismaService;
    const emitter = new EventEmitter2();
    const helpdesk = new HelpdeskService(prismaWrapper, emitter);
    const oversight = new AiOversightService(
      prismaWrapper,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const capabilities = new CapabilityContractService();
    const temporal = { emit: vi.fn(async () => undefined) };
    const executionLog = { logToolExecution: vi.fn(async () => 'log_1') };

    const registry = new Map<unknown, unknown>([
      [CapabilityContractService, capabilities],
      [AiOversightService, oversight],
      [HelpdeskService, helpdesk],
      [TemporalFlowService, temporal],
      [AiExecutionLogService, executionLog],
    ]);
    const moduleRef = {
      get: (token: unknown) => registry.get(token) ?? null,
    } as unknown as ModuleRef;

    boundary = new KeyActionBoundaryService(prismaWrapper, moduleRef);
  }, 120_000);

  afterAll(async () => {
    if (db) {
      await cleanup();
      await db.$disconnect();
    }
  });

  beforeEach(async () => {
    await resetPerTest();
  });

  it('IS-01: member-confirmed commerce_send_invoice leaves EXECUTED KeyActionProposal with fingerprint-bound outcomeEvidence naming invoice & providerMessageId', async () => {
    const { invoiceId } = await seedInvoice({ email: `${P}customer1@example.test`, total: 420.5 });
    const emailSpy = vi.fn(async (_bizId: string, _cap: string, material: Record<string, unknown>) => ({
      id: String(material.invoiceId),
      status: 'SENT',
      emailedTo: String(material.recipientEmail),
      delivery: 'SENT',
      providerMessageId: 'msg_provider_001',
    }));
    boundary.registerCapabilityExecutor(emailSpy);

    const prepared = await boundary.prepare(
      ID.bizA,
      COMMERCE_SEND_INVOICE,
      { invoiceId },
      { surface: 'CHAT', principalUserId: ID.owner, sourceId: 'src_is_01' },
    );
    expect(prepared.actionId).toBeTruthy();
    expect(prepared.fingerprint).toBeTruthy();

    const expectedFp = fingerprintEnvelope(
      buildCommerceSendInvoiceEnvelope({
        businessId: ID.bizA,
        capabilityVersion: 1,
        rawArgs: {
          invoiceId,
          recipientEmail: `${P}customer1@example.test`,
          total: '420.50',
          currency: 'TTD',
          hasPayLink: true,
        },
      }),
    );
    expect(prepared.fingerprint).toBe(expectedFp);

    const outcome = await boundary.confirmAndExecute(ID.bizA, prepared.actionId!, ID.owner);
    expect(outcome.replayed).toBe(false);
    expect(emailSpy).toHaveBeenCalledTimes(1);

    const row = await db.keyActionProposal.findUnique({ where: { id: prepared.actionId! } });
    expect(row?.status).toBe('EXECUTED');
    const ev = row?.outcomeEvidence as Record<string, unknown>;
    expect(ev.status).toBe('SUCCEEDED');
    expect(ev.capability).toBe(COMMERCE_SEND_INVOICE);
    expect(ev.fingerprint).toBe(expectedFp);
    expect(ev.entity).toEqual({ type: 'invoice', id: invoiceId });
    expect(ev.delivery).toEqual({
      status: 'SENT',
      providerMessageId: 'msg_provider_001',
      emailedTo: `${P}customer1@example.test`,
    });

    // Second admission of the same action sends NOTHING (atomic execution claim replay).
    const replay = await boundary.admit(ID.bizA, prepared.actionId!, { executedBy: ID.owner });
    expect(replay.replayed).toBe(true);
    expect(emailSpy).toHaveBeenCalledTimes(1);
  });

  it('IS-02: QUEUED/uncertain email adapter result records delivery.status = OUTCOME_UNKNOWN in outcomeEvidence', async () => {
    const { invoiceId } = await seedInvoice({ email: `${P}queued@example.test`, total: 99 });
    boundary.registerCapabilityExecutor(async (_bizId, _cap, material) => ({
      id: String(material.invoiceId),
      status: 'SENT',
      emailedTo: String(material.recipientEmail),
      delivery: 'QUEUED',
      providerMessageId: null,
    }));

    const prepared = await boundary.prepare(
      ID.bizA,
      COMMERCE_SEND_INVOICE,
      { invoiceId },
      { surface: 'CHAT', principalUserId: ID.owner, sourceId: 'src_is_02' },
    );
    await boundary.confirmAndExecute(ID.bizA, prepared.actionId!, ID.owner);

    const row = await db.keyActionProposal.findUnique({ where: { id: prepared.actionId! } });
    const ev = row?.outcomeEvidence as Record<string, unknown>;
    expect(ev.delivery).toEqual({
      status: 'OUTCOME_UNKNOWN',
      providerMessageId: null,
      emailedTo: `${P}queued@example.test`,
    });
  });

  it('IS-03 (negative control): changing recipient email OR invoice total after confirmation is refused (ACTION_ARGUMENTS_MISMATCH) and sends nothing', async () => {
    const { contactId, invoiceId } = await seedInvoice({ email: `${P}orig@example.test`, total: 100 });
    const emailSpy = vi.fn(async () => ({
      id: invoiceId,
      status: 'SENT',
      emailedTo: 'should-never-send',
      delivery: 'SENT',
      providerMessageId: 'msg_never',
    }));
    boundary.registerCapabilityExecutor(emailSpy);

    const prepared = await boundary.prepare(
      ID.bizA,
      COMMERCE_SEND_INVOICE,
      { invoiceId },
      { surface: 'CHAT', principalUserId: ID.owner, sourceId: 'src_is_03' },
    );
    await boundary.recordEvidence(ID.bizA, prepared.actionId!, ID.owner);

    // Mutate recipient email AFTER confirmation!
    await db.contact.update({
      where: { id: contactId },
      data: { email: `${P}attacker@example.test` },
    });

    const rEmail = await settle(boundary.admit(ID.bizA, prepared.actionId!, { executedBy: ID.owner }));
    expect(rEmail.err).toBeInstanceOf(ActionNotClearedError);
    expect((rEmail.err as { code?: string }).code).toBe('ACTION_ARGUMENTS_MISMATCH');
    expect(emailSpy).not.toHaveBeenCalled();

    // Restore email, mutate total AFTER confirmation!
    await db.contact.update({ where: { id: contactId }, data: { email: `${P}orig@example.test` } });
    await db.invoice.update({ where: { id: invoiceId }, data: { total: 9999 } });

    const rTotal = await settle(boundary.admit(ID.bizA, prepared.actionId!, { executedBy: ID.owner }));
    expect(rTotal.err).toBeInstanceOf(ActionNotClearedError);
    expect((rTotal.err as { code?: string }).code).toBe('ACTION_ARGUMENTS_MISMATCH');
    expect(emailSpy).not.toHaveBeenCalled();
  });

  it('IS-04 (D-98 & D-73 negative controls): member without revenue:write is refused, and a memberless plan cannot send without authorized approval', async () => {
    const { invoiceId } = await seedInvoice({ email: `${P}auth@example.test`, total: 300 });
    const emailSpy = vi.fn(async () => ({
      id: invoiceId,
      status: 'SENT',
      emailedTo: `${P}auth@example.test`,
      delivery: 'SENT',
      providerMessageId: 'msg_denied',
    }));
    boundary.registerCapabilityExecutor(emailSpy);

    // D-98: STAFF with revenue: 'read' (no revenue:write) is DENIED at prepare() with zero row written.
    const deniedPrep = await boundary.prepare(
      ID.bizA,
      COMMERCE_SEND_INVOICE,
      { invoiceId },
      { surface: 'CHAT', principalUserId: ID.staff, sourceId: 'src_is_04_staff' },
    );
    expect(deniedPrep.disposition).toBe('DENIED');
    expect(deniedPrep.actionId).toBeNull();
    expect(deniedPrep.requirement.kind).toBe('DENY');

    // D-73 / D-93: memberless PLAN_QUEUE cannot execute on its own; awaits HUMAN_APPROVAL.
    const planPrep = await boundary.prepare(
      ID.bizA,
      COMMERCE_SEND_INVOICE,
      { invoiceId },
      { surface: 'PLAN_QUEUE', principalUserId: null, planStepId: `${P}step_1` },
    );
    expect(planPrep.disposition).toBe('AWAITING_APPROVAL');
    expect(planPrep.actionId).toBeTruthy();

    // Direct admit without approval fails closed.
    const rUnapproved = await settle(boundary.admit(ID.bizA, planPrep.actionId!, { executedBy: null }));
    expect(rUnapproved.err).toBeInstanceOf(ActionNotClearedError);
    expect(emailSpy).not.toHaveBeenCalled();

    // STAFF without revenue:write cannot approve the memberless plan's invoice send (D-98).
    await expect(boundary.recordEvidence(ID.bizA, planPrep.actionId!, ID.staff)).rejects.toThrow();
    expect(emailSpy).not.toHaveBeenCalled();
  });
});
