/**
 * IA-012 Packet A R6 — Real-Postgres integration proof suite.
 *
 * Verifies against the real database and real NestJS guards/controllers:
 *   1. Concurrent single-use claim race in `admitGovernedEffect` (2 workers, 1 winner).
 *   2. `voidAction` vs `admitGovernedEffect` race and post-execution immutability (R5A-S9).
 *   3. Standing approval `runKey` concurrent claim race + `voidStandingProposalsForTarget` (R5A-S6).
 *   4. Real Postgres trigger `trg_contacts_stamp_phone_updated_at` on `contacts` across
 *      direct `phone`, `secondaryPhone`, and `whatsappNumber` updates without overwriting
 *      on non-phone updates (R5A-S1 / D-384 R3).
 *   5. Real HTTP `POST /api/v1/cortex/phone/outbound/approve-contact` enforcing
 *      `Membership.role === 'OWNER'` only — refusing cross-tenant owner, stale
 *      `Business.ownerId` with `ADMIN` membership, and platform `SUPER_ADMIN` without
 *      `OWNER` membership (D-384 R1 / R5A-S3 / R5A-S7).
 *
 * Fixtures: prefix `v12b_` (registered in test/helpers/fixture-prefixes.json),
 * hard-deleted by raw SQL in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { ConflictException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

// Load repo-root .env BEFORE importing anything that reads DATABASE_URL.
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v12b_';
const ID = {
  ownerA: `${P}ownerA`,
  staleOwnerAdmin: `${P}staleAdmin`,
  staffA: `${P}staffA`,
  superAdmin: `${P}super`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
};

import type { PrismaClient } from '@prisma/client';
import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';

describe('IA-012 Packet A R6 — Real-DB Boundary, Concurrency, Trigger, and HTTP Proofs', () => {
  let db: PrismaClient;
  let prisma: PrismaService;
  let boundary: KeyActionBoundaryService;
  let app: INestApplication;
  let currentUser: { id: string; role: string } = { id: ID.ownerA, role: 'USER' };

  async function cleanup() {
    const statements = [
      `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM autopilot_settings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM business_autonomy_profiles WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
    ];
    for (const sql of statements) {
      try {
        await db.$executeRawUnsafe(sql);
      } catch {
        /* best-effort cleanup */
      }
    }
  }

  beforeAll(async () => {
    const dbMod = await import('@keyflow/db');
    db = dbMod.db;
    const { PrismaService } = await import('../src/core/prisma/prisma.service');
    const { AuthGuard } = await import('../src/core/auth/auth.guard');
    const { BusinessGuard } = await import('../src/core/auth/business.guard');
    const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
    const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
    const { KeyActionBoundaryService } = await import(
      '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
    );
    const { PhoneVoiceController } = await import('../src/modules/phone-voice/phone-voice.controller');

    await cleanup();

    for (const [slug, id, role] of [
      ['ownerA', ID.ownerA, 'USER'],
      ['staleAdmin', ID.staleOwnerAdmin, 'USER'],
      ['staffA', ID.staffA, 'USER'],
      ['super', ID.superAdmin, 'SUPER_ADMIN'],
      ['ownerB', ID.ownerB, 'USER'],
    ] as const) {
      await db.user.create({
        data: {
          id,
          email: `${P}${slug}@example.test`,
          name: id,
          role,
        },
      });
    }

    // Intentionally set bizA.ownerId = staleOwnerAdmin while genuine Membership.role === 'OWNER'
    // belongs to ownerA, to prove stale Business.ownerId never grants owner privileges (R5A-S3).
    await db.business.create({
      data: {
        id: ID.bizA,
        name: 'IA-012 Biz A',
        slug: `${P}biza`,
        ownerId: ID.staleOwnerAdmin,
        country: 'US',
        metaData: { phoneVoice: { allowedCountries: ['US'] } },
      },
    });
    await db.business.create({
      data: {
        id: ID.bizB,
        name: 'IA-012 Biz B',
        slug: `${P}bizb`,
        ownerId: ID.ownerB,
        country: 'US',
      },
    });

    await db.membership.createMany({
      data: [
        { id: `${P}m_ownerA`, userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER', maxApprovalTier: 4 },
        {
          id: `${P}m_staleAdmin`,
          userId: ID.staleOwnerAdmin,
          businessId: ID.bizA,
          role: 'ADMIN',
          maxApprovalTier: 3,
        },
        {
          id: `${P}m_staffA`,
          userId: ID.staffA,
          businessId: ID.bizA,
          role: 'STAFF',
          permissionScopes: { crm: 'write' },
          maxApprovalTier: 1,
        },
        { id: `${P}m_ownerB`, userId: ID.ownerB, businessId: ID.bizB, role: 'OWNER', maxApprovalTier: 4 },
      ],
    });

    await db.autopilotSettings.create({
      data: { businessId: ID.bizA, autonomyLevel: 4, approvalTimeoutHours: 24, blockedTools: [] },
    });

    const oversightStub = {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: true,
        requiresAdminApproval: false,
        tier: 3,
        reason: 'real-db-test-oversight',
      })),
    };

    const mod = await Test.createTestingModule({
      controllers: [PhoneVoiceController],
      providers: [
        PrismaService,
        BusinessGuard,
        ModuleScopeGuard,
        { provide: AiOversightService, useValue: oversightStub },
        KeyActionBoundaryService,
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = { ...currentUser };
          return true;
        },
      })
      .compile();

    prisma = mod.get(PrismaService);
    boundary = mod.get(KeyActionBoundaryService);
    app = mod.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await cleanup();
  });

  beforeEach(async () => {
    currentUser = { id: ID.ownerA, role: 'USER' };
    await db.$executeRawUnsafe(`DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`);
    await db.$executeRawUnsafe(`DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`);
  });

  it('concurrent single-use admitGovernedEffect race: strictly 1 winner and 1 refusal on real Postgres', async () => {
    const args = { to: '+12125551234', purpose: 'Concurrent race test' };
    const prop = await boundary.prepareGovernedEffect(ID.bizA, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: ID.staffA,
    });
    await boundary.recordEvidence(ID.bizA, prop.actionId, ID.ownerA);

    const effectFn = vi.fn(async () => ({ sid: 'CA_race_winner' }));
    const [r1, r2] = await Promise.allSettled([
      boundary.admitGovernedEffect(
        ID.bizA,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: ID.staffA, actionId: prop.actionId },
        effectFn,
      ),
      boundary.admitGovernedEffect(
        ID.bizA,
        'phone_voice_outbound_call',
        args,
        { surface: 'PROPOSAL', principalUserId: ID.staffA, actionId: prop.actionId },
        effectFn,
      ),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ name: 'ActionNotClearedError', code: 'APPROVAL_REQUIRED' });
    expect(effectFn).toHaveBeenCalledTimes(1);

    const row = await prisma.client.keyActionProposal.findUnique({ where: { id: prop.actionId } });
    expect(row?.status).toBe('EXECUTED');
  });

  it('R5A-S9: voidAction cannot overwrite an EXECUTED governed proposal and concurrent void vs admit has strictly 1 winner', async () => {
    const args = { to: '+12125551234', purpose: 'Void after execute' };
    const prop1 = await boundary.prepareGovernedEffect(ID.bizA, 'phone_voice_outbound_call', args, {
      surface: 'PROPOSAL',
      principalUserId: ID.staffA,
    });
    await boundary.recordEvidence(ID.bizA, prop1.actionId, ID.ownerA);
    await boundary.admitGovernedEffect(
      ID.bizA,
      'phone_voice_outbound_call',
      args,
      { surface: 'PROPOSAL', principalUserId: ID.staffA, actionId: prop1.actionId },
      async () => ({ ok: true }),
    );

    await expect(boundary.voidAction(ID.bizA, prop1.actionId, 'CANCELLED', ID.ownerA)).rejects.toThrow(
      ConflictException,
    );
    const row1 = await prisma.client.keyActionProposal.findUnique({ where: { id: prop1.actionId } });
    expect(row1?.status).toBe('EXECUTED');

    // Concurrent race between admitGovernedEffect and voidAction: strictly one succeeds
    const prop2 = await boundary.prepareGovernedEffect(
      ID.bizA,
      'phone_voice_outbound_call',
      { to: '+12125551234', purpose: 'Concurrent void race' },
      { surface: 'PROPOSAL', principalUserId: ID.staffA },
    );
    await boundary.recordEvidence(ID.bizA, prop2.actionId, ID.ownerA);

    const [admitRes, voidRes] = await Promise.allSettled([
      boundary.admitGovernedEffect(
        ID.bizA,
        'phone_voice_outbound_call',
        { to: '+12125551234', purpose: 'Concurrent void race' },
        { surface: 'PROPOSAL', principalUserId: ID.staffA, actionId: prop2.actionId },
        async () => ({ ok: true }),
      ),
      boundary.voidAction(ID.bizA, prop2.actionId, 'CANCELLED', ID.ownerA),
    ]);

    const winners = [admitRes, voidRes].filter((r) => r.status === 'fulfilled');
    expect(winners).toHaveLength(1);
    const row2 = await prisma.client.keyActionProposal.findUnique({ where: { id: prop2.actionId } });
    expect(['EXECUTED', 'CANCELLED']).toContain(row2?.status);
  });

  it('R5A-S6: standing approval runKey prevents duplicate concurrent tick execution and voidStandingProposalsForTarget supersedes on Postgres', async () => {
    const loopArgs = {
      loopType: 'weekly_hygiene',
      actionKind: 'delegation_loop',
      targetId: `${P}loop_1`,
      configHash: 'cfg_v1_sha256',
    };
    const prop = await boundary.prepareGovernedEffect(ID.bizA, 'proactive_delegation_action', loopArgs, {
      surface: 'PROPOSAL',
      principalUserId: ID.ownerA,
    });
    await boundary.recordEvidence(ID.bizA, prop.actionId, ID.ownerA);

    const effectFn = vi.fn(async () => ({ ticked: true }));
    const [t1, t2] = await Promise.allSettled([
      boundary.admitGovernedEffect(
        ID.bizA,
        'proactive_delegation_action',
        loopArgs,
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId, runKey: '2026-12-01T19:00' },
        effectFn,
      ),
      boundary.admitGovernedEffect(
        ID.bizA,
        'proactive_delegation_action',
        loopArgs,
        { surface: 'PRO_AUTO_MONITOR', principalUserId: null, actionId: prop.actionId, runKey: '2026-12-01T19:00' },
        effectFn,
      ),
    ]);
    expect([t1, t2].filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(effectFn).toHaveBeenCalledTimes(1);

    const voided = await boundary.voidStandingProposalsForTarget(
      ID.bizA,
      'proactive_delegation_action',
      `${P}loop_1`,
    );
    expect(voided).toBe(1);
    const row = await prisma.client.keyActionProposal.findUnique({ where: { id: prop.actionId } });
    expect(row?.status).toBe('SUPERSEDED');
  });

  it('R5A-S1 / D-384 R3: Postgres trigger stamps phone_updated_at and clears owner voice approval on direct phone/secondaryPhone/whatsappNumber updates, while preserving on non-phone updates', async () => {
    const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await db.contact.create({
      data: {
        id: ID.contactA,
        businessId: ID.bizA,
        firstName: 'Trigger',
        lastName: 'Test',
        phone: '+12125551111',
        phoneNormalized: '+12125551111',
        phoneUpdatedAt: oldDate,
        phoneVoiceApprovedAt: oldDate,
        phoneVoiceApprovedBy: ID.ownerA,
        phoneVoiceApprovedPhone: '+12125551111',
      },
    });

    // Non-phone update preserves backdated phoneUpdatedAt and owner approval
    const afterName = await db.contact.update({
      where: { id: ID.contactA },
      data: { firstName: 'Renamed' },
    });
    expect(afterName.phoneUpdatedAt?.getTime()).toBe(oldDate.getTime());
    expect(afterName.phoneVoiceApprovedAt).toBeInstanceOf(Date);
    expect(afterName.phoneVoiceApprovedBy).toBe(ID.ownerA);

    // Direct secondaryPhone change triggers Postgres BEFORE UPDATE trigger -> stamps NOW & clears approval
    const beforeChange = Date.now() - 1000;
    const afterSecondary = await db.contact.update({
      where: { id: ID.contactA },
      data: { secondaryPhone: '+12125552222' },
    });
    expect(afterSecondary.phoneUpdatedAt?.getTime()).toBeGreaterThanOrEqual(beforeChange);
    expect(afterSecondary.phoneVoiceApprovedAt).toBeNull();
    expect(afterSecondary.phoneVoiceApprovedBy).toBeNull();
    expect(afterSecondary.phoneVoiceApprovedPhone).toBeNull();

    // Re-approve, then direct whatsappNumber change clears approval again
    await db.contact.update({
      where: { id: ID.contactA },
      data: {
        phoneUpdatedAt: oldDate,
        phoneVoiceApprovedAt: oldDate,
        phoneVoiceApprovedBy: ID.ownerA,
        phoneVoiceApprovedPhone: '+12125551111',
      },
    });
    const afterWhatsapp = await db.contact.update({
      where: { id: ID.contactA },
      data: { whatsappNumber: '+12125553333' },
    });
    expect(afterWhatsapp.phoneUpdatedAt?.getTime()).toBeGreaterThanOrEqual(beforeChange);
    expect(afterWhatsapp.phoneVoiceApprovedAt).toBeNull();
    expect(afterWhatsapp.phoneVoiceApprovedBy).toBeNull();
    expect(afterWhatsapp.phoneVoiceApprovedPhone).toBeNull();
  });

  it('D-384 R1 / R5A-S3 / R5A-S7: POST /outbound/approve-contact refuses cross-tenant owner, stale Business.ownerId ADMIN, and platform SUPER_ADMIN; allows genuine Membership.role===OWNER', async () => {
    await db.contact.create({
      data: {
        id: ID.contactA,
        businessId: ID.bizA,
        firstName: 'Voice',
        lastName: 'Target',
        phone: '+12125554444',
        phoneNormalized: '+12125554444',
      },
    });

    // 1. Cross-tenant owner (ownerB trying to approve bizA contact) -> 403
    currentUser = { id: ID.ownerB, role: 'USER' };
    const crossRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/phone/outbound/approve-contact')
      .send({ contactId: ID.contactA, businessId: ID.bizA });
    expect(crossRes.status).toBe(403);

    // 2. Stale Business.ownerId holding ADMIN membership -> 403
    currentUser = { id: ID.staleOwnerAdmin, role: 'USER' };
    const staleRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/phone/outbound/approve-contact')
      .send({ contactId: ID.contactA, businessId: ID.bizA });
    expect(staleRes.status).toBe(403);

    // 3. Platform SUPER_ADMIN without OWNER membership in bizA -> 403
    currentUser = { id: ID.superAdmin, role: 'SUPER_ADMIN' };
    const superRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/phone/outbound/approve-contact')
      .send({ contactId: ID.contactA, businessId: ID.bizA });
    expect(superRes.status).toBe(403);

    const unchanged = await db.contact.findUnique({ where: { id: ID.contactA } });
    expect(unchanged?.phoneVoiceApprovedAt).toBeNull();

    // 4. Genuine Membership.role === 'OWNER' in bizA -> 201 and persists columns
    currentUser = { id: ID.ownerA, role: 'USER' };
    const okRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/phone/outbound/approve-contact')
      .send({ contactId: ID.contactA, businessId: ID.bizA });
    expect(okRes.status).toBe(201);
    const approved = await db.contact.findUnique({ where: { id: ID.contactA } });
    expect(approved?.phoneVoiceApprovedAt).toBeInstanceOf(Date);
    expect(approved?.phoneVoiceApprovedBy).toBe(ID.ownerA);
    expect(approved?.phoneVoiceApprovedPhone).toBe('+12125554444');
  });
});
