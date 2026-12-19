import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import type { CompleteDispatchJobInput, CreateDispatchJobInput, CreateQrCampaignInput, DispatchBoardSummary, DispatchCrewMember, DispatchJob, DispatchLocation, DispatchQrStore, MarkIncompleteAndRescheduleInput, ProofPhotoInput, QrBookingCampaign, QrSourceChannel, SubmitQrBookingInput, UpsertCrewMemberInput, UpsertLocationInput } from './dispatch-qr.types';
import { MAX_LOCATIONS, MAX_CREW, MAX_CAMPAIGNS, MAX_JOBS, MAX_PROOF_PHOTOS_PER_JOB, MAX_RESCHEDULE_ATTEMPTS, ALLOWED_CREW_ROLES, ACTIVE_CAPACITY_STATUSES, COMPLETABLE_STATUSES, RESCHEDULABLE_STATUSES, hasForbiddenKeysDeep, isPlainRecord, sanitizeRequiredText, sanitizeOptionalText, sanitizeToken, parseStrictBoolean, parseIntRange, validateIanaTimezone, validateServiceDate, validateSlotWindow, slotsOverlap, validateIsoTimestamp, validateProofPhotoUrl, validateSha256Hex, validateCrmAttribution, makeId, parseStore } from './dispatch-qr.helpers';

