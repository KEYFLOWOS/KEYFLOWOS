import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import {
  adjustmentsKeptOnActivation,
  applyAdjustmentToProfile,
  capabilityAdjustmentProblems,
  diffProfiles,
  getIndustryArchetypePack,
  getProfileCapabilityOptions,
  isCapabilityOn,
  isReusableCapabilityId,
  readStoredAdjustments,
  readStoredCapabilityProfile,
  resolveCapabilityProfile,
  snapshotOfProfile,
  type CapabilityAdjustment,
  type CapabilityOptionValue,
  type CapabilityProfile,
  type CapabilityProfileDiff,
  type ReusableCapabilityId,
} from '@keyflow/shared';
import { isBusinessOwnerMember, type OwnerActor } from '../../core/auth/business-owner';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { asComplianceBag, lockBusinessComplianceData } from '../../core/prisma/compliance-data';

/** The event every engine subscribes to for its own seeding (E2 seedFromPack, E3 checklist, E4 seeds). */
export const CAPABILITY_PROFILE_CHANGED_EVENT = 'capability.profile.changed';
/** BusinessEvent types of the pack history (GET capability-profile/history). */
export const CAPABILITY_PACK_ACTIVATED = 'capability.pack.activated';
export const CAPABILITY_ADJUSTED = 'capability.adjusted';
export const CAPABILITY_HISTORY_EVENT_TYPES = [CAPABILITY_PACK_ACTIVATED, CAPABILITY_ADJUSTED] as const;
export const CAPABILITY_HISTORY_PAGE_SIZE = 50;

/** Refusal codes shared by every engine (packet spec.server.guard). */
export const CAPABILITY_NOT_ENABLED = 'CAPABILITY_NOT_ENABLED';
export const CAPABILITY_OFF = 'CAPABILITY_OFF';
export const PACK_VERSION_CHANGED = 'PACK_VERSION_CHANGED';
export const MODE_CHANGE_CONFIRMATION_REQUIRED = 'MODE_CHANGE_CONFIRMATION_REQUIRED';

/** Counts a business's existing rows for an engine (or one of its parts); registered by each engine. */
export type CapabilityHasRowsProbe = (businessId: string, part?: string) => Promise<number>;

/** The payload of 'capability.profile.changed': ids, flags and versions only, never engine data or free text. */
export interface CapabilityProfileChangedEvent {
  businessId: string;
  eventId: string;
  fromPackId: string | null;
  toPackId: string | null;
  packVersion: number | null;
  turnedOn: ReusableCapabilityId[];
  turnedOff: ReusableCapabilityId[];
  partsChanged: CapabilityProfileDiff['partsChanged'];
  modeFrom: CapabilityProfile['complianceMode'];
  modeTo: CapabilityProfile['complianceMode'];
  byUserId: string;
  via: 'pack' | 'adjustment';
}

/** The profile as GET capability-profile answers it: no adjustments, no user ids, no engine data. */
export interface PublicCapabilityProfile {
  packId: string | null;
  packLabel: string | null;
  packVersion: number | null;
  /** The pack's version in code; above packVersion means 'pack updated' (OQ7=A). */
  codePackVersion: number | null;
  complianceMode: CapabilityProfile['complianceMode'];
  enabled: CapabilityProfile['enabled'];
  terminology: CapabilityProfile['terminology'];
  needs: CapabilityProfile['needs'];
}

/** The capabilityState arrays that hold each engine's rows today (WorkspaceCapabilityStoreService). */
const CAPABILITY_STATE_ROWS: Readonly<Record<ReusableCapabilityId, Readonly<Record<string, readonly string[]>>>> = {
  'CAP-NON-PHI-GUARD': {},
  'CAP-RECALL-AND-MAINTENANCE-CADENCE': { '*': ['cadenceRecords', 'siteAssets'] },
  'CAP-CREDENTIALS-RESOURCES-COMMISSIONS': { '*': ['staffCredentials'], credentials: ['staffCredentials'] },
  'CAP-SPLIT-PAYER-AND-DUES': {
    '*': ['splitPayerRules', 'associationMembers', 'continuingEdRecords'],
    payerSplit: ['splitPayerRules'],
    membership: ['associationMembers', 'continuingEdRecords'],
  },
  'CAP-LOT-EXPIRY-UOM': { '*': ['inventoryLots'] },
};

/** The snapshot of a profile as the history rows keep it (flags, options and versions only). */
function historySnapshot(profile: CapabilityProfile): Prisma.InputJsonValue {
  return snapshotOfProfile(profile) as unknown as Prisma.InputJsonValue;
}

