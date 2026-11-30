import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

import { db } from '@keyflow/db';
import { PrismaService } from '../src/core/prisma/prisma.service';
import { IdentityService } from '../src/modules/identity/identity.service';
import type { BlueprintService } from '../src/modules/blueprint/blueprint.service';
import { sqlLikePrefix } from './helpers/sql-like.js';

const P = 'v92v_';

const ID = {
  userUsd: `${P}user_usd`,
  userTtd: `${P}user_ttd`,
  userDefault: `${P}user_default`,
  userRebootstrapTtd: `${P}user_re_ttd`,
  userRebootstrapUsd: `${P}user_re_usd`,
  userInvalid: `${P}user_invalid`,
};

async function cleanup() {
  await db.$executeRawUnsafe(`DELETE FROM memberships WHERE user_id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM businesses WHERE owner_id LIKE ${sqlLikePrefix(P)}`);
  await db.$executeRawUnsafe(`DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`);
}

describe('P372 FG-BOOTSTRAP-CURRENCY (real Postgres, D-242): POST /identity/bootstrap persists initial currency and preserves existing business currency', () => {
  const prisma = new PrismaService();
  const blueprintStub = { inferFromOnboarding: async () => ({}) } as unknown as BlueprintService;
  const service = new IdentityService(prisma, blueprintStub, undefined as never);

  beforeEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
  });

  it('P372-I01: creates a new business with currency=USD when requested on first bootstrap', async () => {
    const result = await service.bootstrapUser({
      userId: ID.userUsd,
      email: `${P}user_usd@test.local`,
      company: 'USD Pricing Workspace',
      currency: 'USD',
    });

    expect(result.isNewBusiness).toBe(true);
    expect(result.business.currency).toBe('USD');

    const persisted = await db.business.findUnique({
      where: { id: result.business.id },
      select: { id: true, currency: true, ownerId: true },
    });
    expect(persisted).toEqual({
      id: result.business.id,
      currency: 'USD',
      ownerId: ID.userUsd,
    });
  });

  it('P372-I02: creates a new business with currency=TTD when explicitly requested or omitted', async () => {
    const explicit = await service.bootstrapUser({
      userId: ID.userTtd,
      email: `${P}user_ttd@test.local`,
      company: 'TTD Explicit Workspace',
      currency: 'TTD',
    });
    expect(explicit.isNewBusiness).toBe(true);
    expect(explicit.business.currency).toBe('TTD');

    const defaulted = await service.bootstrapUser({
      userId: ID.userDefault,
      email: `${P}user_default@test.local`,
      company: 'Default Currency Workspace',
    });
    expect(defaulted.isNewBusiness).toBe(true);
    expect(defaulted.business.currency).toBe('TTD');

    const persistedDefault = await db.business.findUnique({
      where: { id: defaulted.business.id },
      select: { currency: true },
    });
    expect(persistedDefault?.currency).toBe('TTD');
  });

  it('P372-I03: re-bootstrapping an existing business never mutates its persisted currency in either direction', async () => {
    const createdTtd = await service.bootstrapUser({
      userId: ID.userRebootstrapTtd,
      email: `${P}user_re_ttd@test.local`,
      company: 'Stay TTD Workspace',
      currency: 'TTD',
    });
    expect(createdTtd.business.currency).toBe('TTD');

    const secondCall = await service.bootstrapUser({
      userId: ID.userRebootstrapTtd,
      email: `${P}user_re_ttd@test.local`,
      currency: 'USD',
    });
    expect(secondCall.isNewBusiness).toBe(false);
    expect(secondCall.business.id).toBe(createdTtd.business.id);
    expect(secondCall.business.currency).toBe('TTD');

    const rowTtd = await db.business.findUnique({
      where: { id: createdTtd.business.id },
      select: { currency: true },
    });
    expect(rowTtd?.currency).toBe('TTD');

    const createdUsd = await service.bootstrapUser({
      userId: ID.userRebootstrapUsd,
      email: `${P}user_re_usd@test.local`,
      company: 'Stay USD Workspace',
      currency: 'USD',
    });
    expect(createdUsd.business.currency).toBe('USD');

    const secondUsdCall = await service.bootstrapUser({
      userId: ID.userRebootstrapUsd,
      email: `${P}user_re_usd@test.local`,
      currency: 'TTD',
    });
    expect(secondUsdCall.isNewBusiness).toBe(false);
    expect(secondUsdCall.business.id).toBe(createdUsd.business.id);
    expect(secondUsdCall.business.currency).toBe('USD');

    const rowUsd = await db.business.findUnique({
      where: { id: createdUsd.business.id },
      select: { currency: true },
    });
    expect(rowUsd?.currency).toBe('USD');
  });

  it('P372-I04: invalid currency throws BadRequestException and leaves zero rows in Postgres', async () => {
    await expect(
      service.bootstrapUser({
        userId: ID.userInvalid,
        email: `${P}user_invalid@test.local`,
        company: 'Invalid Currency Workspace',
        currency: 'EUR' as unknown as 'TTD' | 'USD',
      }),
    ).rejects.toThrow(BadRequestException);

    const userRow = await db.user.findUnique({ where: { id: ID.userInvalid } });
    const bizRows = await db.business.findMany({ where: { ownerId: ID.userInvalid } });
    expect(userRow).toBeNull();
    expect(bizRows).toHaveLength(0);
  });
});