@Injectable()
export class DispatchQrService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async mutateStore<T>(
    businessId: string,
    mutator: (store: DispatchQrStore, nowDate: Date, nowIso: string) => T,
  ): Promise<T> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, cleanBusinessId);
      if (!business) {
        throw new NotFoundException(`Business ${cleanBusinessId} not found`);
      }
      const store = parseStore(business.metaData, cleanBusinessId);
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};
      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const result = mutator(store, nowDate, nowIso);
      await tx.business.update({
        where: { id: cleanBusinessId },
        data: {
          metaData: {
            ...existingMeta,
            dispatchQrBoard: store as unknown as Prisma.InputJsonValue,
          } as Prisma.InputJsonValue,
        },
      });
      return result;
    });
  }

  private async readStore(businessId: string): Promise<DispatchQrStore> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const business = await this.prisma.client.business.findUnique({
      where: { id: cleanBusinessId },
      select: { metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business ${cleanBusinessId} not found`);
    }
    return parseStore(business.metaData, cleanBusinessId);
  }

  private assertLocationCapacityAvailable(
    store: DispatchQrStore,
    params: {
      location: DispatchLocation;
      serviceDate: string;
      excludeJobId?: string;
    },
  ): void {
    const activeLocationJobs = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.locationId === params.location.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    );
    if (activeLocationJobs.length >= params.location.dailyCapacityCap) {
      throw new ConflictException(
        `Location "${params.location.name}" has reached its daily capacity cap (${params.location.dailyCapacityCap}) for ${params.serviceDate}`,
      );
    }
  }

  private assertCrewAvailable(
    store: DispatchQrStore,
    params: {
      location: DispatchLocation;
      serviceDate: string;
      slotStart: string;
      slotEnd: string;
      crewMemberId: string | null;
      excludeJobId?: string;
    },
  ): void {
    if (params.crewMemberId === null) return;
    const crewMember = store.crew.find((c) => c.id === params.crewMemberId);
    if (!crewMember) {
      throw new NotFoundException(`Crew member ${params.crewMemberId} not found`);
    }
    if (!crewMember.active) {
      throw new BadRequestException(`Crew member "${crewMember.name}" is inactive`);
    }
    if (!crewMember.locationIds.includes(params.location.id)) {
      throw new BadRequestException(
        `Crew member "${crewMember.name}" is not eligible for location "${params.location.name}"`,
      );
    }

    const crewDayJobs = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.crewMemberId === crewMember.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    );
    if (crewDayJobs.length >= crewMember.maxJobsPerDay) {
      throw new ConflictException(
        `Crew member "${crewMember.name}" has reached maxJobsPerDay (${crewMember.maxJobsPerDay}) on ${params.serviceDate}`,
      );
    }
    for (const existing of crewDayJobs) {
      if (slotsOverlap(params.slotStart, params.slotEnd, existing.slotStart, existing.slotEnd)) {
        throw new ConflictException(
          `Crew member "${crewMember.name}" already has an overlapping job (${existing.jobNumber}: ${existing.slotStart}-${existing.slotEnd}) on ${params.serviceDate}`,
        );
      }
    }
  }

  private assertCampaignDailyCapAvailable(
    store: DispatchQrStore,
    params: {
      campaign: QrBookingCampaign;
      location: DispatchLocation;
      serviceDate: string;
      excludeJobId?: string;
    },
  ): void {
    const effectiveCampaignCap =
      params.campaign.dailyCapOverride !== null
        ? Math.min(params.campaign.dailyCapOverride, params.location.dailyCapacityCap)
        : params.location.dailyCapacityCap;
    const campaignDayCount = store.jobs.filter(
      (j) =>
        j.id !== params.excludeJobId &&
        j.qrCampaignId === params.campaign.id &&
        j.serviceDate === params.serviceDate &&
        ACTIVE_CAPACITY_STATUSES.has(j.status),
    ).length;
    if (campaignDayCount >= effectiveCampaignCap) {
      throw new ConflictException(
        `QR campaign "${params.campaign.code}" has reached its daily booking cap (${effectiveCampaignCap}) for ${params.serviceDate}`,
      );
    }
  }

  private allocateJobNumber(store: DispatchQrStore, serviceDate: string): string {
    const year = serviceDate.slice(0, 4);
    const seq = store.nextJobSequence;
    store.nextJobSequence += 1;
    return `DSP-${year}-${String(seq).padStart(6, '0')}`;
  }

  async upsertLocation(
    businessId: string,
    input: UpsertLocationInput,
  ): Promise<DispatchLocation> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('location payload must be a plain JSON object');
    }
    const existingId =
      input.id === undefined || input.id === null
        ? null
        : sanitizeRequiredText(input.id, 'id', 64, false);
    const name = sanitizeRequiredText(input.name, 'name', 120);
    const address = sanitizeRequiredText(input.address, 'address', 240);
    const timezone = validateIanaTimezone(input.timezone);
    const dailyCapacityCap = parseIntRange(input.dailyCapacityCap, 'dailyCapacityCap', 1, 500);
    const slotDurationMinutes = parseIntRange(
      input.slotDurationMinutes,
      'slotDurationMinutes',
      15,
      480,
    );
    const active = parseStrictBoolean(input.active, 'active', true);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      if (existingId !== null) {
        const existing = store.locations.find((l) => l.id === existingId);
        if (!existing) {
          throw new NotFoundException(`Dispatch location ${existingId} not found`);
        }
        existing.name = name;
        existing.address = address;
        existing.timezone = timezone;
        existing.dailyCapacityCap = dailyCapacityCap;
        existing.slotDurationMinutes = slotDurationMinutes;
        existing.active = active;
        existing.updatedAt = now;
        // Clamp any campaigns at this location whose override exceeds the new cap
        for (const camp of store.campaigns) {
          if (
            camp.locationId === existing.id &&
            camp.dailyCapOverride !== null &&
            camp.dailyCapOverride > dailyCapacityCap
          ) {
            camp.dailyCapOverride = dailyCapacityCap;
            camp.updatedAt = now;
          }
        }
        return { ...existing };
      }
      if (store.locations.length >= MAX_LOCATIONS) {
        throw new BadRequestException(`Maximum of ${MAX_LOCATIONS} dispatch locations reached`);
      }
      const created: DispatchLocation = {
        id: makeId('loc'),
        name,
        address,
        timezone,
        dailyCapacityCap,
        slotDurationMinutes,
        active,
        createdAt: now,
        updatedAt: now,
      };
      store.locations.push(created);
      return { ...created };
    });
  }

  async upsertCrewMember(
    businessId: string,
    input: UpsertCrewMemberInput,
  ): Promise<DispatchCrewMember> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('crewMember payload must be a plain JSON object');
    }
    const existingId =
      input.id === undefined || input.id === null
        ? null
        : sanitizeRequiredText(input.id, 'id', 64, false);
    const name = sanitizeRequiredText(input.name, 'name', 120);
    if (!ALLOWED_CREW_ROLES.has(input.role)) {
      throw new BadRequestException('Invalid crew role');
    }
    if (!Array.isArray(input.locationIds) || input.locationIds.length === 0) {
      throw new BadRequestException('locationIds must contain at least one location ID');
    }
    if (input.locationIds.length > MAX_LOCATIONS) {
      throw new BadRequestException(`locationIds cannot exceed ${MAX_LOCATIONS} entries`);
    }
    const dedupedLocationIds = Array.from(
      new Set(input.locationIds.map((id) => sanitizeRequiredText(id, 'locationId', 64, false))),
    );
    const maxJobsPerDay = parseIntRange(input.maxJobsPerDay, 'maxJobsPerDay', 1, 50);
    const active = parseStrictBoolean(input.active, 'active', true);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const validIds = new Set(store.locations.map((l) => l.id));
      for (const lid of dedupedLocationIds) {
        if (!validIds.has(lid)) {
          throw new BadRequestException(`Unknown dispatch location ${lid}`);
        }
      }
      if (existingId !== null) {
        const existing = store.crew.find((c) => c.id === existingId);
        if (!existing) {
          throw new NotFoundException(`Crew member ${existingId} not found`);
        }
        existing.name = name;
        existing.role = input.role;
        existing.locationIds = dedupedLocationIds;
        existing.maxJobsPerDay = maxJobsPerDay;
        existing.active = active;
        existing.updatedAt = now;
        return { ...existing, locationIds: [...existing.locationIds] };
      }
      if (store.crew.length >= MAX_CREW) {
        throw new BadRequestException(`Maximum of ${MAX_CREW} crew members reached`);
      }
      const created: DispatchCrewMember = {
        id: makeId('crew'),
        name,
        role: input.role,
        locationIds: dedupedLocationIds,
        maxJobsPerDay,
        active,
        createdAt: now,
        updatedAt: now,
      };
      store.crew.push(created);
      return { ...created, locationIds: [...created.locationIds] };
    });
  }

  async createQrCampaign(
    businessId: string,
    input: CreateQrCampaignInput,
  ): Promise<QrBookingCampaign> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('qrCampaign payload must be a plain JSON object');
    }
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64, false);
    const code = sanitizeToken(input.code, 'code', 64);
    const label = sanitizeRequiredText(input.label, 'label', 140);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);
    const crmAttribution = validateCrmAttribution(input.crmAttribution);
    const active = parseStrictBoolean(input.active, 'active', true);
    const expiresAt =
      input.expiresAt === undefined || input.expiresAt === null || input.expiresAt === ''
        ? null
        : validateIsoTimestamp(input.expiresAt, 'expiresAt');
    const dailyCapOverride =
      input.dailyCapOverride === undefined || input.dailyCapOverride === null
        ? null
        : parseIntRange(input.dailyCapOverride, 'dailyCapOverride', 1, 500);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      if (store.campaigns.length >= MAX_CAMPAIGNS) {
        throw new BadRequestException(`Maximum of ${MAX_CAMPAIGNS} QR campaigns reached`);
      }
      const location = store.locations.find((l) => l.id === locationId);
      if (!location || !location.active) {
        throw new BadRequestException(`Active location ${locationId} not found`);
      }
      if (dailyCapOverride !== null && dailyCapOverride > location.dailyCapacityCap) {
        throw new BadRequestException(
          `dailyCapOverride (${dailyCapOverride}) cannot exceed location dailyCapacityCap (${location.dailyCapacityCap})`,
        );
      }
      if (store.campaigns.some((c) => c.code === code)) {
        throw new ConflictException(`QR campaign code "${code}" already exists`);
      }
      const campaign: QrBookingCampaign = {
        id: makeId('qrc'),
        locationId: location.id,
        code,
        label,
        serviceType,
        dailyCapOverride,
        crmAttribution,
        active,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      };
      store.campaigns.push(campaign);
      return structuredClone(campaign);
    });
  }

  async createDispatchJob(
    businessId: string,
    input: CreateDispatchJobInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('dispatchJob payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const locationId = sanitizeRequiredText(input.locationId, 'locationId', 64, false);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64, false);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64, false);
    const serviceType = sanitizeRequiredText(input.serviceType, 'serviceType', 80);

    return this.mutateStore(cleanBusinessId, (store, _nowDate, now) => {
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }
      const location = store.locations.find((l) => l.id === locationId);
      if (!location || !location.active) {
        throw new NotFoundException(`Active dispatch location ${locationId} not found`);
      }
      this.assertLocationCapacityAvailable(store, { location, serviceDate });
      this.assertCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId: cleanBusinessId,
        locationId: location.id,
        crewMemberId,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        customerName,
        contactId,
        serviceType,
        source: 'INTERNAL',
        qrCampaignId: null,
        crmAttribution: null,
        status: crewMemberId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: null,
        rescheduleCount: 0,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      store.jobs.push(job);
      return structuredClone(job);
    });
  }

  async submitQrBooking(
    businessId: string,
    input: SubmitQrBookingInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('qrBooking payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const campaignCode = sanitizeToken(input.campaignCode, 'campaignCode', 64);
    const serviceDate = validateServiceDate(input.serviceDate);
    const window = validateSlotWindow(input.slotStart, input.slotEnd);
    const customerName = sanitizeRequiredText(input.customerName, 'customerName', 160);
    const contactId = sanitizeOptionalText(input.contactId, 'contactId', 64, false);
    const crewMemberId = sanitizeOptionalText(input.crewMemberId, 'crewMemberId', 64, false);

    return this.mutateStore(cleanBusinessId, (store, nowDate, nowIso) => {
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }
      const campaign = store.campaigns.find((c) => c.code === campaignCode);
      if (!campaign) {
        throw new NotFoundException(`QR booking campaign "${campaignCode}" not found`);
      }
      if (!campaign.active) {
        throw new ForbiddenException(`QR booking campaign "${campaignCode}" is inactive`);
      }
      if (campaign.expiresAt !== null) {
        const expMs = Date.parse(campaign.expiresAt);
        if (!Number.isFinite(expMs) || expMs <= nowDate.getTime()) {
          throw new ForbiddenException(`QR booking campaign "${campaignCode}" has expired`);
        }
      }
      const location = store.locations.find((l) => l.id === campaign.locationId);
      if (!location || !location.active) {
        throw new ForbiddenException('Campaign location is inactive or unavailable');
      }

      this.assertCampaignDailyCapAvailable(store, {
        campaign,
        location,
        serviceDate,
      });
      this.assertLocationCapacityAvailable(store, { location, serviceDate });
      this.assertCrewAvailable(store, {
        location,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        crewMemberId,
      });

      const job: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, serviceDate),
        businessId: cleanBusinessId,
        locationId: location.id,
        crewMemberId,
        serviceDate,
        slotStart: window.slotStart,
        slotEnd: window.slotEnd,
        customerName,
        contactId,
        serviceType: campaign.serviceType,
        source: 'QR_BOOKING',
        qrCampaignId: campaign.id,
        crmAttribution: structuredClone(campaign.crmAttribution),
        status: crewMemberId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: null,
        rescheduleCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      };
      store.jobs.push(job);
      return structuredClone(job);
    });
  }

  async assignCrew(
    businessId: string,
    jobId: string,
    crewMemberId: string,
  ): Promise<DispatchJob> {
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const cleanCrewId = sanitizeRequiredText(crewMemberId, 'crewMemberId', 64, false);

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (job.status !== 'SCHEDULED' && job.status !== 'DISPATCHED') {
        throw new ConflictException(`Cannot assign crew to job in status ${job.status}`);
      }
      const location = store.locations.find((l) => l.id === job.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('Job location is inactive');
      }
      // Existing job is already booked at this location; only check crew eligibility, maxJobsPerDay & overlaps
      this.assertCrewAvailable(store, {
        location,
        serviceDate: job.serviceDate,
        slotStart: job.slotStart,
        slotEnd: job.slotEnd,
        crewMemberId: cleanCrewId,
        excludeJobId: job.id,
      });
      job.crewMemberId = cleanCrewId;
      job.status = 'DISPATCHED';
      job.updatedAt = now;
      return structuredClone(job);
    });
  }

  async recordProofAndComplete(
    businessId: string,
    jobId: string,
    actorUserId: string,
    input: CompleteDispatchJobInput,
  ): Promise<DispatchJob> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('completeJob payload must be a plain JSON object');
    }
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const cleanActorId = sanitizeRequiredText(actorUserId, 'actorUserId', 128, false);
    const completionNotes = sanitizeRequiredText(
      input.completionNotes,
      'completionNotes',
      2000,
      true,
    );

    if (!Array.isArray(input.proofPhotos) || input.proofPhotos.length === 0) {
      throw new BadRequestException('At least one proof-of-completion photo is required');
    }
    if (input.proofPhotos.length > MAX_PROOF_PHOTOS_PER_JOB) {
      throw new BadRequestException(
        `A maximum of ${MAX_PROOF_PHOTOS_PER_JOB} proof photos is allowed per job`,
      );
    }

    const parsedPhotos = input.proofPhotos.map((p: ProofPhotoInput) => {
      if (!isPlainRecord(p)) {
        throw new BadRequestException('Each proofPhoto entry must be an object');
      }
      return {
        url: validateProofPhotoUrl(p.url),
        caption: sanitizeRequiredText(p.caption, 'proofPhoto.caption', 240),
        sha256Hex: validateSha256Hex(p.sha256Hex),
      };
    });

    return this.mutateStore(businessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (!COMPLETABLE_STATUSES.has(job.status)) {
        throw new ConflictException(`Cannot complete dispatch job from status ${job.status}`);
      }
      if (!job.crewMemberId) {
        throw new BadRequestException('A crew member must be assigned before completing a job');
      }
      job.proofPhotos = parsedPhotos.map((p) => ({
        id: makeId('prf'),
        url: p.url,
        caption: p.caption,
        sha256Hex: p.sha256Hex,
        capturedAt: now,
        capturedByUserId: cleanActorId,
      }));
      job.completionNotes = completionNotes;
      job.status = 'COMPLETED';
      job.completedAt = now;
      job.updatedAt = now;
      return structuredClone(job);
    });
  }

  async markIncompleteAndReschedule(
    businessId: string,
    jobId: string,
    input: MarkIncompleteAndRescheduleInput,
  ): Promise<{ originalJob: DispatchJob; rescheduledJob: DispatchJob | null }> {
    if (!isPlainRecord(input) || hasForbiddenKeysDeep(input)) {
      throw new BadRequestException('incompleteReschedule payload must be a plain JSON object');
    }
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const cleanJobId = sanitizeRequiredText(jobId, 'jobId', 64, false);
    const incompleteReason = sanitizeRequiredText(
      input.incompleteReason,
      'incompleteReason',
      1000,
      true,
    );

    let rescheduleSpec: {
      newServiceDate: string;
      window: { slotStart: string; slotEnd: string };
      crewChange: 'INHERIT' | 'UNASSIGN' | 'ASSIGN';
      newCrewMemberId: string | null;
    } | null = null;

    if (input.rescheduleSlot !== undefined && input.rescheduleSlot !== null) {
      if (!isPlainRecord(input.rescheduleSlot)) {
        throw new BadRequestException('rescheduleSlot must be a JSON object');
      }
      const rawCrew = input.rescheduleSlot.newCrewMemberId;
      let crewChange: 'INHERIT' | 'UNASSIGN' | 'ASSIGN' = 'INHERIT';
      let newCrewMemberId: string | null = null;
      if (rawCrew === null) {
        crewChange = 'UNASSIGN';
        newCrewMemberId = null;
      } else if (rawCrew !== undefined) {
        crewChange = 'ASSIGN';
        newCrewMemberId = sanitizeRequiredText(rawCrew, 'newCrewMemberId', 64, false);
      }
      rescheduleSpec = {
        newServiceDate: validateServiceDate(input.rescheduleSlot.newServiceDate, 'newServiceDate'),
        window: validateSlotWindow(
          input.rescheduleSlot.newSlotStart,
          input.rescheduleSlot.newSlotEnd,
        ),
        crewChange,
        newCrewMemberId,
      };
    }

    return this.mutateStore(cleanBusinessId, (store, _nowDate, now) => {
      const job = store.jobs.find((j) => j.id === cleanJobId);
      if (!job) {
        throw new NotFoundException(`Dispatch job ${cleanJobId} not found`);
      }
      if (!RESCHEDULABLE_STATUSES.has(job.status)) {
        throw new ConflictException(
          `Cannot mark job incomplete/reschedule from status ${job.status}`,
        );
      }

      if (!rescheduleSpec) {
        job.status = 'INCOMPLETE_NEEDS_RESCHEDULE';
        job.incompleteReason = incompleteReason;
        job.updatedAt = now;
        return { originalJob: structuredClone(job), rescheduledJob: null };
      }

      if (job.rescheduleCount >= MAX_RESCHEDULE_ATTEMPTS) {
        throw new BadRequestException(
          `Job ${job.jobNumber} has reached the maximum reschedule depth (${MAX_RESCHEDULE_ATTEMPTS}) — escalate to supervisor`,
        );
      }
      if (store.jobs.length >= MAX_JOBS) {
        throw new BadRequestException(`Maximum of ${MAX_JOBS} dispatch jobs reached`);
      }

      const location = store.locations.find((l) => l.id === job.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('Job location is inactive');
      }

      const targetCrewId =
        rescheduleSpec.crewChange === 'INHERIT'
          ? job.crewMemberId
          : rescheduleSpec.crewChange === 'UNASSIGN'
            ? null
            : rescheduleSpec.newCrewMemberId;

      if (
        rescheduleSpec.newServiceDate === job.serviceDate &&
        rescheduleSpec.window.slotStart === job.slotStart &&
        rescheduleSpec.window.slotEnd === job.slotEnd &&
        targetCrewId === job.crewMemberId
      ) {
        throw new BadRequestException(
          'Reschedule target must change date, time window, or assigned crew',
        );
      }

      if (job.qrCampaignId !== null) {
        const campaign = store.campaigns.find((c) => c.id === job.qrCampaignId);
        if (campaign) {
          this.assertCampaignDailyCapAvailable(store, {
            campaign,
            location,
            serviceDate: rescheduleSpec.newServiceDate,
            excludeJobId: job.id,
          });
        }
      }

      this.assertLocationCapacityAvailable(store, {
        location,
        serviceDate: rescheduleSpec.newServiceDate,
        excludeJobId: job.id,
      });
      this.assertCrewAvailable(store, {
        location,
        serviceDate: rescheduleSpec.newServiceDate,
        slotStart: rescheduleSpec.window.slotStart,
        slotEnd: rescheduleSpec.window.slotEnd,
        crewMemberId: targetCrewId,
        excludeJobId: job.id,
      });

      const successor: DispatchJob = {
        id: makeId('job'),
        jobNumber: this.allocateJobNumber(store, rescheduleSpec.newServiceDate),
        businessId: cleanBusinessId,
        locationId: job.locationId,
        crewMemberId: targetCrewId,
        serviceDate: rescheduleSpec.newServiceDate,
        slotStart: rescheduleSpec.window.slotStart,
        slotEnd: rescheduleSpec.window.slotEnd,
        customerName: job.customerName,
        contactId: job.contactId,
        serviceType: job.serviceType,
        source: job.source,
        qrCampaignId: job.qrCampaignId,
        crmAttribution: job.crmAttribution ? structuredClone(job.crmAttribution) : null,
        status: targetCrewId ? 'DISPATCHED' : 'SCHEDULED',
        proofPhotos: [],
        completionNotes: null,
        incompleteReason: null,
        rescheduledToJobId: null,
        rescheduledFromJobId: job.id,
        rescheduleCount: job.rescheduleCount + 1,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };

      job.status = 'RESCHEDULED';
      job.incompleteReason = incompleteReason;
      job.rescheduledToJobId = successor.id;
      job.updatedAt = now;

      store.jobs.push(successor);
      return {
        originalJob: structuredClone(job),
        rescheduledJob: structuredClone(successor),
      };
    });
  }

  async getDispatchBoard(
    businessId: string,
    serviceDate: string,
    locationId?: string | null,
  ): Promise<DispatchBoardSummary> {
    const cleanBusinessId = sanitizeRequiredText(businessId, 'businessId', 120, false);
    const cleanDate = validateServiceDate(serviceDate);
    const cleanLocId = sanitizeOptionalText(locationId, 'locationId', 64, false);
    const store = await this.readStore(cleanBusinessId);

    const allDayJobs = store.jobs.filter((j) => j.serviceDate === cleanDate);
    const dayJobs = allDayJobs
      .filter((j) => cleanLocId === null || j.locationId === cleanLocId)
      .sort((a, b) => a.slotStart.localeCompare(b.slotStart) || a.id.localeCompare(b.id));

    const filteredLocations = (
      cleanLocId ? store.locations.filter((l) => l.id === cleanLocId) : store.locations
    ).filter(
      (loc) => loc.active || dayJobs.some((j) => j.locationId === loc.id),
    );

    const locations = filteredLocations.map((loc) => {
      const bookedCount = dayJobs.filter(
        (j) => j.locationId === loc.id && ACTIVE_CAPACITY_STATUSES.has(j.status),
      ).length;
      const remainingCapacity = Math.max(0, loc.dailyCapacityCap - bookedCount);
      const utilizationPct = Math.round((bookedCount / loc.dailyCapacityCap) * 100);
      return {
        locationId: loc.id,
        locationName: loc.name,
        dailyCapacityCap: loc.dailyCapacityCap,
        bookedCount,
        remainingCapacity,
        utilizationPct,
      };
    });

    // Crew daily workload is global across ALL locations on cleanDate (matching maxJobsPerDay enforcement)
    const crewWorkload = store.crew
      .filter(
        (c) =>
          (cleanLocId === null || c.locationIds.includes(cleanLocId)) &&
          (c.active || allDayJobs.some((j) => j.crewMemberId === c.id)),
      )
      .map((c) => {
        const assignedCount = allDayJobs.filter(
          (j) => j.crewMemberId === c.id && ACTIVE_CAPACITY_STATUSES.has(j.status),
        ).length;
        return {
          crewMemberId: c.id,
          name: c.name,
          role: c.role,
          assignedCount,
          maxJobsPerDay: c.maxJobsPerDay,
          atCapacity: assignedCount >= c.maxJobsPerDay,
        };
      });

    const incompleteQueue = store.jobs
      .filter(
        (j) =>
          j.status === 'INCOMPLETE_NEEDS_RESCHEDULE' &&
          (cleanLocId === null || j.locationId === cleanLocId),
      )
      .sort(
        (a, b) =>
          a.serviceDate.localeCompare(b.serviceDate) ||
          a.slotStart.localeCompare(b.slotStart),
      );

    const bySourceChannel: Record<QrSourceChannel, number> = {
      QR_POSTER: 0,
      QR_BROCHURE: 0,
      QR_VEHICLE: 0,
      QR_CLINIC_DESK: 0,
      QR_EVENT: 0,
    };
    const byCampaignCodeMap = Object.create(null) as Record<string, number>;
    const campaignById = new Map(store.campaigns.map((c) => [c.id, c]));
    let totalQrBookings = 0;

    for (const job of dayJobs) {
      if (job.source === 'QR_BOOKING' && ACTIVE_CAPACITY_STATUSES.has(job.status)) {
        totalQrBookings += 1;
        if (job.crmAttribution) {
          bySourceChannel[job.crmAttribution.sourceChannel] += 1;
        }
        if (job.qrCampaignId) {
          const camp = campaignById.get(job.qrCampaignId);
          if (camp) {
            const prev = Object.hasOwn(byCampaignCodeMap, camp.code)
              ? byCampaignCodeMap[camp.code]
              : 0;
            byCampaignCodeMap[camp.code] = prev + 1;
          }
        }
      }
    }

    const byCampaignCode: Record<string, number> = {};
    for (const key of Object.keys(byCampaignCodeMap)) {
      byCampaignCode[key] = byCampaignCodeMap[key];
    }

    return {
      businessId: cleanBusinessId,
      serviceDate: cleanDate,
      locations,
      crewWorkload,
      jobs: structuredClone(dayJobs),
      incompleteQueue: structuredClone(incompleteQueue),
      qrAttributionSummary: {
        totalQrBookings,
        bySourceChannel,
        byCampaignCode,
      },
    };
  }
}