/**
 * ATLAS-E6 CAP-ARCHETYPE-PACKS (packet Claude-RSCH-20261217-E6-r2): the one
 * per-business switch that turns the reusable engines E1-E5 on and off.
 *
 * Named apart from CapabilitiesController / CapabilityContractService, which
 * are KEY business-action contracts. Engines ask isCapabilityEnabled(businessId,
 * id, part?) and getCapabilityOptions(businessId, id); they never test a pack
 * id, pilot slug, business id or industry word (LC-D57b, D-388).
 *
 * Fail rule: when the business row cannot be read, isCapabilityEnabled answers
 * false (engine off); the non-PHI mode resolver keeps failing closed to
 * NON_PHI_PRACTICE on its own (non-phi-boundary.service.ts).
 *
 * Mode-change rule (PR 700 review): whether a pack change leaves non-PHI mode
 * is decided from the business's effective mode as the fail-closed resolver
 * (NonPhiBoundaryService.resolveBusinessComplianceMode) reads it, not from the
 * mode stored in the profile snapshot. The two differ for a business whose
 * archetype alone makes it NON_PHI_PRACTICE (e.g. 'CLINIC'), and for a resolver
 * failure (which reads as NON_PHI_PRACTICE). E1's resolver is not on main yet;
 * this uses the resolver on main (core/capabilities/non-phi-boundary.service.ts).
 *
 * Writes (pack activation, owner adjustments) take the business row lock
 * (lockBusinessComplianceData), write the history row in the same transaction
 * (so a failed history insert rolls the snapshot back), and emit
 * 'capability.profile.changed' after commit. Neither deletes any data.
 */
