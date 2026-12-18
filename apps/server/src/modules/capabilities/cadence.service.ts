import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  cadenceStartOfLocalDay,
  computeNextDue,
  evaluateCadenceSchedule,
  getIndustryArchetypePack,
  isValidCadenceTimeZone,
  rollForward,
  toCadenceLocalDate,
  type CadenceAnchor,
  type CadenceIntervalUnit,
  type CadenceKind,
  type CadenceQueueItem,
  type CadenceRule as EngineCadenceRule,
  type CadenceTargetRecord,
  type IndustryArchetypePack,
  type WorkspaceComplianceMode,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { assertContactVisible, contactVisibilityFilter, resolveCrmAccess } from '../crm/crm-permissions.helper';
import { contactWhereWithId } from '../crm/crm.helpers';
import type {
  CadenceAnchorValue,
  CadenceSubjectType,
  CompleteCadenceEnrollmentDto,
  CreateCadenceEnrollmentDto,
  CreateCadenceRuleDto,
  CreateServiceEquipmentDto,
  UpdateCadenceEnrollmentDto,
  UpdateCadenceRuleDto,
  UpdateServiceEquipmentDto,
} from './dto/cadence.dto';

/** The capability this service implements (LC-D57d E2; the code's older label is 'E3'). */
export const CADENCE_CAPABILITY_ID = 'CAP-RECALL-AND-MAINTENANCE-CADENCE';

/** The refusal every cadence route answers while the capability is not on for the business (AC5). */
export const CADENCE_NOT_ENABLED = {
  statusCode: 404,
  code: 'CAPABILITY_NOT_ENABLED',
  message: 'Recalls and maintenance are not switched on for this business.',
} as const;

/** Read caps: findMany on the tenant client is capped at 1000 rows; the queue answers at most 500. */
const QUEUE_MAX = 500;
/** The queue reads candidates in batches (the tenant client caps findMany at 1000) up to this many. */
const QUEUE_SCAN_BATCH = 1000;
const QUEUE_SCAN_BATCHES = 20;
const LIST_MAX = 500;
const DAY_MS = 86_400_000;

/** How a seeded pack rule's subject is chosen from its kind. */
function subjectTypeForKind(kind: CadenceKind): CadenceSubjectType {
  switch (kind) {
    case 'PREVENTIVE_MAINTENANCE':
    case 'CALIBRATION':
    case 'WARRANTY_EXPIRY':
      return 'EQUIPMENT';
    case 'CREDENTIAL_RENEWAL':
      return 'EXTERNAL';
    default:
      return 'CONTACT';
  }
}

/**
 * A rule key from a label: lower-case runs of [a-z0-9] joined by '_', at most
 * 48 characters. Built in one linear pass (no regex over the caller's text:
 * an anchored /^_+|_+$/ backtracks polynomially on long '_' runs).
 */
