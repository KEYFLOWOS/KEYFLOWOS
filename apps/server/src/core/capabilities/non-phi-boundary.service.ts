import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  scanForPhiViolation,
  scanFieldDefinitionForPhi,
  sanitiseViolations,
  getNonPhiSurface,
  getIndustryArchetypePack,
  PHI_VIOLATION_KIND_LABELS,
  type FieldDefinitionDescriptor,
  type NonPhiSurface,
  type PhiViolationKind,
  type SanitisedPhiViolation,
  type WorkspaceComplianceMode,
  type NonPhiCheckResult,
} from '@keyflow/shared';
import { PrismaService } from '../prisma/prisma.service';
import { getCurrentUserId } from '../tenant/tenant-context';

interface BusinessComplianceLookup {
  business?: {
    findUnique?: (args: {
      where: { id: string };
      select: { archetype: true; complianceData: true };
    }) => Promise<{ archetype?: string | null; complianceData?: unknown } | null>;
  };
}

const NON_PHI_ARCHETYPE_KEYWORDS = new Set<string>([
  'clinic',
  'medical_distribution',
  'audiology_practice_non_phi',
  'clinic_operations_non_phi',
  'professional_association',
]);

/** Who attempted a write the boundary refused (ComplianceBoundaryEvent.actorKind). */
export type NonPhiActorKind = 'member' | 'public' | 'key_ai' | 'system';

/**
 * Where the resolved mode came from. `keyword` (the archetype keyword fallback) stays
 * until migration M2 has run and the owner has chosen for each business (Q3=A).
 */
export type ComplianceModeSource = 'explicit' | 'pack' | 'keyword' | 'default' | 'fail_closed';

export interface ResolvedComplianceMode {
  mode: WorkspaceComplianceMode;
  resolvedFrom: ComplianceModeSource;
}

export interface NonPhiEnforceInput {
  businessId: string;
  /** A NON_PHI_SURFACES registry id; an unregistered id is refused as a programming error. */
  surface: string;
  payload: unknown;
  actor?: { kind: NonPhiActorKind; userId?: string | null };
  /** The record the refused write would have created or changed (reference only). */
  entity?: { type: string; id?: string | null };
  /** `fieldDefinition` checks a field definition (name/label/description/options) instead of a value payload. */
  check?: 'payload' | 'fieldDefinition';
  /** Client used to resolve the mode (e.g. the caller's own client); defaults to PrismaService.client. */
  modeClient?: unknown;
  requestId?: string | null;
}

export interface NonPhiStatus {
  mode: WorkspaceComplianceMode;
  resolvedFrom: ComplianceModeSource;
  /** When the current mode was set; null for businesses activated before modeChangedAt was recorded. */
  since: string | null;
  /** Who set it; null before records began. */
  changedBy: string | null;
}

export const NON_PHI_REFUSED_EVENT = 'compliance.non_phi.refused';

/**
 * AC17: REFUSED rows kept per business per UTC day. A spec choice of packet E1 r2 (not an
 * owner decision) and tunable here; beyond it the guard still refuses, and one aggregate
 * REFUSED row per surface per day counts the overflow in counts.overCap.
 */
export const NON_PHI_DAILY_REFUSAL_CAP = 1000;

export interface NonPhiRefusedEventPayload {
  businessId: string;
  eventId: string | null;
  surface: string;
  kinds: PhiViolationKind[];
  actorKind: NonPhiActorKind;
}

export const NON_PHI_EVENTS_PAGE_SIZE = 50;

export interface NonPhiEventRow {
  id: string;
  kind: string;
  surface: string | null;
  surfaceLabel: string | null;
  entityType: string | null;
  actorKind: string;
  actorUserId: string | null;
  actorName: string | null;
  violationKinds: string[];
  kindLabels: string[];
  violationPaths: string[];
  modeFrom: string | null;
  modeTo: string | null;
  resolvedFrom: string | null;
  counts: unknown;
  createdAt: string;
}

function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function defaultActorKind(surface: NonPhiSurface, userId: string | null): NonPhiActorKind {
  if (surface.inbound === 'public' || surface.inbound === 'channel') return 'public';
  if (surface.inbound === 'ai') return 'key_ai';
  return userId ? 'member' : 'system';
}

function kindList(violations: SanitisedPhiViolation[]): PhiViolationKind[] {
  return [...new Set(violations.map((v) => v.kind))];
}