@Injectable()
export class BusinessCapabilityProfileService {
  private readonly logger = new Logger(BusinessCapabilityProfileService.name);
  private readonly probes = new Map<ReusableCapabilityId, CapabilityHasRowsProbe[]>();
  /** Request-scoped memo: one complianceData read per request and business. */
  private readonly memo = new WeakMap<object, Map<string, Promise<CapabilityProfile | null>>>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhiBoundary: NonPhiBoundaryService,
    @Inject(EventEmitter2) @Optional() private readonly events: EventEmitter2 | null = null,
  ) {}

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  /** The business's profile, or null when its row cannot be read. `scope` (the request) memoises the read. */
  async getProfile(businessId: string, scope?: object): Promise<CapabilityProfile | null> {
    if (scope) {
      let perScope = this.memo.get(scope);
      if (!perScope) {
        perScope = new Map();
        this.memo.set(scope, perScope);
      }
      const hit = perScope.get(businessId);
      if (hit) return hit;
      const pending = this.readProfile(businessId);
      perScope.set(businessId, pending);
      return pending;
    }
    return this.readProfile(businessId);
  }

  private async readProfile(businessId: string): Promise<CapabilityProfile | null> {
    if (!businessId) return null;
    try {
      const row = await this.prisma.client.business.findUnique({
        where: { id: businessId },
        select: { complianceData: true, archetype: true },
      });
      if (!row) return null;
      return readStoredCapabilityProfile(row.complianceData, row.archetype);
    } catch (err) {
      this.logger.warn(`capability profile read failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /** Whether an engine (or one of its parts) is on for the business; false when the row cannot be read. */
  async isCapabilityEnabled(businessId: string, capabilityId: string, part?: string, scope?: object): Promise<boolean> {
    const profile = await this.getProfile(businessId, scope);
    return isCapabilityOn(profile, capabilityId, part);
  }

  /** The engine's per-business options (E5 lotExpiry); empty when the engine is off or unreadable. */
  async getCapabilityOptions(
    businessId: string,
    capabilityId: string,
    scope?: object,
  ): Promise<Record<string, CapabilityOptionValue>> {
    const profile = await this.getProfile(businessId, scope);
    return getProfileCapabilityOptions(profile, capabilityId);
  }

  /**
   * For a write on a shared resource that would switch on behaviour of an engine
   * (E5: Product.lotTracked): 409 CAPABILITY_OFF when the engine or part is off.
   */
  async assertCapabilityEnabled(businessId: string, capabilityId: string, part?: string): Promise<void> {
    if (await this.isCapabilityEnabled(businessId, capabilityId, part)) return;
    throw new ConflictException({
      code: CAPABILITY_OFF,
      message: `This business has ${capabilityId}${part ? ` (${part})` : ''} switched off.`,
      capabilityId,
      ...(part ? { part } : {}),
    });
  }

  /** Engines register how to count a business's rows (OQ4=A read-only rule, preview counts). */
  registerHasRowsProbe(capabilityId: ReusableCapabilityId, probe: CapabilityHasRowsProbe): void {
    const list = this.probes.get(capabilityId) ?? [];
    list.push(probe);
    this.probes.set(capabilityId, list);
  }

  /** The business's existing rows for an engine or part: today's capabilityState arrays plus registered probes. */
  async countRows(businessId: string, capabilityId: ReusableCapabilityId, part?: string): Promise<number> {
    let total = 0;
    const map = CAPABILITY_STATE_ROWS[capabilityId];
    const keys = (part ? map[part] : map['*']) ?? [];
    if (keys.length > 0) {
      const row = await this.prisma.client.business.findUnique({
        where: { id: businessId },
        select: { complianceData: true },
      });
      const state = asComplianceBag(asComplianceBag(row?.complianceData).capabilityState);
      for (const key of keys) {
        const list = state[key];
        if (Array.isArray(list)) total += list.length;
      }
    }
    for (const probe of this.probes.get(capabilityId) ?? []) {
      total += await probe(businessId, part);
    }
    return total;
  }

  /** GET capability-profile: no adjustments, no user ids, no engine data. */
  async getPublicProfile(businessId: string): Promise<PublicCapabilityProfile> {
    const profile = await this.getProfile(businessId);
    if (!profile) throw new NotFoundException('Business not found');
    return this.publicView(profile);
  }

  private publicView(profile: CapabilityProfile): PublicCapabilityProfile {
    const codePack = profile.packId ? getIndustryArchetypePack(profile.packId) : null;
    return {
      packId: profile.packId,
      packLabel: profile.packLabel,
      packVersion: profile.packVersion,
      codePackVersion: codePack?.packVersion ?? null,
      complianceMode: profile.complianceMode,
      enabled: profile.enabled,
      terminology: profile.terminology,
      needs: profile.needs,
    };
  }

  // ---------------------------------------------------------------------------
  // Owner rule (D-11; unchanged from ReusableCapabilitiesController)
  // ---------------------------------------------------------------------------

  async assertCapabilitiesOwner(businessId: string, actor: OwnerActor): Promise<string> {
    if (!actor?.id) throw new UnauthorizedException('Authentication required');
    if (actor.role === 'SUPER_ADMIN') return actor.id;
    if (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id)) return actor.id;
    throw new ForbiddenException({
      code: 'BUSINESS_PROFILE_OWNER_ONLY',
      message: 'Only the business owner can change the industry pack, its engines or the compliance mode.',
    });
  }

  // ---------------------------------------------------------------------------
  // Preview
  // ---------------------------------------------------------------------------

  /** POST capability-profile/preview (owner only: the counts are per-engine record counts). */
  async preview(
    businessId: string,
    actor: OwnerActor,
    input: { packId: string; adjustments?: Array<{ capabilityId: string; on: boolean; parts?: Record<string, boolean>; options?: Record<string, CapabilityOptionValue> }> },
  ) {
    await this.assertCapabilitiesOwner(businessId, actor);
    const pack = getIndustryArchetypePack(input.packId);
    if (!pack) throw new BadRequestException({ code: 'UNKNOWN_PACK', message: `Unknown industry pack: ${String(input.packId).slice(0, 64)}` });
    const current = await this.getProfile(businessId);
    if (!current) throw new NotFoundException('Business not found');
    const row = await this.prisma.client.business.findUnique({ where: { id: businessId }, select: { complianceData: true } });
    const kept = adjustmentsKeptOnActivation(readStoredAdjustments(row?.complianceData), pack.packId);
    const extra: CapabilityAdjustment[] = [];
    for (const a of input.adjustments ?? []) {
      const problems = capabilityAdjustmentProblems(a.capabilityId, a);
      if (problems.length > 0) throw new BadRequestException({ code: 'CAPABILITY_ADJUSTMENT_INVALID', message: problems.join('; '), problems });
      extra.push({ ...(a as CapabilityAdjustment), packId: pack.packId, byUserId: '', at: '' });
    }
    const proposed = resolveCapabilityProfile(pack, [...kept, ...extra]);
    // The effective mode from the fail-closed resolver, not the stored snapshot's mode.
    const modeBefore = await this.nonPhiBoundary.resolveBusinessComplianceMode(this.prisma.client, businessId);
    const diff = diffProfiles({ ...current, complianceMode: modeBefore }, proposed);
    const rowsTurningOff: Array<{ capabilityId: ReusableCapabilityId; part?: string; rows: number }> = [];
    for (const id of diff.turnedOff) rowsTurningOff.push({ capabilityId: id, rows: await this.countRows(businessId, id) });
    for (const change of diff.partsChanged) {
      if (change.from && !change.to && !diff.turnedOff.includes(change.capabilityId)) {
        rowsTurningOff.push({ capabilityId: change.capabilityId, part: change.part, rows: await this.countRows(businessId, change.capabilityId, change.part) });
      }
    }
    return {
      businessId,
      packId: pack.packId,
      packVersion: pack.packVersion,
      modeChangeNeedsConfirmation: diff.modeFrom === 'NON_PHI_PRACTICE' && diff.modeTo === 'STANDARD',
      diff,
      rowsTurningOff,
    };
  }

  // ---------------------------------------------------------------------------
  // Activation (existing route POST .../reusable-capabilities/archetypes/activate)
  // ---------------------------------------------------------------------------

  /**
   * Activates a pack: the snapshot (enabledCapabilities, parts, options, mode)
   * is written under the row lock with one history row in the same
   * transaction; adjustments made under the same pack are kept (OQ3=B), others
   * dropped; Business.archetype is set as before (the E1 resolver's fallback).
   * Leaving NON_PHI_PRACTICE needs confirmText equal to the business name
   * (E1 Q3=A); without it nothing is written.
   */
  async activatePack(
    businessId: string,
    actor: OwnerActor,
    input: { packId: string; expectedPackVersion: number; confirmText?: string },
  ) {
    const actorId = await this.assertCapabilitiesOwner(businessId, actor);
    const pack = getIndustryArchetypePack(input.packId);
    if (!pack) {
      throw new BadRequestException({ code: 'UNKNOWN_PACK', message: `Unknown industry archetype pack: ${String(input.packId).slice(0, 64)}` });
    }
    if (input.expectedPackVersion !== pack.packVersion) {
      throw new ConflictException({
        code: PACK_VERSION_CHANGED,
        message: 'The industry pack changed since it was shown; review it again before activating.',
        packVersion: pack.packVersion,
      });
    }

    const result = await this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessComplianceData(tx, businessId);
      if (!locked) throw new NotFoundException('Business not found');
      const bag = locked.complianceData;
      // The mode the business is in now, from the fail-closed resolver on the same
      // transaction after the lock (not the snapshot's stored mode): an archetype
      // such as 'CLINIC' or a failed read counts as NON_PHI_PRACTICE.
      const modeBefore = await this.nonPhiBoundary.resolveBusinessComplianceMode(tx, businessId);
      const before: CapabilityProfile = { ...readStoredCapabilityProfile(bag, locked.archetype), complianceMode: modeBefore };
      const kept = adjustmentsKeptOnActivation(readStoredAdjustments(bag), pack.packId);
      const after = resolveCapabilityProfile(pack, kept);
      const lowersBoundary = before.complianceMode === 'NON_PHI_PRACTICE' && after.complianceMode === 'STANDARD';
      if (lowersBoundary && (input.confirmText ?? '').trim() !== locked.name.trim()) {
        throw new ConflictException({
          code: MODE_CHANGE_CONFIRMATION_REQUIRED,
          message: 'This pack turns non-PHI mode off. Type the business name to confirm.',
        });
      }
      const diff = diffProfiles(before, after);
      const now = new Date().toISOString();
      const nextComplianceData: Record<string, unknown> = {
        ...bag,
        ...snapshotOfProfile(after),
        adjustments: kept,
        activatedAt: now,
        activatedBy: actorId,
        ...(diff.modeFrom !== diff.modeTo ? { modeChangedAt: now, modeChangedBy: actorId } : {}),
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          archetype: pack.packId,
          complianceData: nextComplianceData as Prisma.InputJsonValue,
        },
      });
      const history = await tx.businessEvent.create({
        data: {
          businessId,
          eventType: CAPABILITY_PACK_ACTIVATED,
          subjectType: 'business',
          subjectId: businessId,
          actorType: 'human',
          actorId,
          action: 'update',
          before: historySnapshot(before),
          after: historySnapshot(after),
          evidenceIds: [],
          messageIds: [],
          source: 'web',
          metadata: { diff } as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      return { after, diff, eventId: history.id };
    });

    this.emitChanged(businessId, result.eventId, result.diff, result.after.packVersion, actorId, 'pack');
    return {
      businessId,
      activated: true,
      pack,
      complianceMode: result.after.complianceMode,
      profile: this.publicView(result.after),
      diff: result.diff,
    };
  }

  // ---------------------------------------------------------------------------
  // Owner adjustments (OQ3=B)
  // ---------------------------------------------------------------------------

  /** PUT capability-profile/:capabilityId: one recorded owner change beyond the pack. */
  async adjustCapability(
    businessId: string,
    actor: OwnerActor,
    capabilityId: string,
    body: { on: boolean; parts?: Record<string, boolean>; options?: Record<string, CapabilityOptionValue> },
  ) {
    const actorId = await this.assertCapabilitiesOwner(businessId, actor);
    const early = capabilityAdjustmentProblems(capabilityId, body);
    if (early.length > 0 || !isReusableCapabilityId(capabilityId)) {
      throw new BadRequestException({ code: 'CAPABILITY_ADJUSTMENT_INVALID', message: early.join('; '), problems: early });
    }
    const id: ReusableCapabilityId = capabilityId;

    const result = await this.prisma.client.$transaction(async (tx) => {
      const locked = await lockBusinessComplianceData(tx, businessId);
      if (!locked) throw new NotFoundException('Business not found');
      const bag = locked.complianceData;
      const before = readStoredCapabilityProfile(bag, locked.archetype);
      const merged = capabilityAdjustmentProblems(id, body, before.enabled[id].options);
      if (merged.length > 0) {
        throw new BadRequestException({ code: 'CAPABILITY_ADJUSTMENT_INVALID', message: merged.join('; '), problems: merged });
      }
      const adjustment: CapabilityAdjustment = {
        capabilityId: id,
        on: body.on,
        ...(body.parts ? { parts: body.parts } : {}),
        ...(body.options ? { options: body.options } : {}),
        packId: before.packId,
        byUserId: actorId,
        at: new Date().toISOString(),
      };
      const after = applyAdjustmentToProfile(before, adjustment);
      const diff = diffProfiles(before, after);
      const snapshot = snapshotOfProfile(after);
      const nextComplianceData: Record<string, unknown> = {
        ...bag,
        enabledCapabilities: snapshot.enabledCapabilities,
        capabilityParts: snapshot.capabilityParts,
        capabilityOptions: snapshot.capabilityOptions,
        adjustments: [...readStoredAdjustments(bag), adjustment],
      };

      await tx.business.update({
        where: { id: businessId },
        data: { complianceData: nextComplianceData as Prisma.InputJsonValue },
      });
      const history = await tx.businessEvent.create({
        data: {
          businessId,
          eventType: CAPABILITY_ADJUSTED,
          subjectType: 'business',
          subjectId: businessId,
          actorType: 'human',
          actorId,
          action: 'update',
          before: historySnapshot(before),
          after: historySnapshot(after),
          evidenceIds: [],
          messageIds: [],
          source: 'web',
          metadata: { capabilityId: id, diff } as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      return { after, diff, eventId: history.id };
    });

    this.emitChanged(businessId, result.eventId, result.diff, result.after.packVersion, actorId, 'adjustment');
    return { businessId, capabilityId, profile: this.publicView(result.after), diff: result.diff };
  }

  // ---------------------------------------------------------------------------
  // History (owner only, E1 Q4=A)
  // ---------------------------------------------------------------------------

  async history(businessId: string, actor: OwnerActor, page = 1) {
    await this.assertCapabilitiesOwner(businessId, actor);
    const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
    const rows = await this.prisma.client.businessEvent.findMany({
      where: { businessId, eventType: { in: [...CAPABILITY_HISTORY_EVENT_TYPES] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (safePage - 1) * CAPABILITY_HISTORY_PAGE_SIZE,
      take: CAPABILITY_HISTORY_PAGE_SIZE,
      select: { id: true, eventType: true, actorId: true, before: true, after: true, metadata: true, createdAt: true },
    });
    return { businessId, page: safePage, pageSize: CAPABILITY_HISTORY_PAGE_SIZE, items: rows };
  }

  // ---------------------------------------------------------------------------

  private emitChanged(
    businessId: string,
    eventId: string,
    diff: CapabilityProfileDiff,
    packVersion: number | null,
    byUserId: string,
    via: 'pack' | 'adjustment',
  ): void {
    if (!this.events) return;
    const payload: CapabilityProfileChangedEvent = {
      businessId,
      eventId,
      fromPackId: diff.fromPackId,
      toPackId: diff.toPackId,
      packVersion,
      turnedOn: diff.turnedOn,
      turnedOff: diff.turnedOff,
      partsChanged: diff.partsChanged,
      modeFrom: diff.modeFrom,
      modeTo: diff.modeTo,
      byUserId,
      via,
    };
    try {
      this.events.emit(CAPABILITY_PROFILE_CHANGED_EVENT, payload);
    } catch (err) {
      this.logger.warn(`${CAPABILITY_PROFILE_CHANGED_EVENT} listener failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

