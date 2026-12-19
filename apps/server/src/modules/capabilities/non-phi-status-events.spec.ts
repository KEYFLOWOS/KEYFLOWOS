/**
 * E1 CAP-NON-PHI-GUARD — AC10 / AC16 at the REST layer (ReusableCapabilitiesController):
 * GET non-phi/status answers any member (no owner check, no data about people) and
 * GET non-phi/events answers the owner and platform SUPER_ADMIN only (Q4=A); a staff
 * member gets 403 BUSINESS_PROFILE_OWNER_ONLY before anything is read.
 */
import { describe, it, expect, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ReusableCapabilitiesController } from './reusable-capabilities.controller';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

function controllerOn() {
  const rows = [
    {
      id: 'cbe_2',
      kind: 'REFUSED',
      surface: 'bookings.public.create',
      entityType: 'booking',
      actorKind: 'public',
      actorUserId: null,
      violationKinds: ['CLINICAL_AUDIOGRAM_MEASUREMENT'],
      violationPaths: ['notes'],
      modeFrom: null,
      modeTo: null,
      resolvedFrom: null,
      counts: null,
      createdAt: new Date('2026-12-17T10:00:00Z'),
    },
  ];
  const findMany = vi.fn(async () => rows);
  const prisma = {
    client: {
      business: {
        findUnique: vi.fn(async () => ({
          archetype: 'audiology_practice_non_phi',
          complianceData: { archetypePackId: 'audiology_practice_non_phi', activatedAt: '2026-12-01T00:00:00.000Z' },
        })),
      },
      membership: {
        findUnique: vi.fn(async (args: { where: { userId_businessId: { userId: string } } }) =>
          args.where.userId_businessId.userId === 'owner_1' ? { role: 'OWNER' } : { role: 'STAFF' },
        ),
      },
      complianceBoundaryEvent: { findMany },
      user: { findMany: vi.fn(async () => []) },
    },
  };
  const ctrl = new ReusableCapabilitiesController(prisma as never, new NonPhiBoundaryService(prisma as never));
  return { ctrl, findMany };
}

describe('E1 AC10 / AC16 — non-phi/status and non-phi/events', () => {
  it('status: any member reads mode, source and since; changedBy is null before records began', async () => {
    const { ctrl } = controllerOn();
    await expect(ctrl.nonPhiStatus('biz_1')).resolves.toEqual({
      businessId: 'biz_1',
      mode: 'NON_PHI_PRACTICE',
      resolvedFrom: 'pack',
      since: '2026-12-01T00:00:00.000Z',
      changedBy: null,
    });
  });

  it('events: a staff member is refused 403 BUSINESS_PROFILE_OWNER_ONLY before the table is read', async () => {
    const { ctrl, findMany } = controllerOn();
    const err = await ctrl
      .nonPhiEvents('biz_1', {}, { user: { id: 'staff_1', role: 'USER' } })
      .then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).getResponse()).toMatchObject({ code: 'BUSINESS_PROFILE_OWNER_ONLY' });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('events: the owner and a SUPER_ADMIN read the rows with plain labels', async () => {
    const { ctrl } = controllerOn();
    for (const user of [{ id: 'owner_1', role: 'USER' }, { id: 'platform_1', role: 'SUPER_ADMIN' }]) {
      const page = await ctrl.nonPhiEvents('biz_1', { kind: 'REFUSED' }, { user });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toMatchObject({
        surfaceLabel: 'Public booking page',
        kindLabels: ['a hearing test result'],
        actorName: null,
        createdAt: '2026-12-17T10:00:00.000Z',
      });
    }
  });
});