export function slugifyRuleKey(label: string): string {
  let out = '';
  let pendingSeparator = false;
  for (const ch of label.toLowerCase()) {
    const isWord = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (!isWord) {
      pendingSeparator = out.length > 0;
      continue;
    }
    if (pendingSeparator) {
      if (out.length + 1 >= 48) break;
      out += '_';
      pendingSeparator = false;
    }
    out += ch;
    if (out.length >= 48) break;
  }
  return out.length > 0 ? out : 'rule';
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === 'P2002';
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date from a request. A date-only value (YYYY-MM-DD) is a calendar date of
 * the business, stored as the start of that local day; anything else is an
 * instant. (new Date('2026-08-01') would be UTC midnight, the previous local
 * day west of Greenwich.)
 */
function parseBusinessDate(value: string | null | undefined, field: string, timeZone: string): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (DATE_ONLY.test(value)) {
    const local = toCadenceLocalDate(value, timeZone);
    if (!local) throw new BadRequestException(`Invalid ${field}`);
    return cadenceStartOfLocalDay(local, timeZone);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid ${field}`);
  return d;
}

type RuleRow = {
  id: string;
  businessId: string;
  key: string;
  kind: string;
  label: string;
  intervalUnit: string;
  intervalCount: number;
  leadNoticeDays: number;
  overdueGraceDays: number;
  anchor: string;
  subjectType: string;
  triggerServiceIds: string[];
  settleOnServiceIds: string[];
  source: string;
  sourcePackId: string | null;
  userEdited: boolean;
  active: boolean;
  deletedAt: Date | null;
};

type QueueRow = EnrollmentRow & { rule: RuleRow };

type EnrollmentRow = {
  id: string;
  businessId: string;
  ruleId: string;
  contactId: string | null;
  equipmentId: string | null;
  externalRef: string | null;
  subjectKey: string;
  subjectLabel: string;
  lastCompletedAt: Date | null;
  explicitDueAt: Date | null;
  nextDueAt: Date | null;
  nextDueDate: string | null;
  paused: boolean;
  pausedReason: string | null;
  deletedAt: Date | null;
};

/** The engine's view of a stored rule. */
export function toEngineRule(rule: Pick<RuleRow, 'id' | 'kind' | 'label' | 'intervalUnit' | 'intervalCount' | 'leadNoticeDays' | 'overdueGraceDays'>): EngineCadenceRule {
  const intervalUnit = rule.intervalUnit as CadenceIntervalUnit;
  return {
    ruleId: rule.id,
    kind: rule.kind as CadenceKind,
    label: rule.label,
    intervalDays: intervalUnit === 'DAY' ? rule.intervalCount : 0,
    intervalUnit,
    intervalCount: rule.intervalCount,
    leadNoticeDays: rule.leadNoticeDays,
    overdueGraceDays: rule.overdueGraceDays,
  };
}

export interface CadenceQueueEntry {
  enrollmentId: string;
  ruleId: string;
  kind: CadenceKind;
  label: string;
  subjectType: string;
  subjectLabel: string;
  contactId: string | null;
  equipmentId: string | null;
  externalRef: string | null;
  urgency: CadenceQueueItem['urgency'];
  dueAt: string | null;
  dueDate: string | null;
  daysUntilDue: number | null;
}

/**
 * ATLAS-E2 (LC-D63d; packet Claude-RSCH-20261217-E2-r2): the relational
 * recall / preventive-maintenance / calibration / warranty / renewal / rebooking
 * capability. Rules, customer equipment, enrollments (subject x rule) and an
 * append-only completion history, evaluated by the pure engine in the business
 * time zone.
 *
 * Horizontal (LC-D57b / D-388): nothing here names a pack, a tenant or an
 * industry; pack rules arrive through seedFromPack from the declarative pack.
 * Non-PHI (LC-D57c): every label written passes NonPhiBoundaryService in a
 * NON_PHI_PRACTICE workspace, before anything is written.
 *
 * Capability gate (PRE-E6): until E6 ships a server-side isCapabilityEnabled,
 * the capability is on for a business when it has an active cadence rule or
 * its activated pack enables the capability (isEnabled); every route refuses
 * 404 CAPABILITY_NOT_ENABLED otherwise.
 */
@Injectable()
export class CadenceService {
  private readonly logger = new Logger(CadenceService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhi: NonPhiBoundaryService,
  ) {}

  // ── Capability gate ───────────────────────────────────────────────────────

  /**
   * On when the business has an active, non-deleted cadence rule, or when its
   * active industry pack enables the capability (so the owner can create the
   * first rule, or a new one after retiring them all). A retired or deactivated
   * rule alone does not switch the capability on.
   */
  async isEnabled(businessId: string): Promise<boolean> {
    const active = await this.prisma.client.cadenceRule.findFirst({
      where: { businessId, deletedAt: null, active: true },
      select: { id: true },
    });
    if (active !== null) return true;
    return this.packEnablesCadence(businessId);
  }

  /**
   * Whether the business's activated pack lists this capability: the
   * enabledCapabilities the activation route stores, else the pack named by
   * archetypePackId (or Business.archetype). Read-only; no tenant or pack id
   * appears here (LC-D57b).
   */
  private async packEnablesCadence(businessId: string): Promise<boolean> {
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { archetype: true, complianceData: true },
    });
    const meta =
      biz?.complianceData && typeof biz.complianceData === 'object' && !Array.isArray(biz.complianceData)
        ? (biz.complianceData as Record<string, unknown>)
        : {};
    if (Array.isArray(meta.enabledCapabilities)) {
      return (meta.enabledCapabilities as unknown[]).includes(CADENCE_CAPABILITY_ID);
    }
    const packId = typeof meta.archetypePackId === 'string' ? meta.archetypePackId : (biz?.archetype ?? null);
    const pack = packId ? getIndustryArchetypePack(packId) : null;
    return pack?.enabledCapabilities.includes(CADENCE_CAPABILITY_ID) ?? false;
  }

  async assertEnabled(businessId: string): Promise<void> {
    if (!(await this.isEnabled(businessId))) {
      throw new NotFoundException(CADENCE_NOT_ENABLED);
    }
  }

  // ── Business context ──────────────────────────────────────────────────────

  /** The business time zone (Business.timezone); an unknown zone falls back to UTC, logged. */
  async timeZoneOf(businessId: string): Promise<string> {
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { timezone: true },
    });
    const tz = biz?.timezone ?? 'UTC';
    if (isValidCadenceTimeZone(tz)) return tz;
    this.logger.warn(`[cadence] business ${businessId} has an unknown time zone; using UTC`);
    return 'UTC';
  }

  private complianceModeOf(businessId: string): Promise<WorkspaceComplianceMode> {
    return this.nonPhi.resolveBusinessComplianceMode(this.prisma.client, businessId);
  }

  /** LC-D57c: refuse (422, auditable) before anything is written. */
  private async guardLabels(businessId: string, payload: Record<string, unknown>, surface: string): Promise<void> {
    const mode = await this.complianceModeOf(businessId);
    this.nonPhi.assertPayloadAllowed(payload, mode, { businessId, surface });
  }

  // ── Contact visibility ────────────────────────────────────────────────────

  /**
   * A contact named by a write must be a live contact of this business that the
   * actor may open; anything else is 404 'Contact not found', so another
   * business's id and a hidden contact cannot be told apart (AC12, AC13).
   */
  private async assertContactUsable(businessId: string, contactId: string, actorUserId?: string): Promise<void> {
    if (actorUserId) {
      await assertContactVisible(this.prisma, businessId, contactId, actorUserId);
      return;
    }
    const found = await this.prisma.client.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Contact not found');
  }

  /** Null when the actor sees every contact; else a predicate over contact ids. */
  private async visibleContacts(
    businessId: string,
    actorUserId: string | undefined,
    contactIds: Iterable<string | null | undefined>,
  ): Promise<((contactId: string) => boolean) | null> {
    if (!actorUserId) return null;
    const access = await resolveCrmAccess(this.prisma, businessId, actorUserId);
    return contactVisibilityFilter(this.prisma, businessId, access, actorUserId, contactIds);
  }

  // ── Rules ─────────────────────────────────────────────────────────────────

  async listRules(businessId: string, opts: { includeRetired?: boolean } = {}) {
    await this.assertEnabled(businessId);
    return this.prisma.client.cadenceRule.findMany({
      where: { businessId, ...(opts.includeRetired ? {} : { deletedAt: null }) },
      orderBy: [{ kind: 'asc' }, { label: 'asc' }, { id: 'asc' }],
      take: LIST_MAX,
    });
  }

  private async findRule(businessId: string, ruleId: string): Promise<RuleRow> {
    const rule = await this.prisma.client.cadenceRule.findFirst({
      where: { id: ruleId, businessId, deletedAt: null },
    });
    if (!rule) throw new NotFoundException('Cadence rule not found');
    return rule;
  }

  async createRule(businessId: string, dto: CreateCadenceRuleDto) {
    await this.assertEnabled(businessId);
    await this.guardLabels(businessId, { label: dto.label }, 'cadence.rule');
    const anchor: CadenceAnchorValue = dto.anchor ?? (dto.intervalCount > 0 ? 'LAST_COMPLETED' : 'EXPLICIT_DATE');
    const triggerServiceIds = dto.triggerServiceIds ?? [];
    const key = dto.key ?? `${slugifyRuleKey(dto.label)}_${Date.now().toString(36)}`;
    try {
      return await this.prisma.client.cadenceRule.create({
        data: {
          businessId,
          key,
          kind: dto.kind,
          label: dto.label,
          intervalUnit: dto.intervalUnit,
          intervalCount: dto.intervalCount,
          leadNoticeDays: dto.leadNoticeDays,
          overdueGraceDays: dto.overdueGraceDays ?? 0,
          anchor,
          subjectType: dto.subjectType ?? subjectTypeForKind(dto.kind),
          triggerServiceIds,
          settleOnServiceIds: dto.settleOnServiceIds ?? triggerServiceIds,
          source: 'USER',
          userEdited: true,
          active: true,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({ code: 'CADENCE_RULE_KEY_IN_USE', message: `A rule with key "${key}" already exists.` });
      }
      throw err;
    }
  }

  async updateRule(businessId: string, ruleId: string, dto: UpdateCadenceRuleDto) {
    await this.assertEnabled(businessId);
    const existing = await this.findRule(businessId, ruleId);
    if (dto.label !== undefined) await this.guardLabels(businessId, { label: dto.label }, 'cadence.rule');
    const updated = await this.prisma.client.cadenceRule.update({
      where: { id: existing.id },
      data: {
        ...(dto.kind !== undefined && { kind: dto.kind }),
        ...(dto.label !== undefined && { label: dto.label }),
        ...(dto.intervalUnit !== undefined && { intervalUnit: dto.intervalUnit }),
        ...(dto.intervalCount !== undefined && { intervalCount: dto.intervalCount }),
        ...(dto.leadNoticeDays !== undefined && { leadNoticeDays: dto.leadNoticeDays }),
        ...(dto.overdueGraceDays !== undefined && { overdueGraceDays: dto.overdueGraceDays }),
        ...(dto.anchor !== undefined && { anchor: dto.anchor }),
        ...(dto.subjectType !== undefined && { subjectType: dto.subjectType }),
        ...(dto.triggerServiceIds !== undefined && { triggerServiceIds: dto.triggerServiceIds }),
        ...(dto.settleOnServiceIds !== undefined && { settleOnServiceIds: dto.settleOnServiceIds }),
        ...(dto.active !== undefined && { active: dto.active }),
        // A rule the owner has touched is theirs: a later pack seed never overwrites it.
        userEdited: true,
      },
    });
    if (dto.intervalUnit !== undefined || dto.intervalCount !== undefined) {
      await this.rescheduleRule(businessId, updated);
    }
    return updated;
  }

  /** Soft delete: the rule leaves every list and its enrollments stop counting; history stays. */
  async deleteRule(businessId: string, ruleId: string) {
    await this.assertEnabled(businessId);
    const existing = await this.findRule(businessId, ruleId);
    return this.prisma.client.cadenceRule.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), active: false, userEdited: true },
    });
  }

  /** Recompute the materialised next due date of every live enrollment of a rule. */
  private async rescheduleRule(businessId: string, rule: RuleRow): Promise<void> {
    const tz = await this.timeZoneOf(businessId);
    const engineRule = toEngineRule(rule);
    const rows = await this.prisma.client.cadenceEnrollment.findMany({
      where: { businessId, ruleId: rule.id, deletedAt: null },
      select: { id: true, lastCompletedAt: true, explicitDueAt: true },
      orderBy: { id: 'asc' },
    });
    for (const row of rows) {
      const next = computeNextDue(row, engineRule, tz);
      await this.prisma.client.cadenceEnrollment.updateMany({
        where: { id: row.id, businessId },
        data: { nextDueAt: next?.dueAt ?? null, nextDueDate: next?.dueDate ?? null },
      });
    }
  }

  /**
   * Seed the business's rules from its industry pack (AC4). One rule per
   * pack.defaultCadenceRules entry, keyed by the pack ruleId: created once,
   * refreshed from the pack while the owner has not edited it, never
   * overwritten once userEdited, never resurrected once deleted. A PACK rule
   * the pack no longer carries (or a pack without this capability) is
   * deactivated, not deleted. Idempotent.
   */
  async seedFromPack(
    businessId: string,
    pack: Pick<IndustryArchetypePack, 'packId' | 'enabledCapabilities' | 'defaultCadenceRules'>,
  ): Promise<{ created: number; refreshed: number; kept: number; deactivated: number }> {
    const enabled = pack.enabledCapabilities.includes(CADENCE_CAPABILITY_ID);
    const packRules = enabled ? pack.defaultCadenceRules : [];
    let created = 0;
    let refreshed = 0;
    let kept = 0;

    for (const r of packRules) {
      const intervalCount = r.intervalCount ?? r.intervalDays;
      const fields = {
        kind: r.kind,
        label: r.label,
        intervalUnit: r.intervalUnit ?? 'DAY',
        intervalCount: intervalCount > 0 ? Math.floor(intervalCount) : 0,
        leadNoticeDays: r.leadNoticeDays,
        overdueGraceDays: r.overdueGraceDays ?? 0,
        anchor: (intervalCount > 0 ? 'LAST_COMPLETED' : 'EXPLICIT_DATE') as CadenceAnchor,
        subjectType: subjectTypeForKind(r.kind),
        sourcePackId: pack.packId,
      };
      const existing = await this.prisma.client.cadenceRule.findFirst({
        where: { businessId, key: r.ruleId },
        select: { id: true, userEdited: true, deletedAt: true, source: true },
      });
      if (!existing) {
        try {
          await this.prisma.client.cadenceRule.create({
            data: { key: r.ruleId, ...fields, source: 'PACK', userEdited: false, active: true, businessId },
          });
          created++;
        } catch (err) {
          // A concurrent activation created it first: that is the same rule.
          if (!isUniqueViolation(err)) throw err;
          kept++;
        }
        continue;
      }
      if (existing.userEdited || existing.deletedAt !== null || existing.source !== 'PACK') {
        kept++;
        continue;
      }
      await this.prisma.client.cadenceRule.updateMany({
        where: { id: existing.id, businessId },
        data: { ...fields, active: true },
      });
      refreshed++;
    }

    const keys = packRules.map((r) => r.ruleId);
    const stale = await this.prisma.client.cadenceRule.updateMany({
      where: {
        businessId,
        source: 'PACK',
        userEdited: false,
        deletedAt: null,
        active: true,
        ...(keys.length > 0 ? { key: { notIn: keys } } : {}),
      },
      data: { active: false },
    });

    return { created, refreshed, kept, deactivated: stale.count };
  }

  // ── Equipment ─────────────────────────────────────────────────────────────

  async listEquipment(businessId: string, filter: { contactId?: string }, actorUserId?: string) {
    await this.assertEnabled(businessId);
    if (filter.contactId) await this.assertContactUsable(businessId, filter.contactId, actorUserId);
    const rows = await this.prisma.client.serviceEquipment.findMany({
      where: { businessId, deletedAt: null, ...(filter.contactId ? { contactId: filter.contactId } : {}) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: LIST_MAX,
    });
    const canOpen = await this.visibleContacts(businessId, actorUserId, rows.map((r) => r.contactId));
    return canOpen ? rows.filter((r) => canOpen(r.contactId)) : rows;
  }

  private async findEquipment(businessId: string, equipmentId: string, actorUserId?: string) {
    const row = await this.prisma.client.serviceEquipment.findFirst({
      where: { id: equipmentId, businessId, deletedAt: null },
    });
    if (!row) throw new NotFoundException('Equipment not found');
    if (actorUserId) {
      try {
        await assertContactVisible(this.prisma, businessId, row.contactId, actorUserId);
      } catch (err) {
        // A hidden owner hides the equipment: same answer as an unknown id.
        if (err instanceof NotFoundException) throw new NotFoundException('Equipment not found');
        throw err;
      }
    }
    return row;
  }

  async createEquipment(businessId: string, dto: CreateServiceEquipmentDto, actorUserId?: string) {
    await this.assertEnabled(businessId);
    await this.assertContactUsable(businessId, dto.contactId, actorUserId);
    await this.guardLabels(
      businessId,
      { label: dto.label, modelNumber: dto.modelNumber, serialNumber: dto.serialNumber, siteLabel: dto.siteLabel },
      'cadence.equipment',
    );
    const tz = await this.timeZoneOf(businessId);
    try {
      return await this.prisma.client.serviceEquipment.create({
        data: {
          businessId,
          contactId: dto.contactId,
          label: dto.label,
          modelNumber: dto.modelNumber ?? null,
          serialNumber: dto.serialNumber?.trim() || null,
          siteLabel: dto.siteLabel ?? null,
          installedAt: parseBusinessDate(dto.installedAt, 'installedAt', tz) ?? null,
          warrantyExpiresAt: parseBusinessDate(dto.warrantyExpiresAt, 'warrantyExpiresAt', tz) ?? null,
          status: 'ACTIVE',
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({ code: 'SERIAL_NUMBER_IN_USE', message: 'Another item of equipment has this serial number.' });
      }
      throw err;
    }
  }

  async updateEquipment(businessId: string, equipmentId: string, dto: UpdateServiceEquipmentDto, actorUserId?: string) {
    await this.assertEnabled(businessId);
    const existing = await this.findEquipment(businessId, equipmentId, actorUserId);
    await this.guardLabels(
      businessId,
      { label: dto.label, modelNumber: dto.modelNumber, serialNumber: dto.serialNumber, siteLabel: dto.siteLabel },
      'cadence.equipment',
    );
    const tz = await this.timeZoneOf(businessId);
    const installedAt = parseBusinessDate(dto.installedAt, 'installedAt', tz);
    const warrantyExpiresAt = parseBusinessDate(dto.warrantyExpiresAt, 'warrantyExpiresAt', tz);
    try {
      return await this.prisma.client.serviceEquipment.update({
        where: { id: existing.id },
        data: {
          ...(dto.label !== undefined && { label: dto.label }),
          ...(dto.modelNumber !== undefined && { modelNumber: dto.modelNumber }),
          ...(dto.serialNumber !== undefined && { serialNumber: dto.serialNumber?.trim() || null }),
          ...(dto.siteLabel !== undefined && { siteLabel: dto.siteLabel }),
          ...(installedAt !== undefined && { installedAt }),
          ...(warrantyExpiresAt !== undefined && { warrantyExpiresAt }),
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({ code: 'SERIAL_NUMBER_IN_USE', message: 'Another item of equipment has this serial number.' });
      }
      throw err;
    }
  }

  /** Retire: the equipment stays on record; its enrollments are paused so nothing more comes due. */
  async retireEquipment(businessId: string, equipmentId: string, actorUserId?: string) {
    await this.assertEnabled(businessId);
    const existing = await this.findEquipment(businessId, equipmentId, actorUserId);
    const retired = await this.prisma.client.serviceEquipment.update({
      where: { id: existing.id },
      data: { status: 'RETIRED' },
    });
    await this.prisma.client.cadenceEnrollment.updateMany({
      where: { businessId, equipmentId: existing.id, deletedAt: null },
      data: { paused: true, pausedReason: 'INACTIVE' },
    });
    return retired;
  }

  // ── Enrollments ───────────────────────────────────────────────────────────

  async listEnrollments(
    businessId: string,
    filter: { contactId?: string; equipmentId?: string; ruleId?: string },
    actorUserId?: string,
  ) {
    await this.assertEnabled(businessId);
    if (filter.contactId) await this.assertContactUsable(businessId, filter.contactId, actorUserId);
    const rows = await this.prisma.client.cadenceEnrollment.findMany({
      where: {
        businessId,
        deletedAt: null,
        ...(filter.contactId ? { contactId: filter.contactId } : {}),
        ...(filter.equipmentId ? { equipmentId: filter.equipmentId } : {}),
        ...(filter.ruleId ? { ruleId: filter.ruleId } : {}),
      },
      orderBy: [{ nextDueAt: 'asc' }, { id: 'asc' }],
      take: LIST_MAX,
    });
    const canOpen = await this.visibleContacts(businessId, actorUserId, rows.map((r) => r.contactId));
    return canOpen ? rows.filter((r) => r.contactId === null || canOpen(r.contactId)) : rows;
  }

  private async findEnrollment(businessId: string, enrollmentId: string, actorUserId?: string): Promise<EnrollmentRow> {
    const row = await this.prisma.client.cadenceEnrollment.findFirst({
      where: { id: enrollmentId, businessId, deletedAt: null },
    });
    if (!row) throw new NotFoundException('Enrollment not found');
    if (row.contactId && actorUserId) {
      try {
        await assertContactVisible(this.prisma, businessId, row.contactId, actorUserId);
      } catch (err) {
        if (err instanceof NotFoundException) throw new NotFoundException('Enrollment not found');
        throw err;
      }
    }
    return row;
  }

  async createEnrollment(businessId: string, dto: CreateCadenceEnrollmentDto, actorUserId?: string) {
    await this.assertEnabled(businessId);
    const rule = await this.findRule(businessId, dto.ruleId);
    const subjects = [dto.contactId, dto.equipmentId, dto.externalRef].filter((v) => v !== undefined);
    if (subjects.length !== 1) {
      throw new BadRequestException('Name exactly one subject: contactId, equipmentId or externalRef');
    }

    let contactId: string | null = null;
    let equipmentId: string | null = null;
    let externalRef: string | null = null;
    let subjectKey: string;
    let defaultLabel: string;
    if (rule.subjectType === 'CONTACT') {
      if (!dto.contactId) throw new BadRequestException('This rule enrols contacts: give contactId');
      await this.assertContactUsable(businessId, dto.contactId, actorUserId);
      contactId = dto.contactId;
      subjectKey = `contact:${contactId}`;
      defaultLabel = await this.contactLabel(businessId, contactId);
    } else if (rule.subjectType === 'EQUIPMENT') {
      if (!dto.equipmentId) throw new BadRequestException('This rule enrols equipment: give equipmentId');
      const equipment = await this.findEquipment(businessId, dto.equipmentId, actorUserId);
      equipmentId = equipment.id;
      contactId = equipment.contactId;
      subjectKey = `equipment:${equipmentId}`;
      defaultLabel = equipment.label;
    } else {
      if (!dto.externalRef) throw new BadRequestException('This rule enrols external records: give externalRef');
      externalRef = dto.externalRef;
      subjectKey = `external:${externalRef}`;
      defaultLabel = externalRef;
    }

    const subjectLabel = (dto.subjectLabel ?? defaultLabel).slice(0, 160);
    await this.guardLabels(businessId, { subjectLabel }, 'cadence.enrollment');

    const tz = await this.timeZoneOf(businessId);
    const lastCompletedAt = parseBusinessDate(dto.lastCompletedAt, 'lastCompletedAt', tz) ?? null;
    const explicitDueAt = parseBusinessDate(dto.explicitDueAt, 'explicitDueAt', tz) ?? null;
    const next = computeNextDue({ lastCompletedAt, explicitDueAt }, toEngineRule(rule), tz);
    const data = {
      contactId,
      equipmentId,
      externalRef,
      subjectLabel,
      lastCompletedAt,
      explicitDueAt,
      nextDueAt: next?.dueAt ?? null,
      nextDueDate: next?.dueDate ?? null,
      paused: false,
      pausedReason: null,
      deletedAt: null,
    };

    const existing = await this.prisma.client.cadenceEnrollment.findFirst({
      where: { businessId, ruleId: rule.id, subjectKey },
    });
    if (existing && existing.deletedAt === null) {
      return { ...existing, alreadyEnrolled: true };
    }
    if (existing) {
      const restored = await this.prisma.client.cadenceEnrollment.update({ where: { id: existing.id }, data });
      return { ...restored, alreadyEnrolled: false };
    }
    try {
      const created = await this.prisma.client.cadenceEnrollment.create({
        data: { ruleId: rule.id, subjectKey, ...data, businessId },
      });
      return { ...created, alreadyEnrolled: false };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = await this.prisma.client.cadenceEnrollment.findFirst({
        where: { businessId, ruleId: rule.id, subjectKey },
      });
      if (!winner) throw err;
      return { ...winner, alreadyEnrolled: true };
    }
  }

  private async contactLabel(businessId: string, contactId: string): Promise<string> {
    const c = await this.prisma.client.contact.findFirst({
      where: contactWhereWithId(businessId, contactId),
      select: { displayName: true, firstName: true, lastName: true, companyName: true },
    });
    const name =
      c?.displayName?.trim() ||
      [c?.firstName, c?.lastName].filter((p): p is string => !!p && p.trim().length > 0).join(' ').trim() ||
      c?.companyName?.trim() ||
      '';
    return name.length > 0 ? name : 'Contact';
  }

  async updateEnrollment(businessId: string, enrollmentId: string, dto: UpdateCadenceEnrollmentDto, actorUserId?: string) {
    await this.assertEnabled(businessId);
    const existing = await this.findEnrollment(businessId, enrollmentId, actorUserId);
    if (dto.subjectLabel !== undefined) {
      await this.guardLabels(businessId, { subjectLabel: dto.subjectLabel }, 'cadence.enrollment');
    }
    const tz = await this.timeZoneOf(businessId);
    const explicitDueAt = parseBusinessDate(dto.explicitDueAt, 'explicitDueAt', tz);
    let schedule: { nextDueAt: Date | null; nextDueDate: string | null } | null = null;
    if (explicitDueAt !== undefined) {
      const rule = await this.findRule(businessId, existing.ruleId);
      const next = computeNextDue({ lastCompletedAt: existing.lastCompletedAt, explicitDueAt }, toEngineRule(rule), tz);
      schedule = { nextDueAt: next?.dueAt ?? null, nextDueDate: next?.dueDate ?? null };
    }
    const resuming = dto.paused === false;
    return this.prisma.client.cadenceEnrollment.update({
      where: { id: existing.id },
      data: {
        ...(dto.paused !== undefined && { paused: dto.paused }),
        ...(dto.pausedReason !== undefined && { pausedReason: dto.pausedReason }),
        ...(resuming && dto.pausedReason === undefined && { pausedReason: null }),
        ...(dto.subjectLabel !== undefined && { subjectLabel: dto.subjectLabel }),
        ...(explicitDueAt !== undefined && { explicitDueAt }),
        ...(schedule ?? {}),
      },
    });
  }

  async deleteEnrollment(businessId: string, enrollmentId: string, actorUserId?: string) {
    await this.assertEnabled(businessId);
    const existing = await this.findEnrollment(businessId, enrollmentId, actorUserId);
    return this.prisma.client.cadenceEnrollment.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
  }

  /**
   * Record a completion and roll the schedule forward (rollForward in the
   * business time zone). With a sourceRef (e.g. 'booking:<id>') a replay
   * records nothing and answers alreadyRecorded. A completion older than the
   * last one is kept in the history without moving the schedule back.
   */
  async completeEnrollment(
    businessId: string,
    enrollmentId: string,
    dto: CompleteCadenceEnrollmentDto & { source?: 'BOOKING' | 'MANUAL' | 'IMPORT' | 'EXTERNAL'; sourceRef?: string },
    actorUserId?: string,
    now: Date = new Date(),
  ) {
    await this.assertEnabled(businessId);
    const enrollment = await this.findEnrollment(businessId, enrollmentId, actorUserId);
    const rule = await this.findRule(businessId, enrollment.ruleId);
    const tz = await this.timeZoneOf(businessId);
    const completedAt = parseBusinessDate(dto.completedAt, 'completedAt', tz) ?? now;
    if (completedAt.getTime() > now.getTime() + 60_000) {
      throw new BadRequestException('completedAt cannot be in the future');
    }
    const sourceRef = dto.sourceRef ?? null;
    if (sourceRef) {
      const prior = await this.prisma.client.cadenceCompletion.findFirst({
        where: { businessId, enrollmentId: enrollment.id, sourceRef },
      });
      if (prior) return { completion: prior, enrollment, alreadyRecorded: true };
    }

    const movesForward = !enrollment.lastCompletedAt || completedAt.getTime() >= enrollment.lastCompletedAt.getTime();
    const roll = rollForward(
      { lastCompletedAt: enrollment.lastCompletedAt, explicitDueAt: enrollment.explicitDueAt },
      { ...toEngineRule(rule), anchor: rule.anchor as CadenceAnchor },
      completedAt,
      tz,
    );

    try {
      const { completion, updated } = await this.prisma.client.$transaction(async (tx) => {
        const completion = await tx.cadenceCompletion.create({
          data: {
            businessId,
            enrollmentId: enrollment.id,
            completedAt,
            source: dto.source ?? 'MANUAL',
            sourceRef,
            actorUserId: actorUserId ?? null,
          },
        });
        const updated = movesForward
          ? await tx.cadenceEnrollment.update({
              where: { id: enrollment.id },
              data: {
                lastCompletedAt: roll.lastCompletedAt,
                explicitDueAt: roll.explicitDueAt,
                nextDueAt: roll.next?.dueAt ?? null,
                nextDueDate: roll.next?.dueDate ?? null,
              },
            })
          : enrollment;
        return { completion, updated };
      });
      return { completion, enrollment: updated, alreadyRecorded: false };
    } catch (err) {
      if (!sourceRef || !isUniqueViolation(err)) throw err;
      const prior = await this.prisma.client.cadenceCompletion.findFirst({
        where: { businessId, enrollmentId: enrollment.id, sourceRef },
      });
      if (!prior) throw err;
      const current = await this.findEnrollment(businessId, enrollment.id);
      return { completion: prior, enrollment: current, alreadyRecorded: true };
    }
  }

  // ── Queue ─────────────────────────────────────────────────────────────────

  /**
   * Due work, evaluated by the engine in the business time zone: OVERDUE, DUE,
   * UPCOMING (inside each rule's lead window) and, with includeNoDate,
   * never-serviced enrollments as NO_DATE (AC16). Paused enrollments and
   * inactive rules are left out; items naming a contact the actor may not open
   * are left out (AC12).
   */
  async queue(
    businessId: string,
    opts: { windowDays?: number; kind?: CadenceKind; includeNoDate?: boolean; limit?: number },
    actorUserId?: string,
    asOf: Date = new Date(),
  ): Promise<{ asOf: string; timeZone: string; total: number; truncated: boolean; items: CadenceQueueEntry[] }> {
    await this.assertEnabled(businessId);
    const tz = await this.timeZoneOf(businessId);
    const take = Math.min(Math.max(opts.limit ?? QUEUE_MAX, 1), QUEUE_MAX);
    // Prefilter in SQL by the materialised due date; the engine decides urgency.
    // A day of slack covers a due instant late in the local day.
    const horizonDays = (opts.windowDays ?? 365) + 1;
    const horizon = new Date(asOf.getTime() + horizonDays * DAY_MS);
    const dueWhere = opts.includeNoDate
      ? { OR: [{ nextDueAt: { lte: horizon } }, { nextDueAt: null, lastCompletedAt: null, explicitDueAt: null }] }
      : { nextDueAt: { lte: horizon } };

    // Contact visibility is applied to every candidate before anything is
    // counted or paged, so a member gets full pages and a true total.
    const visible: QueueRow[] = [];
    let truncated = false;
    for (let batch = 0; ; batch++) {
      if (batch >= QUEUE_SCAN_BATCHES) {
        truncated = true;
        break;
      }
      const rows = await this.prisma.client.cadenceEnrollment.findMany({
        where: {
          businessId,
          deletedAt: null,
          paused: false,
          rule: { businessId, active: true, deletedAt: null, ...(opts.kind ? { kind: opts.kind } : {}) },
          ...dueWhere,
        },
        include: { rule: true },
        orderBy: [{ nextDueAt: 'asc' }, { id: 'asc' }],
        skip: batch * QUEUE_SCAN_BATCH,
        take: QUEUE_SCAN_BATCH,
      });
      const canOpen = await this.visibleContacts(businessId, actorUserId, rows.map((r) => r.contactId));
      visible.push(...(canOpen ? rows.filter((r) => r.contactId === null || canOpen(r.contactId)) : rows));
      if (rows.length < QUEUE_SCAN_BATCH) break;
    }

    const rules = new Map<string, EngineCadenceRule>();
    const records: CadenceTargetRecord[] = [];
    const byId = new Map<string, QueueRow>();
    for (const row of visible) {
      if (!rules.has(row.ruleId)) rules.set(row.ruleId, toEngineRule(row.rule));
      byId.set(row.id, row);
      records.push({
        recordId: row.id,
        ruleId: row.ruleId,
        subjectType: row.rule.subjectType,
        subjectId: row.contactId ?? row.equipmentId ?? row.externalRef ?? row.id,
        subjectLabel: row.subjectLabel,
        lastCompletedAt: row.lastCompletedAt,
        explicitDueAt: row.explicitDueAt,
      });
    }

    const evaluated = evaluateCadenceSchedule(records, [...rules.values()], asOf, {
      timeZone: tz,
      includeNeverServiced: opts.includeNoDate === true,
    });
    const windowed =
      opts.windowDays === undefined
        ? evaluated
        : evaluated.filter((i) => i.daysUntilDue === null || i.daysUntilDue <= (opts.windowDays as number));

    const items: CadenceQueueEntry[] = windowed.slice(0, take).map((i) => {
      const row = byId.get(i.recordId)!;
      return {
        enrollmentId: row.id,
        ruleId: row.ruleId,
        kind: i.kind,
        label: i.label,
        subjectType: i.subjectType,
        subjectLabel: i.subjectLabel,
        contactId: row.contactId,
        equipmentId: row.equipmentId,
        externalRef: row.externalRef,
        urgency: i.urgency,
        dueAt: i.dueAt,
        dueDate: i.dueDate ?? null,
        daysUntilDue: i.daysUntilDue,
      };
    });
    return { asOf: asOf.toISOString(), timeZone: tz, total: windowed.length, truncated, items };
  }
}
