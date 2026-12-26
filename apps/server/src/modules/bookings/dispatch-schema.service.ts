import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { WorkerDeviceSessionService } from '../../core/auth/worker-device-session.service';

export type DispatchFieldState = 'ASSIGNED' | 'EN_ROUTE' | 'ON_SITE' | 'DONE' | 'COULD_NOT_COMPLETE';

export interface UpsertLocationProfileInput {
  timezone?: string;
  dailyJobCap?: number;
  slotDurationMinutes?: number;
  isPublic?: boolean;
  openingHours?: Prisma.InputJsonValue | null;
  portalNotes?: string | null;
  active?: boolean;
}

export interface CreateDispatchCampaignInput {
  label: string;
  orgUnitId?: string | null;
  serviceId?: string | null;
  capOverride?: number | null;
  sourceChannel?: string | null;
  utmSource?: string | null;
  utmCampaign?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  active?: boolean;
}

export interface AttachJobProofPhotoInput {
  mediaAssetId: string;
  caption?: string | null;
  sha256Hex?: string | null;
  metadataStripped?: boolean;
  capturedByUserId?: string | null;
}

export interface DispatchCompletionActor {
  userId?: string | null;
  membershipId?: string | null;
  deviceSessionId?: string | null;
  overrideReason?: string | null;
}

export interface DispatchCompletionAuthResult {
  authorized: true;
  mode: 'assigned_worker' | 'admin_override' | 'unrestricted';
  actorUserId: string | null;
  actorMembershipId: string | null;
  overrideByUserId: string | null;
  overrideReason: string | null;
}

export interface LegacyDispatchLocationRecord {
  id: string;
  name: string;
  address?: string;
  timezone?: string;
  dailyCapacityCap?: number;
  slotDurationMinutes?: number;
  active?: boolean;
}

export interface LegacyDispatchCrewRecord {
  id: string;
  name: string;
  role?: string;
  active?: boolean;
}

export interface LegacyDispatchCampaignRecord {
  id: string;
  locationId?: string;
  code: string;
  label?: string;
  serviceType?: string;
  dailyCapOverride?: number | null;
  crmAttribution?: {
    sourceChannel?: string;
    utmSource?: string;
    utmCampaign?: string;
  };
  active?: boolean;
  expiresAt?: string | null;
}

export interface LegacyDispatchJobRecord {
  id: string;
  jobNumber: string;
  locationId?: string;
  crewMemberId?: string | null;
  serviceDate: string;
  slotStart: string;
  slotEnd: string;
  contactId?: string | null;
  serviceType?: string;
  qrCampaignId?: string | null;
  status?: string;
  completionNotes?: string | null;
  incompleteReason?: string | null;
  rescheduleCount?: number;
  completedAt?: string | null;
}

export interface LegacyDispatchBoardMigrationReport {
  businessId: string;
  dryRun: boolean;
  hasLegacyStore: boolean;
  locations: {
    matchedExistingBranch: Array<{ legacyId: string; orgUnitId: string; name: string }>;
    createdBranch: Array<{ legacyId: string; orgUnitId: string | null; name: string }>;
    alreadyMigrated: string[];
  };
  crew: {
    matched: Array<{ legacyId: string; legacyName: string; staffMemberId: string }>;
    unmatched: Array<{
      legacyId: string;
      legacyName: string;
      legacyRole: string;
      suggestedActions: {
        linkToExistingStaff: { legacyCrewId: string; targetStaffMemberId: null };
        createNonSeatContractor: { name: string; isContractor: true; consumesPaidSeat: false };
      };
    }>;
    ambiguous: Array<{ legacyId: string; legacyName: string; candidateStaffIds: string[] }>;
  };
  campaigns: {
    migrated: Array<{ legacyId: string; campaignId: string | null; label: string }>;
    alreadyMigrated: string[];
  };
  jobs: {
    migrated: Array<{ legacyId: string; dispatchJobId: string | null; bookingId: string | null; jobNumber: string }>;
    alreadyMigrated: string[];
    skipped: Array<{
      legacyId: string;
      jobNumber: string;
      reason: 'invalid_or_missing_contact' | 'missing_service' | 'invalid_slot' | 'slot_taken';
      detail: string;
    }>;
  };
}