/**
 * Reusable runtime Non-PHI compliance boundary guard (LC-D57c / D-388).
 *
 * Enforces fail-closed rejection of clinical PHI fields/markers on workspaces
 * operating under `NON_PHI_PRACTICE` mode (e.g., audiology practices, non-PHI
 * clinic front offices, medical equipment distribution, and professional
 * medical associations).
 *
 * E1: `enforce` is the single entry for every person-linked write in
 * NON_PHI_SURFACES. A refusal is recorded as one ComplianceBoundaryEvent
 * (outside the caller's transaction, so it survives the refused write), announced
 * on `compliance.non_phi.refused` and answered with a 422 whose body carries only
 * kinds, plain-words labels and sanitised paths: never the matched text, a field
 * value or a caller-supplied key. The raw scan result never leaves this service.
 */
@Injectable()
export class NonPhiBoundaryService {
  private readonly logger = new Logger(NonPhiBoundaryService.name);

  constructor(
    // Optional in TypeScript so the pure helpers (resolveComplianceMode, inspect) keep working when
    // the service is built by hand, as the engine specs do; enforce() then refuses without a record.
    // Under Nest both resolve: PrismaModule and EventBusModule are global.
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
    @Inject(EventEmitter2) private readonly events?: EventEmitter2,
  ) {}

  resolveComplianceMode(
    archetypePackId?: string | null,
    explicitMode?: WorkspaceComplianceMode | null,
  ): WorkspaceComplianceMode {
    return this.resolveComplianceModeWithSource(archetypePackId, explicitMode).mode;
  }

  resolveComplianceModeWithSource(
    archetypePackId?: string | null,
    explicitMode?: WorkspaceComplianceMode | null,
  ): ResolvedComplianceMode {
    if (explicitMode === 'NON_PHI_PRACTICE') {
      return { mode: 'NON_PHI_PRACTICE', resolvedFrom: 'explicit' };
    }
    if (archetypePackId) {
      const normalized = archetypePackId.trim().toLowerCase();
      const pack = getIndustryArchetypePack(normalized);
      if (pack?.complianceMode === 'NON_PHI_PRACTICE') {
        return { mode: 'NON_PHI_PRACTICE', resolvedFrom: 'pack' };
      }
      if (NON_PHI_ARCHETYPE_KEYWORDS.has(normalized)) {
        return { mode: 'NON_PHI_PRACTICE', resolvedFrom: 'keyword' };
      }
      if (pack) return { mode: pack.complianceMode, resolvedFrom: 'pack' };
    }
    if (explicitMode === 'STANDARD') {
      return { mode: 'STANDARD', resolvedFrom: 'explicit' };
    }
    return { mode: 'STANDARD', resolvedFrom: 'default' };
  }

  /**
   * Resolve a business's active compliance mode directly from `Business.complianceData`
   * and `Business.archetype` without requiring any schema migration.
   *
   * U06 (Defect D-01): Fails CLOSED to `NON_PHI_PRACTICE` whenever tenant context,
   * lookup client, business row, or database resolution fails — never silently
   * downgrades a restricted workspace to `STANDARD`.
   */
  async resolveBusinessComplianceMode(
    prismaClient: unknown,
    businessId: string,
  ): Promise<WorkspaceComplianceMode> {
    try {
      return (await this.resolveBusinessComplianceState(prismaClient, businessId)).mode;
    } catch (err: unknown) {
      // resolveBusinessComplianceState already fails closed; kept so no path can fall back to STANDARD.
      this.logger.warn(
        `[non-phi-guard] Business compliance resolution failed for ${businessId} (failing CLOSED to NON_PHI_PRACTICE): ${err instanceof Error ? err.message : String(err)}`,
      );
      return 'NON_PHI_PRACTICE';
    }
  }

  private async resolveBusinessComplianceState(
    prismaClient: unknown,
    businessId: string,
  ): Promise<ResolvedComplianceMode & { meta: Record<string, unknown> | null }> {
    const failClosed: ResolvedComplianceMode & { meta: null } = {
      mode: 'NON_PHI_PRACTICE',
      resolvedFrom: 'fail_closed',
      meta: null,
    };
    const client = prismaClient as BusinessComplianceLookup | null | undefined;
    if (!businessId || typeof client?.business?.findUnique !== 'function') {
      return failClosed;
    }
    try {
      const row = await client.business.findUnique({
        where: { id: businessId },
        select: { archetype: true, complianceData: true },
      });
      if (!row) return failClosed;
      const meta = asRecord(row.complianceData);
      const explicit =
        meta?.complianceMode === 'NON_PHI_PRACTICE' || meta?.complianceMode === 'STANDARD'
          ? (meta.complianceMode as WorkspaceComplianceMode)
          : null;
      const packId =
        typeof meta?.archetypePackId === 'string'
          ? meta.archetypePackId
          : (row.archetype ?? null);
      return { ...this.resolveComplianceModeWithSource(packId, explicit), meta };
    } catch (err: unknown) {
      this.logger.warn(
        `[non-phi-guard] Business compliance lookup failed for ${businessId} (failing CLOSED to NON_PHI_PRACTICE): ${err instanceof Error ? err.message : String(err)}`,
      );
      return failClosed;
    }
  }

  /**
   * GET non-phi/status (AC16): the boundary's state with no data about people.
   * `since` is complianceData.modeChangedAt, else activatedAt, else null; `changedBy` is
   * complianceData.modeChangedBy, else null (businesses activated before this build).
   */
  async getStatus(businessId: string): Promise<NonPhiStatus> {
    const state = await this.resolveBusinessComplianceState(this.prisma?.client, businessId);
    const meta = state.meta;
    const since =
      typeof meta?.modeChangedAt === 'string'
        ? meta.modeChangedAt
        : typeof meta?.activatedAt === 'string'
          ? meta.activatedAt
          : null;
    const changedBy = typeof meta?.modeChangedBy === 'string' ? meta.modeChangedBy : null;
    return { mode: state.mode, resolvedFrom: state.resolvedFrom, since, changedBy };
  }