/**
 * H1-E3-DISPATCH-SCHEMA (D-414 Rulings #4, #5, #6 — OQ-E3-01, OQ-E3-02, OQ-E3-03):
 *
 * Generic, industry-agnostic (D-388) normalized dispatch schema service:
 *  - LocationProfile (1:1 extension on OrgUnit where type = BRANCH)
 *  - StaffMember.membershipId (optional per-business unique sign-in binding) + isContractor (non-seat profile)
 *  - DispatchCampaign (server-minted >=128-bit random publicCode)
 *  - DispatchJob (1:1 on Booking, requiresAuthenticatedCompletion fail-closed completion guard)
 *  - CrewAssignment (free business role label) & JobProofPhoto (bound to MediaAsset)
 *  - Dry-run-first, idempotent JSON-to-table migration from Business.metaData.dispatchQrBoard
 *    that NEVER auto-creates paid Membership seats for unmatched legacy crew names.
 */
@Injectable()
export class DispatchSchemaService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(WorkerDeviceSessionService) private readonly workerSessions?: WorkerDeviceSessionService,
  ) {}

  private mintSecurePublicCode(prefix: string): string {
    // 24 random bytes = 192 bits of entropy (>= 128-bit requirement in E3 §3.4).
    return `${prefix}_${randomBytes(24).toString('base64url')}`;
  }

  /**
   * OQ-E3-01 (D-414 Ruling #4): Attach or update the 1:1 LocationProfile extension
   * on an existing same-business OrgUnit of type BRANCH.
   */
  async upsertBranchLocationProfile(
    businessId: string,
    orgUnitId: string,
    input: UpsertLocationProfileInput,
  ) {
    const orgUnit = await this.prisma.client.orgUnit.findFirst({
      where: { id: orgUnitId, businessId },
      select: { id: true, businessId: true, type: true, name: true },
    });
    if (!orgUnit) {
      throw new NotFoundException('Branch org unit not found for this business.');
    }
    if (orgUnit.type !== 'BRANCH') {
      throw new BadRequestException('LocationProfile can only be attached to an OrgUnit with type BRANCH.');
    }

    if (input.dailyJobCap !== undefined && (!Number.isInteger(input.dailyJobCap) || input.dailyJobCap < 1 || input.dailyJobCap > 10000)) {
      throw new BadRequestException('dailyJobCap must be an integer between 1 and 10000.');
    }
    if (
      input.slotDurationMinutes !== undefined &&
      (!Number.isInteger(input.slotDurationMinutes) || input.slotDurationMinutes < 5 || input.slotDurationMinutes > 1440)
    ) {
      throw new BadRequestException('slotDurationMinutes must be an integer between 5 and 1440.');
    }

    const existing = await this.prisma.client.locationProfile.findFirst({
      where: { businessId, orgUnitId },
      select: { id: true, publicKey: true },
    });

    const shouldMintPublicKey = input.isPublic === true && !existing?.publicKey;
    const publicKey = shouldMintPublicKey ? this.mintSecurePublicCode('loc') : existing?.publicKey ?? null;

    return this.prisma.client.locationProfile.upsert({
      where: { orgUnitId },
      create: {
        businessId,
        orgUnitId,
        timezone: input.timezone?.trim() || 'UTC',
        dailyJobCap: input.dailyJobCap ?? 20,
        slotDurationMinutes: input.slotDurationMinutes ?? 60,
        isPublic: input.isPublic ?? false,
        publicKey,
        openingHours: input.openingHours ?? undefined,
        portalNotes: input.portalNotes ?? null,
        active: input.active ?? true,
      },
      update: {
        ...(input.timezone !== undefined ? { timezone: input.timezone.trim() || 'UTC' } : {}),
        ...(input.dailyJobCap !== undefined ? { dailyJobCap: input.dailyJobCap } : {}),
        ...(input.slotDurationMinutes !== undefined ? { slotDurationMinutes: input.slotDurationMinutes } : {}),
        ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
        ...(shouldMintPublicKey ? { publicKey } : {}),
        ...(input.openingHours !== undefined ? { openingHours: input.openingHours ?? undefined } : {}),
        ...(input.portalNotes !== undefined ? { portalNotes: input.portalNotes } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
    });
  }

  async listBranchLocationProfiles(businessId: string, activeOnly = true, take = 100) {
    return this.prisma.client.locationProfile.findMany({
      where: {
        businessId,
        ...(activeOnly ? { active: true } : {}),
      },
      include: {
        orgUnit: { select: { id: true, name: true, type: true, address: true, city: true, country: true, phone: true, email: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.max(1, Math.min(200, take)),
    });
  }

  /**
   * OQ-E3-02 (D-414 Ruling #5): Link or unlink a StaffMember to a same-business Membership.
   * Rejects cross-business memberships and duplicate membership links within the business.
   */
  async linkStaffMemberToMembership(
    businessId: string,
    staffMemberId: string,
    membershipId: string | null,
  ) {
    const staff = await this.prisma.client.staffMember.findFirst({
      where: { id: staffMemberId, businessId, deletedAt: null },
      select: { id: true, businessId: true, name: true },
    });
    if (!staff) {
      throw new NotFoundException('Staff member not found for this business.');
    }

    if (membershipId !== null) {
      const membership = await this.prisma.client.membership.findFirst({
        where: { id: membershipId, businessId },
        select: { id: true, businessId: true, userId: true },
      });
      if (!membership) {
        throw new ForbiddenException('Membership does not belong to this business.');
      }

      const conflict = await this.prisma.client.staffMember.findFirst({
        where: {
          businessId,
          membershipId,
          id: { not: staffMemberId },
          deletedAt: null,
        },
        select: { id: true, name: true },
      });
      if (conflict) {
        throw new ConflictException(
          `Membership is already linked to staff member "${conflict.name}" in this business.`,
        );
      }
    }

    return this.prisma.client.staffMember.update({
      where: { id: staffMemberId },
      data: {
        membershipId,
        ...(membershipId !== null ? { isContractor: false } : {}),
      },
    });
  }

  /**
   * OQ-E3-03 (D-414 Ruling #6): Create a non-seat contractor/resource profile that
   * can be scheduled and assigned without consuming a paid Membership seat.
   */
  async createNonSeatContractorProfile(
    businessId: string,
    input: { name: string; hourlyRate?: number | null },
  ) {
    const name = input.name.trim();
    if (!name || name.length > 160) {
      throw new BadRequestException('Contractor/resource name must be between 1 and 160 characters.');
    }
    return this.prisma.client.staffMember.create({
      data: {
        businessId,
        name,
        membershipId: null,
        isContractor: true,
        ...(input.hourlyRate !== undefined && input.hourlyRate !== null ? { hourlyRate: input.hourlyRate } : {}),
      },
    });
  }

  /**
   * E3 §3.4: Create a DispatchCampaign with a server-minted >=128-bit random publicCode.
   * Caller-supplied labels stay in `label`; `publicCode` is always generated server-side.
   */
  async createDispatchCampaign(businessId: string, input: CreateDispatchCampaignInput) {
    const label = input.label.trim();
    if (!label || label.length > 120) {
      throw new BadRequestException('Campaign label must be between 1 and 120 characters.');
    }

    if (input.orgUnitId) {
      const orgUnit = await this.prisma.client.orgUnit.findFirst({
        where: { id: input.orgUnitId, businessId, type: 'BRANCH' },
        select: { id: true },
      });
      if (!orgUnit) {
        throw new NotFoundException('Branch org unit not found for this business.');
      }
    }

    if (input.serviceId) {
      const service = await this.prisma.client.service.findFirst({
        where: { id: input.serviceId, businessId, deletedAt: null },
        select: { id: true },
      });
      if (!service) {
        throw new NotFoundException('Service not found for this business.');
      }
    }

    return this.prisma.client.dispatchCampaign.create({
      data: {
        businessId,
        orgUnitId: input.orgUnitId ?? null,
        serviceId: input.serviceId ?? null,
        label,
        publicCode: this.mintSecurePublicCode('cmp'),
        capOverride: input.capOverride ?? null,
        sourceChannel: input.sourceChannel ?? null,
        utmSource: input.utmSource ?? null,
        utmCampaign: input.utmCampaign ?? null,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        active: input.active ?? true,
      },
    });
  }

  async listDispatchCampaigns(businessId: string, activeOnly = true, take = 100) {
    return this.prisma.client.dispatchCampaign.findMany({
      where: {
        businessId,
        ...(activeOnly ? { active: true } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.max(1, Math.min(200, take)),
    });
  }

  /**
   * E3 §3.2: Assign a same-business StaffMember to a DispatchJob with a free business role label (D-388).
   */
  async assignCrewToJob(
    businessId: string,
    dispatchJobId: string,
    staffMemberId: string,
    role = 'worker',
    isLead = false,
  ) {
    const [job, staff] = await Promise.all([
      this.prisma.client.dispatchJob.findFirst({
        where: { id: dispatchJobId, businessId },
        select: { id: true },
      }),
      this.prisma.client.staffMember.findFirst({
        where: { id: staffMemberId, businessId, deletedAt: null },
        select: { id: true },
      }),
    ]);
    if (!job) throw new NotFoundException('Dispatch job not found for this business.');
    if (!staff) throw new NotFoundException('Staff member not found for this business.');

    const normalizedRole = role.trim() || 'worker';
    return this.prisma.client.crewAssignment.upsert({
      where: {
        dispatchJobId_staffMemberId: { dispatchJobId, staffMemberId },
      },
      create: {
        businessId,
        dispatchJobId,
        staffMemberId,
        role: normalizedRole,
        isLead,
      },
      update: {
        role: normalizedRole,
        isLead,
      },
    });
  }

  /**
   * E3 §3.7: Attach a same-business MediaAsset row as proof photo on a DispatchJob.
   */
  async attachJobProofPhoto(businessId: string, dispatchJobId: string, input: AttachJobProofPhotoInput) {
    const [job, asset] = await Promise.all([
      this.prisma.client.dispatchJob.findFirst({
        where: { id: dispatchJobId, businessId },
        select: { id: true },
      }),
      this.prisma.client.mediaAsset.findFirst({
        where: { id: input.mediaAssetId, businessId },
        select: { id: true },
      }),
    ]);
    if (!job) throw new NotFoundException('Dispatch job not found for this business.');
    if (!asset) throw new ForbiddenException('MediaAsset does not belong to this business.');

    return this.prisma.client.jobProofPhoto.upsert({
      where: {
        dispatchJobId_mediaAssetId: { dispatchJobId, mediaAssetId: input.mediaAssetId },
      },
      create: {
        businessId,
        dispatchJobId,
        mediaAssetId: input.mediaAssetId,
        caption: input.caption ?? null,
        sha256Hex: input.sha256Hex ?? null,
        metadataStripped: input.metadataStripped ?? false,
        capturedByUserId: input.capturedByUserId ?? null,
      },
      update: {
        caption: input.caption ?? null,
        ...(input.sha256Hex !== undefined ? { sha256Hex: input.sha256Hex } : {}),
        ...(input.metadataStripped !== undefined ? { metadataStripped: input.metadataStripped } : {}),
      },
    });
  }

  async listJobProofPhotos(businessId: string, dispatchJobId: string, take = 50) {
    return this.prisma.client.jobProofPhoto.findMany({
      where: { businessId, dispatchJobId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.max(1, Math.min(100, take)),
    });
  }

  /**
   * D-414 Ruling #5 (OQ-E3-02):
   * Blocks and nullifies job completion when a worker who should be signed in is NOT
   * authenticated with an active membership/device session, OR is not an assigned crew
   * member on the job (unless an OWNER/ADMIN supplies an explicit audited override reason).
   */
  async assertDispatchCompletionAuthorized(
    businessId: string,
    dispatchJobId: string,
    actor: DispatchCompletionActor,
  ): Promise<DispatchCompletionAuthResult> {
    const job = await this.prisma.client.dispatchJob.findFirst({
      where: { id: dispatchJobId, businessId },
      include: {
        crewAssignments: {
          include: {
            staffMember: { select: { id: true, membershipId: true, isContractor: true } },
          },
        },
      },
    });
    if (!job) {
      throw new NotFoundException('Dispatch job not found for this business.');
    }

    if (!job.requiresAuthenticatedCompletion) {
      return {
        authorized: true,
        mode: 'unrestricted',
        actorUserId: actor.userId ?? null,
        actorMembershipId: actor.membershipId ?? null,
        overrideByUserId: null,
        overrideReason: null,
      };
    }

    const actorUserId = actor.userId?.trim() || null;
    const actorMembershipId = actor.membershipId?.trim() || null;
    if (!actorUserId || !actorMembershipId) {
      throw new ForbiddenException(
        'Authenticated active sign-in is required to complete this dispatch job; unauthenticated completion nullified.',
      );
    }

    let actorRole: string;
    if (this.workerSessions) {
      const verified = await this.workerSessions.verifyActiveWorkerSession({
        businessId,
        userId: actorUserId,
        membershipId: actorMembershipId,
        deviceSessionId: actor.deviceSessionId,
      });
      actorRole = verified.role;
    } else {
      const membership = await this.prisma.client.membership.findFirst({
        where: { id: actorMembershipId, businessId, userId: actorUserId },
        select: { id: true, role: true },
      });
      if (!membership) {
        throw new ForbiddenException(
          'Worker membership is inactive or removed; job completion nullified.',
        );
      }
      actorRole = membership.role;
    }

    const assignedMembershipIds = new Set(
      job.crewAssignments
        .map((c) => c.staffMember?.membershipId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    );

    if (assignedMembershipIds.has(actorMembershipId)) {
      return {
        authorized: true,
        mode: 'assigned_worker',
        actorUserId,
        actorMembershipId,
        overrideByUserId: null,
        overrideReason: null,
      };
    }

    const overrideReason = actor.overrideReason?.trim() || '';
    if ((actorRole === 'OWNER' || actorRole === 'ADMIN') && overrideReason.length >= 5) {
      return {
        authorized: true,
        mode: 'admin_override',
        actorUserId,
        actorMembershipId,
        overrideByUserId: actorUserId,
        overrideReason,
      };
    }

    throw new ForbiddenException(
      'Only a signed-in assigned crew member (or an OWNER/ADMIN with an audited override reason of at least 5 characters) may complete this dispatch job.',
    );
  }

  /**
   * E3 §3.1 + D-414 Ruling #5: Atomically complete a DispatchJob and its parent Booking
   * inside one transaction ONLY after assertDispatchCompletionAuthorized succeeds.
   */
  async completeDispatchJob(
    businessId: string,
    dispatchJobId: string,
    actor: DispatchCompletionActor,
    input: { completionNotes?: string | null } = {},
  ) {
    const auth = await this.assertDispatchCompletionAuthorized(businessId, dispatchJobId, actor);
    const now = new Date();

    return this.prisma.client.$transaction(async (tx) => {
      const job = await tx.dispatchJob.findFirst({
        where: { id: dispatchJobId, businessId },
        select: { id: true, bookingId: true },
      });
      if (!job) {
        throw new NotFoundException('Dispatch job not found for this business.');
      }

      const updatedJob = await tx.dispatchJob.update({
        where: { id: job.id },
        data: {
          fieldState: 'DONE',
          completionNotes: input.completionNotes ?? undefined,
          completedByUserId: auth.actorUserId,
          completedByMembershipId: auth.actorMembershipId,
          completionOverrideByUserId: auth.overrideByUserId,
          completionOverrideReason: auth.overrideReason,
          completedAt: now,
        },
      });

      await tx.booking.update({
        where: { id: job.bookingId },
        data: { status: 'COMPLETED' },
      });

      return updatedJob;
    });
  }

  /**
   * E3 §3.8 + OQ-E3-03 (D-414 Ruling #6):
   * Dry-run-first, idempotent migration from Business.metaData.dispatchQrBoard into
   * normalized tables (OrgUnit[BRANCH] + LocationProfile, DispatchCampaign, Booking + DispatchJob,
   * CrewAssignment).
   *
   * Guarantees:
   *  - Dry-run (`dryRun: true`, default) writes NOTHING and reports every planned/skipped item.
   *  - Re-running with `dryRun: false` is strictly idempotent via `legacyId` unique keys.
   *  - Unmatched or ambiguous legacy crew names NEVER auto-create paid Membership seats
   *    (reported with 1-click link / non-seat contractor profile suggestions).
   *  - Jobs with missing/foreign contacts or taken slots are NOT copied and are listed in `jobs.skipped`.
   */
  async migrateLegacyDispatchQrBoard(
    businessId: string,
    options: { dryRun?: boolean; defaultServiceId?: string | null } = {},
  ): Promise<LegacyDispatchBoardMigrationReport> {
    const dryRun = options.dryRun !== false;
    const report: LegacyDispatchBoardMigrationReport = {
      businessId,
      dryRun,
      hasLegacyStore: false,
      locations: { matchedExistingBranch: [], createdBranch: [], alreadyMigrated: [] },
      crew: { matched: [], unmatched: [], ambiguous: [] },
      campaigns: { migrated: [], alreadyMigrated: [] },
      jobs: { migrated: [], alreadyMigrated: [], skipped: [] },
    };

    const business = await this.prisma.client.business.findFirst({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException('Business not found.');
    }

    const meta = business.metaData && typeof business.metaData === 'object' && !Array.isArray(business.metaData)
      ? (business.metaData as Record<string, unknown>)
      : {};
    const store = meta.dispatchQrBoard as
      | {
          locations?: LegacyDispatchLocationRecord[];
          crew?: LegacyDispatchCrewRecord[];
          campaigns?: LegacyDispatchCampaignRecord[];
          jobs?: LegacyDispatchJobRecord[];
        }
      | undefined;

    if (!store || typeof store !== 'object') {
      return report;
    }
    report.hasLegacyStore = true;

    const legacyLocations = Array.isArray(store.locations) ? store.locations : [];
    const legacyCrew = Array.isArray(store.crew) ? store.crew : [];
    const legacyCampaigns = Array.isArray(store.campaigns) ? store.campaigns : [];
    const legacyJobs = Array.isArray(store.jobs) ? store.jobs : [];

    // 1. Load existing tenant state for matching and idempotency checks.
    const [existingBranches, existingProfiles, existingStaff, existingCampaigns, existingJobs, existingServices] =
      await Promise.all([
        this.prisma.client.orgUnit.findMany({
          where: { businessId, type: 'BRANCH' },
          select: { id: true, name: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
        }),
        this.prisma.client.locationProfile.findMany({
          where: { businessId },
          select: { id: true, orgUnitId: true, legacyId: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
        }),
        this.prisma.client.staffMember.findMany({
          where: { businessId, deletedAt: null },
          select: { id: true, name: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
        }),
        this.prisma.client.dispatchCampaign.findMany({
          where: { businessId },
          select: { id: true, legacyId: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
        }),
        this.prisma.client.dispatchJob.findMany({
          where: { businessId },
          select: { id: true, legacyId: true, bookingId: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 1000,
        }),
        this.prisma.client.service.findMany({
          where: { businessId, deletedAt: null },
          select: { id: true, name: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 200,
        }),
      ]);

    const branchByLowerName = new Map<string, string>();
    for (const b of existingBranches) {
      const key = b.name.trim().toLowerCase();
      if (!branchByLowerName.has(key)) branchByLowerName.set(key, b.id);
    }

    const legacyLocationToOrgUnitId = new Map<string, string>();
    const existingProfileByLegacyId = new Map<string, string>();
    for (const lp of existingProfiles) {
      if (lp.legacyId) {
        existingProfileByLegacyId.set(lp.legacyId, lp.orgUnitId);
        legacyLocationToOrgUnitId.set(lp.legacyId, lp.orgUnitId);
      }
    }

    // 2. Locations -> BRANCH OrgUnit + 1:1 LocationProfile
    for (const loc of legacyLocations) {
      if (existingProfileByLegacyId.has(loc.id)) {
        report.locations.alreadyMigrated.push(loc.id);
        continue;
      }
      const lowerName = loc.name.trim().toLowerCase();
      const matchedBranchId = branchByLowerName.get(lowerName);
      if (matchedBranchId) {
        legacyLocationToOrgUnitId.set(loc.id, matchedBranchId);
        report.locations.matchedExistingBranch.push({
          legacyId: loc.id,
          orgUnitId: matchedBranchId,
          name: loc.name,
        });
        if (!dryRun) {
          await this.prisma.client.locationProfile.upsert({
            where: { orgUnitId: matchedBranchId },
            create: {
              businessId,
              orgUnitId: matchedBranchId,
              timezone: loc.timezone?.trim() || 'UTC',
              dailyJobCap: loc.dailyCapacityCap ?? 20,
              slotDurationMinutes: loc.slotDurationMinutes ?? 60,
              active: loc.active ?? true,
              legacyId: loc.id,
            },
            update: { legacyId: loc.id },
          });
        }
      } else {
        let createdOrgUnitId: string | null = null;
        if (!dryRun) {
          const created = await this.prisma.client.orgUnit.create({
            data: {
              businessId,
              name: loc.name.trim(),
              type: 'BRANCH',
              address: loc.address ?? null,
            },
          });
          createdOrgUnitId = created.id;
          branchByLowerName.set(lowerName, created.id);
          legacyLocationToOrgUnitId.set(loc.id, created.id);
          await this.prisma.client.locationProfile.create({
            data: {
              businessId,
              orgUnitId: created.id,
              timezone: loc.timezone?.trim() || 'UTC',
              dailyJobCap: loc.dailyCapacityCap ?? 20,
              slotDurationMinutes: loc.slotDurationMinutes ?? 60,
              active: loc.active ?? true,
              legacyId: loc.id,
            },
          });
        }
        report.locations.createdBranch.push({
          legacyId: loc.id,
          orgUnitId: createdOrgUnitId,
          name: loc.name,
        });
      }
    }

    // 3. Crew matching (OQ-E3-03: exact name match ONLY; NEVER auto-create paid seats; report unmatched & ambiguous!)
    const staffByLowerName = new Map<string, string[]>();
    for (const s of existingStaff) {
      const key = s.name.trim().toLowerCase();
      const list = staffByLowerName.get(key) ?? [];
      list.push(s.id);
      staffByLowerName.set(key, list);
    }

    const legacyCrewToStaffId = new Map<string, string>();
    const legacyCrewRoleById = new Map<string, string>();
    for (const c of legacyCrew) {
      const roleLabel = (c.role || 'worker').trim().toLowerCase();
      legacyCrewRoleById.set(c.id, roleLabel);
      const matches = staffByLowerName.get(c.name.trim().toLowerCase()) ?? [];
      if (matches.length === 1) {
        legacyCrewToStaffId.set(c.id, matches[0]);
        report.crew.matched.push({ legacyId: c.id, legacyName: c.name, staffMemberId: matches[0] });
      } else if (matches.length > 1) {
        report.crew.ambiguous.push({ legacyId: c.id, legacyName: c.name, candidateStaffIds: matches });
      } else {
        report.crew.unmatched.push({
          legacyId: c.id,
          legacyName: c.name,
          legacyRole: roleLabel,
          suggestedActions: {
            linkToExistingStaff: { legacyCrewId: c.id, targetStaffMemberId: null },
            createNonSeatContractor: { name: c.name.trim(), isContractor: true, consumesPaidSeat: false },
          },
        });
      }
    }

    // 4. Campaigns -> DispatchCampaign with fresh >=128-bit server-minted publicCode
    const legacyCampaignToId = new Map<string, string>();
    for (const c of existingCampaigns) {
      if (c.legacyId) legacyCampaignToId.set(c.legacyId, c.id);
    }

    const serviceByLowerName = new Map<string, string>();
    for (const svc of existingServices) {
      serviceByLowerName.set(svc.name.trim().toLowerCase(), svc.id);
    }
    const fallbackServiceId = options.defaultServiceId ?? existingServices[0]?.id ?? null;

    for (const camp of legacyCampaigns) {
      if (legacyCampaignToId.has(camp.id)) {
        report.campaigns.alreadyMigrated.push(camp.id);
        continue;
      }
      const orgUnitId = camp.locationId ? legacyLocationToOrgUnitId.get(camp.locationId) ?? null : null;
      const serviceId =
        (camp.serviceType ? serviceByLowerName.get(camp.serviceType.trim().toLowerCase()) : undefined) ??
        fallbackServiceId;
      const label = (camp.label || camp.code || 'Campaign').trim();
      let createdId: string | null = null;
      if (!dryRun) {
        const created = await this.prisma.client.dispatchCampaign.create({
          data: {
            businessId,
            orgUnitId,
            serviceId,
            label,
            publicCode: this.mintSecurePublicCode('cmp'),
            capOverride: camp.dailyCapOverride ?? null,
            sourceChannel: camp.crmAttribution?.sourceChannel ?? null,
            utmSource: camp.crmAttribution?.utmSource ?? null,
            utmCampaign: camp.crmAttribution?.utmCampaign ?? null,
            endsAt: camp.expiresAt ? new Date(camp.expiresAt) : null,
            active: camp.active ?? true,
            legacyId: camp.id,
          },
        });
        createdId = created.id;
        legacyCampaignToId.set(camp.id, created.id);
      }
      report.campaigns.migrated.push({ legacyId: camp.id, campaignId: createdId, label });
    }

    // 5. Jobs -> Booking + 1:1 DispatchJob (+ CrewAssignment), skipping invalid contacts & taken slots!
    const existingJobLegacyIds = new Set(
      existingJobs.map((j) => j.legacyId).filter((v): v is string => typeof v === 'string'),
    );

    // Pre-fetch valid contact IDs owned by this business.
    const candidateContactIds = [
      ...new Set(legacyJobs.map((j) => j.contactId).filter((id): id is string => typeof id === 'string' && id.trim() !== '')),
    ];
    const validContacts =
      candidateContactIds.length > 0
        ? await this.prisma.client.contact.findMany({
            where: { businessId, id: { in: candidateContactIds }, deletedAt: null },
            select: { id: true },
            orderBy: [{ id: 'asc' }],
            take: 1000,
          })
        : [];
    const validContactIds = new Set(validContacts.map((c) => c.id));

    for (const job of legacyJobs) {
      if (existingJobLegacyIds.has(job.id)) {
        report.jobs.alreadyMigrated.push(job.id);
        continue;
      }

      if (!job.contactId || !validContactIds.has(job.contactId)) {
        report.jobs.skipped.push({
          legacyId: job.id,
          jobNumber: job.jobNumber,
          reason: 'invalid_or_missing_contact',
          detail: 'Legacy job contactId is missing or does not belong to this business.',
        });
        continue;
      }

      const serviceId =
        (job.serviceType ? serviceByLowerName.get(job.serviceType.trim().toLowerCase()) : undefined) ??
        fallbackServiceId;
      if (!serviceId) {
        report.jobs.skipped.push({
          legacyId: job.id,
          jobNumber: job.jobNumber,
          reason: 'missing_service',
          detail: 'No matching or default service exists in this business.',
        });
        continue;
      }

      const startTime = new Date(`${job.serviceDate}T${job.slotStart}:00.000Z`);
      const endTime = new Date(`${job.serviceDate}T${job.slotEnd}:00.000Z`);
      if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime()) || endTime <= startTime) {
        report.jobs.skipped.push({
          legacyId: job.id,
          jobNumber: job.jobNumber,
          reason: 'invalid_slot',
          detail: `Invalid serviceDate/slot range: ${job.serviceDate} ${job.slotStart}-${job.slotEnd}.`,
        });
        continue;
      }

      const matchedStaffId = job.crewMemberId ? legacyCrewToStaffId.get(job.crewMemberId) ?? null : null;

      // Slot conflict check: refuse copying a job whose slot overlaps an active Booking for the same staff (or service if unassigned).
      const overlapping = await this.prisma.client.booking.findFirst({
        where: {
          businessId,
          deletedAt: null,
          status: { notIn: ['CANCELLED', 'NO_SHOW'] },
          ...(matchedStaffId ? { staffId: matchedStaffId } : { serviceId }),
          startTime: { lt: endTime },
          endTime: { gt: startTime },
        },
        select: { id: true },
      });
      if (overlapping) {
        report.jobs.skipped.push({
          legacyId: job.id,
          jobNumber: job.jobNumber,
          reason: 'slot_taken',
          detail: `Slot ${job.serviceDate} ${job.slotStart}-${job.slotEnd} overlaps existing booking ${overlapping.id}.`,
        });
        continue;
      }

      const orgUnitId = job.locationId ? legacyLocationToOrgUnitId.get(job.locationId) ?? null : null;
      const campaignId = job.qrCampaignId ? legacyCampaignToId.get(job.qrCampaignId) ?? null : null;
      const bookingStatus =
        job.status === 'COMPLETED' ? 'COMPLETED' : job.status === 'CANCELLED' ? 'CANCELLED' : 'CONFIRMED';
      const fieldState: DispatchFieldState =
        job.status === 'COMPLETED'
          ? 'DONE'
          : job.status === 'INCOMPLETE_NEEDS_RESCHEDULE'
            ? 'COULD_NOT_COMPLETE'
            : job.status === 'IN_PROGRESS'
              ? 'ON_SITE'
              : 'ASSIGNED';

      if (dryRun) {
        report.jobs.migrated.push({
          legacyId: job.id,
          dispatchJobId: null,
          bookingId: null,
          jobNumber: job.jobNumber,
        });
        continue;
      }

      const created = await this.prisma.client.$transaction(async (tx) => {
        const booking = await tx.booking.create({
          data: {
            businessId,
            contactId: job.contactId!,
            serviceId,
            staffId: matchedStaffId,
            orgUnitId,
            startTime,
            endTime,
            status: bookingStatus,
            notes: job.completionNotes ?? null,
          },
        });

        const dispatchJob = await tx.dispatchJob.create({
          data: {
            businessId,
            bookingId: booking.id,
            orgUnitId,
            campaignId,
            jobNumber: job.jobNumber,
            fieldState,
            requiresAuthenticatedCompletion: true,
            completionNotes: job.completionNotes ?? null,
            incompleteReason: job.incompleteReason ?? null,
            rescheduleCount: job.rescheduleCount ?? 0,
            completedAt: job.completedAt ? new Date(job.completedAt) : null,
            legacyId: job.id,
          },
        });

        if (matchedStaffId) {
          await tx.crewAssignment.create({
            data: {
              businessId,
              dispatchJobId: dispatchJob.id,
              staffMemberId: matchedStaffId,
              role: (job.crewMemberId && legacyCrewRoleById.get(job.crewMemberId)) || 'worker',
              isLead: true,
            },
          });
        }

        return { bookingId: booking.id, dispatchJobId: dispatchJob.id };
      });

      existingJobLegacyIds.add(job.id);
      report.jobs.migrated.push({
        legacyId: job.id,
        dispatchJobId: created.dispatchJobId,
        bookingId: created.bookingId,
        jobNumber: job.jobNumber,
      });
    }

    return report;
  }
}