  /**
   * GET non-phi/events (owner only; the caller checks ownership): the business's boundary
   * events, newest first, cursor-paged by id. Rows carry kinds, sanitised paths and counts,
   * never clinical text; the actor's display name is joined for the owner's table.
   */
  async listEvents(
    businessId: string,
    opts: { kind?: 'REFUSED' | 'MODE_CHANGED' | 'BACKSCAN_RUN'; cursor?: string; limit?: number } = {},
  ): Promise<{ items: NonPhiEventRow[]; nextCursor: string | null }> {
    if (!this.prisma) return { items: [], nextCursor: null };
    const take = Math.min(Math.max(Math.trunc(opts.limit ?? NON_PHI_EVENTS_PAGE_SIZE), 1), 100);
    // FU-L-006 keyset paging (owner ruling 2026-12-22): the cursor carries the last row's
    // (createdAt, id), and the next page starts strictly after it, so a page never ends early
    // because the boundary row went away (Prisma's cursor+skip:1 answers [] then).
    const after = opts.cursor ? decodeNonPhiEventsCursor(opts.cursor) : null;
    const rows = await this.prisma.client.complianceBoundaryEvent.findMany({
      where: {
        businessId,
        ...(opts.kind ? { kind: opts.kind } : {}),
        ...(after
          ? {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: {
        id: true,
        kind: true,
        surface: true,
        entityType: true,
        actorKind: true,
        actorUserId: true,
        violationKinds: true,
        violationPaths: true,
        modeFrom: true,
        modeTo: true,
        resolvedFrom: true,
        counts: true,
        createdAt: true,
      },
    });
    const page = rows.slice(0, take);
    const userIds = [...new Set(page.map((r) => r.actorUserId).filter((id): id is string => !!id))];
    const users =
      userIds.length > 0
        ? await this.prisma.client.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true, firstName: true, lastName: true },
          })
        : [];
    const names = new Map(
      users.map((u) => [u.id, u.name ?? ([u.firstName, u.lastName].filter(Boolean).join(' ') || null)]),
    );
    return {
      items: page.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        surfaceLabel: r.surface ? (getNonPhiSurface(r.surface)?.label ?? r.surface) : null,
        kindLabels: r.violationKinds
          .filter((k): k is PhiViolationKind => k in PHI_VIOLATION_KIND_LABELS)
          .map((k) => PHI_VIOLATION_KIND_LABELS[k]),
        actorName: r.actorUserId ? (names.get(r.actorUserId) ?? null) : null,
      })),
      nextCursor: rows.length > take && page.length > 0 ? encodeNonPhiEventsCursor(page[page.length - 1]) : null,
    };
  }

  /** Dry-run scan (non-phi/check and KEY's cap_non_phi_check); persists nothing. */
  inspect(payload: unknown, mode: WorkspaceComplianceMode): NonPhiCheckResult {
    return scanForPhiViolation(payload, mode);
  }

  /**
   * The single enforcement entry for NON_PHI_SURFACES (E1). Resolves the business's mode
   * (fail closed), scans, and on violation records one REFUSED ComplianceBoundaryEvent,
   * emits `compliance.non_phi.refused` and throws a sanitised 422. Call it before the
   * surface writes anything. Returns the resolved mode when the write may proceed.
   */
  async enforce(input: NonPhiEnforceInput): Promise<WorkspaceComplianceMode> {
    const surface = getNonPhiSurface(input.surface);
    if (!surface) {
      // A call site naming no registry id is a programming error: refuse rather than write unchecked.
      this.logger.error('[non-phi-guard] enforce() called with an unregistered surface id');
      throw new InternalServerErrorException('Non-PHI boundary surface is not registered');
    }
    const { mode } = await this.resolveBusinessComplianceState(
      input.modeClient ?? this.prisma?.client,
      input.businessId,
    );
    if (mode !== 'NON_PHI_PRACTICE') return mode;

    const result =
      input.check === 'fieldDefinition'
        ? scanFieldDefinitionForPhi((asRecord(input.payload) ?? {}) as FieldDefinitionDescriptor, mode)
        : scanForPhiViolation(input.payload, mode);
    if (result.allowed) return mode;

    const violations = sanitiseViolations(result, surface);
    const kinds = kindList(violations);
    const userId = input.actor ? (input.actor.userId ?? null) : (getCurrentUserId() ?? null);
    const actorKind = input.actor?.kind ?? defaultActorKind(surface, userId);

    const eventId = await this.recordRefusal({
      businessId: input.businessId,
      surface: surface.id,
      entity: input.entity ?? null,
      actorKind,
      actorUserId: actorKind === 'member' || actorKind === 'key_ai' ? userId : null,
      kinds,
      // One entry per refused location: two kinds found in one field record that field once.
      paths: [...new Set(violations.map((v) => v.path))],
      requestId: input.requestId ?? null,
    });
    // Kinds and counts only: no matched text, value or caller key reaches the log.
    this.logger.warn(
      `[non-phi-guard] Refused clinical/PHI payload biz=${input.businessId} surface=${surface.id} actorKind=${actorKind} kinds=${kinds.join('|')} violations=${violations.length}`,
    );
    const event: NonPhiRefusedEventPayload = {
      businessId: input.businessId,
      eventId,
      surface: surface.id,
      kinds,
      actorKind,
    };
    try {
      this.events?.emit(NON_PHI_REFUSED_EVENT, event);
    } catch (err: unknown) {
      this.logger.warn(`[non-phi-guard] refused-event listener failed: ${err instanceof Error ? err.name : 'error'}`);
    }
    throw this.refusal(violations, surface, actorKind);
  }

  /**
   * Kept as a thin synchronous wrapper while callers move to enforce(); it records nothing.
   * Its 422 body is sanitised like enforce()'s (no matched text, no caller-supplied key).
   */
  assertPayloadAllowed(
    payload: unknown,
    mode: WorkspaceComplianceMode,
    context?: { businessId?: string; surface?: string },
  ): void {
    const result = scanForPhiViolation(payload, mode);
    if (!result.allowed) {
      const surface = context?.surface ? getNonPhiSurface(context.surface) : null;
      const violations = sanitiseViolations(result, surface);
      this.logger.warn(
        `[non-phi-guard] Refused clinical/PHI payload for biz=${context?.businessId ?? 'unknown'} surface=${context?.surface ?? 'unknown'} violations=${result.violations.length}`,
      );
      throw this.refusal(violations, surface, 'member');
    }
  }

  private refusal(
    violations: SanitisedPhiViolation[],
    surface: NonPhiSurface | null,
    actorKind: NonPhiActorKind,
  ): UnprocessableEntityException {
    const kinds = kindList(violations);
    const labels = kinds.map((k) => PHI_VIOLATION_KIND_LABELS[k]);
    const what = labels.length > 0 ? labels.join(', ') : 'clinical details';
    const message =
      actorKind === 'public'
        ? `Please remove medical details (${what}) before sending. This business does not keep medical information.`
        : `This workspace does not store clinical details. Remove ${what} and save again.`;
    return new UnprocessableEntityException({
      statusCode: 422,
      code: 'NON_PHI_BOUNDARY_VIOLATION',
      message,
      surface: surface?.id ?? null,
      kinds,
      labels,
      paths: violations.map((v) => v.path),
      violations,
    });
  }

  /**
   * Writes the REFUSED row outside any caller transaction (the business write never
   * happens, the record stays). Under the daily cap (AC17) one row per refusal; above it,
   * one aggregate row per surface per UTC day whose counts.overCap is incremented.
   * Aggregate rows are the REFUSED rows with no violation paths (every per-refusal row has
   * at least one). A failure to record is logged and never turns the refusal into a write.
   * Returns the row id, or null.
   */
  private async recordRefusal(row: {
    businessId: string;
    surface: string;
    entity: { type: string; id?: string | null } | null;
    actorKind: NonPhiActorKind;
    actorUserId: string | null;
    kinds: PhiViolationKind[];
    paths: string[];
    requestId: string | null;
  }): Promise<string | null> {
    if (!this.prisma) return null;
    try {
      const db = this.prisma.client;
      const dayStart = utcDayStart(new Date());
      const keptToday = await db.complianceBoundaryEvent.count({
        where: {
          businessId: row.businessId,
          kind: 'REFUSED',
          createdAt: { gte: dayStart },
          violationPaths: { isEmpty: false },
        },
      });
      if (keptToday < NON_PHI_DAILY_REFUSAL_CAP) {
        const created = await db.complianceBoundaryEvent.create({
          data: {
            businessId: row.businessId,
            kind: 'REFUSED',
            surface: row.surface,
            entityType: row.entity?.type ?? null,
            entityId: row.entity?.id ?? null,
            actorKind: row.actorKind,
            actorUserId: row.actorUserId,
            violationKinds: row.kinds,
            violationPaths: row.paths.length > 0 ? row.paths : ['$'],
            requestId: row.requestId,
          },
          select: { id: true },
        });
        return created.id;
      }
      const aggregate = await db.complianceBoundaryEvent.findFirst({
        where: {
          businessId: row.businessId,
          kind: 'REFUSED',
          surface: row.surface,
          createdAt: { gte: dayStart },
          violationPaths: { isEmpty: true },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, counts: true, violationKinds: true },
      });
      if (aggregate) {
        const prev = Number(asRecord(aggregate.counts)?.overCap ?? 0);
        const updated = await db.complianceBoundaryEvent.update({
          where: { id: aggregate.id },
          data: {
            counts: { overCap: (Number.isFinite(prev) ? prev : 0) + 1 },
            violationKinds: [...new Set([...aggregate.violationKinds, ...row.kinds])],
          },
          select: { id: true },
        });
        return updated.id;
      }
      const created = await db.complianceBoundaryEvent.create({
        data: {
          businessId: row.businessId,
          kind: 'REFUSED',
          surface: row.surface,
          actorKind: row.actorKind,
          violationKinds: row.kinds,
          violationPaths: [],
          counts: { overCap: 1 },
        },
        select: { id: true },
      });
      return created.id;
    } catch (err: unknown) {
      this.logger.warn(
        `[non-phi-guard] Could not record refusal for biz=${row.businessId} surface=${row.surface}: ${err instanceof Error ? err.name : 'error'}`,
      );
      return null;
    }
  }
}

/**
 * The events list's opaque keyset cursor: base64url of `<createdAt ms>:<id>` of the last row
 * on the page. Exported for the spec.
 */
export function encodeNonPhiEventsCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(`${row.createdAt.getTime()}:${row.id}`, 'utf8').toString('base64url');
}

/** Decodes encodeNonPhiEventsCursor's cursor; anything else is a 400, never a silent first page. */
export function decodeNonPhiEventsCursor(cursor: string): { createdAt: Date; id: string } {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const m = /^(\d{1,15}):([A-Za-z0-9_-]{1,64})$/.exec(raw);
  if (!m) throw new BadRequestException('cursor is not a valid events cursor');
  return { createdAt: new Date(Number(m[1])), id: m[2] };
}
