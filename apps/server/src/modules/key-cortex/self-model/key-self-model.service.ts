import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  computeSelfModelHash,
  diffSelfModelSnapshots,
  hasBlockingEpistemicConflicts,
  reconcileEpistemicClaims,
  selectBitemporalSnapshots,
  verifyIndependentReviewReceipt,
  type AwarenessDimension,
  type CalibrationMetrics,
  type ConstitutionalBindingSummary,
  type EpistemicClaimRecord,
  type FacetAvailability,
  type IndependentReviewReceipt,
  type RuntimeEvidenceContext,
  type SelfModelDiffResult,
  type SelfModelEdgeRecord,
  type SelfModelEntityRecord,
  type SelfModelScope,
  type SelfModelSnapshotRecord,
  type SelfModelStateKind,
} from '@keyflow/shared';
import { PrismaService } from '../../../core/prisma/prisma.service';
import {
  KeySelfModelDiscoveryService,
  type DiscoveryOptions,
} from './key-self-model-discovery.service';
import { ConstitutionalRuntimeProbeService } from './constitutional-runtime-probe.service';

type SnapshotWithChildren = Prisma.KeySelfModelSnapshotGetPayload<{
  include: { entities: true; edges: true; claims: true };
}>;

function toRecord(row: SnapshotWithChildren): SelfModelSnapshotRecord {
  return {
    id: row.id,
    scope: row.scope as SelfModelScope,
    businessId: row.businessId,
    stateKind: row.stateKind as SelfModelStateKind,
    version: row.version,
    commitSha: row.commitSha,
    contentHash: row.contentHash,
    parentHash: row.parentHash,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo ? row.validTo.toISOString() : null,
    recordedAt: row.recordedAt.toISOString(),
    facets: row.facets as unknown as Record<AwarenessDimension, FacetAvailability>,
    unavailableFacets: (row.unavailable as unknown as AwarenessDimension[]) ?? [],
    entities: row.entities.map((e) => ({
      entityKey: e.entityKey,
      entityType: e.entityType as SelfModelEntityRecord['entityType'],
      dimension: e.dimension as AwarenessDimension,
      label: e.label,
      sourcePath: e.sourcePath,
      metadata: (e.metadata as Record<string, unknown>) ?? {},
    })),
    edges: row.edges.map((e) => ({
      fromKey: e.fromKey,
      toKey: e.toKey,
      relationType: e.relationType as SelfModelEdgeRecord['relationType'],
      dimension: e.dimension as AwarenessDimension,
      metadata: (e.metadata as Record<string, unknown>) ?? {},
    })),
    epistemicClaims: row.claims.map((c) => ({
      subjectKey: c.subjectKey,
      predicate: c.predicate,
      truthValue: c.truthValue as EpistemicClaimRecord['truthValue'],
      claimedValue: c.claimedValue,
      confidence: Number(c.confidence),
      provenanceUri: c.provenanceUri,
      provenanceHash: c.provenanceHash,
      observedAt: c.observedAt.toISOString(),
      expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
      conflictSources: (c.conflictSources as string[]) ?? [],
    })),
    calibration: row.calibration as unknown as CalibrationMetrics,
    createdBy: row.createdBy,
    verifiedReceipt: (row.verifiedReceipt as unknown as IndependentReviewReceipt) ?? null,
  };
}

/**
 * Persistent Versioned Bitemporal Self-Model Service (KG-02 / KG-03).
 *
 * Enforces:
 *   - Immutable content-addressed snapshots (HISTORICAL | CURRENT | PROPOSED)
 *   - Atomic CURRENT -> HISTORICAL rollover with validTo closure (RD-022)
 *   - EG-011: Strict PostgreSQL RLS (`withStrictTenantRls`) on TENANT-scoped queries/writes
 *   - GEN-INV-02: Cryptographically verified independent review receipt (HMAC-SHA256)
 *   - GEN-INV-03: Zero unresolved CONFLICT claims before promotion
 */
@Injectable()
export class KeySelfModelService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(KeySelfModelDiscoveryService)
    private readonly discovery: KeySelfModelDiscoveryService,
    @Optional()
    @Inject(ConstitutionalRuntimeProbeService)
    private readonly runtimeProbes?: ConstitutionalRuntimeProbeService,
  ) {}

  private runScopedTx<T>(
    scope: SelfModelScope,
    businessId: string | null,
    fn: (tx: typeof this.prisma.client) => Promise<T>,
  ): Promise<T> {
    if (scope === 'TENANT' && businessId) {
      return this.prisma.withStrictTenantRls(businessId, (tx) => fn(tx as typeof this.prisma.client));
    }
    return this.prisma.client.$transaction((tx) => fn(tx as unknown as typeof this.prisma.client));
  }

  async discoverAndPersist(options: DiscoveryOptions): Promise<{
    snapshot: SelfModelSnapshotRecord;
    constitutionalSummary: ConstitutionalBindingSummary | null;
  }> {
    const { snapshotDraft, constitutionalSummary } = await this.discovery.discover(options);
    const now = new Date();
    const scope = snapshotDraft.scope;
    const businessId = snapshotDraft.businessId;

    const saved = await this.runScopedTx(scope, businessId, async (tx) => {
      const latest = await tx.keySelfModelSnapshot.findFirst({
        where: { scope, businessId },
        orderBy: { version: 'desc' },
      });

      const currentActive = await tx.keySelfModelSnapshot.findFirst({
        where: { scope, businessId, stateKind: 'CURRENT' },
        orderBy: { version: 'desc' },
      });

      if (currentActive) {
        await tx.keySelfModelSnapshot.update({
          where: { id: currentActive.id },
          data: {
            stateKind: 'HISTORICAL',
            validTo: now,
          },
        });
      }

      const nextVersion = (latest?.version ?? 0) + 1;
      const created = await tx.keySelfModelSnapshot.create({
        data: {
          scope,
          businessId,
          stateKind: 'CURRENT',
          version: nextVersion,
          commitSha: snapshotDraft.commitSha,
          contentHash: snapshotDraft.contentHash,
          parentHash: currentActive?.contentHash ?? null,
          validFrom: now,
          validTo: null,
          recordedAt: now,
          facets: snapshotDraft.facets as unknown as Prisma.InputJsonValue,
          unavailable: snapshotDraft.unavailableFacets as unknown as Prisma.InputJsonValue,
          calibration: snapshotDraft.calibration as unknown as Prisma.InputJsonValue,
          summary: {
            entityCount: snapshotDraft.entities.length,
            edgeCount: snapshotDraft.edges.length,
            claimCount: snapshotDraft.epistemicClaims.length,
            conflictCount: snapshotDraft.epistemicClaims.filter((c) => c.truthValue === 'CONFLICT')
              .length,
            constitutionalDrifted: constitutionalSummary?.driftedRuleIds.length ?? null,
          } as Prisma.InputJsonValue,
          createdBy: snapshotDraft.createdBy,
          entities: {
            create: snapshotDraft.entities.map((e) => ({
              businessId,
              entityKey: e.entityKey,
              entityType: e.entityType,
              dimension: e.dimension,
              label: e.label,
              sourcePath: e.sourcePath ?? null,
              metadata: e.metadata as Prisma.InputJsonValue,
            })),
          },
          edges: {
            create: snapshotDraft.edges.map((e) => ({
              businessId,
              fromKey: e.fromKey,
              toKey: e.toKey,
              relationType: e.relationType,
              dimension: e.dimension,
              metadata: e.metadata as Prisma.InputJsonValue,
            })),
          },
          claims: {
            create: snapshotDraft.epistemicClaims.map((c) => ({
              businessId,
              subjectKey: c.subjectKey,
              predicate: c.predicate,
              truthValue: c.truthValue,
              claimedValue: (c.claimedValue ?? null) as Prisma.InputJsonValue,
              confidence: new Prisma.Decimal(c.confidence.toFixed(4)),
              provenanceUri: c.provenanceUri,
              provenanceHash: c.provenanceHash,
              conflictSources: (c.conflictSources ?? []) as Prisma.InputJsonValue,
              observedAt: new Date(c.observedAt),
              expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
            })),
          },
        },
        include: { entities: true, edges: true, claims: true },
      });

      return created;
    });

    return {
      snapshot: toRecord(saved),
      constitutionalSummary,
    };
  }

  /**
   * Records a PROPOSED future system state anchored to the current snapshot
   * without mutating the CURRENT active state.
   */
  async proposeFutureState(params: {
    scope?: SelfModelScope;
    businessId?: string | null;
    commitSha: string;
    createdBy: string;
    addEntities?: SelfModelEntityRecord[];
    addEdges?: SelfModelEdgeRecord[];
    extraClaims?: EpistemicClaimRecord[];
    validFrom?: string;
  }): Promise<SelfModelSnapshotRecord> {
    const scope: SelfModelScope = params.scope ?? 'PLATFORM';
    const businessId = scope === 'TENANT' ? (params.businessId ?? null) : null;
    const now = new Date();
    const nowIso = now.toISOString();

    const current = await this.getCurrent(scope, businessId);
    if (!current) {
      throw new NotFoundException('No CURRENT self-model snapshot exists; run discovery first.');
    }

    const entityMap = new Map(current.entities.map((e) => [e.entityKey, e]));
    for (const ent of params.addEntities ?? []) {
      entityMap.set(ent.entityKey, ent);
    }
    const mergedEntities = Array.from(entityMap.values());
    const mergedEdges = [...current.edges, ...(params.addEdges ?? [])];
    const mergedClaims = reconcileEpistemicClaims(
      [...current.epistemicClaims, ...(params.extraClaims ?? [])],
      nowIso,
    );

    const contentHash = computeSelfModelHash({
      scope,
      businessId,
      commitSha: params.commitSha,
      facets: current.facets,
      entities: mergedEntities,
      edges: mergedEdges,
      epistemicClaims: mergedClaims,
      calibration: current.calibration,
    });

    const latest = await this.prisma.client.keySelfModelSnapshot.findFirst({
      where: { scope, businessId },
      orderBy: { version: 'desc' },
    });
    const nextVersion = (latest?.version ?? current.version) + 1;

    const created = await this.prisma.client.keySelfModelSnapshot.create({
      data: {
        scope,
        businessId,
        stateKind: 'PROPOSED',
        version: nextVersion,
        commitSha: params.commitSha,
        contentHash,
        parentHash: current.contentHash,
        validFrom: params.validFrom ? new Date(params.validFrom) : now,
        validTo: null,
        recordedAt: now,
        facets: current.facets as unknown as Prisma.InputJsonValue,
        unavailable: current.unavailableFacets as unknown as Prisma.InputJsonValue,
        calibration: current.calibration as unknown as Prisma.InputJsonValue,
        summary: {
          entityCount: mergedEntities.length,
          edgeCount: mergedEdges.length,
          claimCount: mergedClaims.length,
          conflictCount: mergedClaims.filter((c) => c.truthValue === 'CONFLICT').length,
        } as Prisma.InputJsonValue,
        createdBy: params.createdBy,
        entities: {
          create: mergedEntities.map((e) => ({
            businessId,
            entityKey: e.entityKey,
            entityType: e.entityType,
            dimension: e.dimension,
            label: e.label,
            sourcePath: e.sourcePath ?? null,
            metadata: e.metadata as Prisma.InputJsonValue,
          })),
        },
        edges: {
          create: mergedEdges.map((e) => ({
            businessId,
            fromKey: e.fromKey,
            toKey: e.toKey,
            relationType: e.relationType,
            dimension: e.dimension,
            metadata: e.metadata as Prisma.InputJsonValue,
          })),
        },
        claims: {
          create: mergedClaims.map((c) => ({
            businessId,
            subjectKey: c.subjectKey,
            predicate: c.predicate,
            truthValue: c.truthValue,
            claimedValue: (c.claimedValue ?? null) as Prisma.InputJsonValue,
            confidence: new Prisma.Decimal(c.confidence.toFixed(4)),
            provenanceUri: c.provenanceUri,
            provenanceHash: c.provenanceHash,
            conflictSources: (c.conflictSources ?? []) as Prisma.InputJsonValue,
            observedAt: new Date(c.observedAt),
            expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
          })),
        },
      },
      include: { entities: true, edges: true, claims: true },
    });

    return toRecord(created);
  }

  /**
   * Fail-closed promotion gate (GEN-INV-02 & GEN-INV-03 & LC-NO-FALSE-GREEN):
   *   1. Rejects missing/self-reviewed/unconfirmed/mismatched IndependentReviewReceipt.
   *   2. When `options.requireSignature` is true (always enforced on HTTP promote) or a
   *      signature is supplied, enforces RFC 2104 HMAC-SHA256 verification and freshness.
   *   3. Rejects promotion if ANY unresolved CONFLICT epistemic claim exists.
   *   4. Atomically archives prior CURRENT -> HISTORICAL and promotes PROPOSED -> CURRENT.
   */
  async promoteVerifiedProposal(
    proposalId: string,
    receipt: IndependentReviewReceipt | null | undefined,
    options?: { requireSignature?: boolean; signingKey?: string },
  ): Promise<SelfModelSnapshotRecord> {
    const row = await this.prisma.client.keySelfModelSnapshot.findUnique({
      where: { id: proposalId },
      include: { entities: true, edges: true, claims: true },
    });
    if (!row) {
      throw new NotFoundException(`Proposed self-model snapshot ${proposalId} not found`);
    }
    if (row.stateKind !== 'PROPOSED') {
      throw new ConflictException(`Snapshot ${proposalId} is ${row.stateKind}, not PROPOSED`);
    }

    const requireSignature = Boolean(options?.requireSignature || receipt?.signature);
    const signingKey = options?.signingKey ?? this.runtimeProbes?.getSigningKey();
    const reviewCheck = verifyIndependentReviewReceipt(
      receipt,
      row.commitSha,
      requireSignature ? { requireSignature: true, signingKey: signingKey ?? '' } : undefined,
    );
    if (!reviewCheck.valid) {
      throw new ForbiddenException({
        code: 'INDEPENDENT_REVIEW_REQUIRED',
        message: `GEN-INV-02: Promotion denied — independent verification failed (${reviewCheck.reasons.join(', ')})`,
        reasons: reviewCheck.reasons,
      });
    }

    const record = toRecord(row);
    if (hasBlockingEpistemicConflicts(record.epistemicClaims)) {
      const conflicts = record.epistemicClaims
        .filter((c) => c.truthValue === 'CONFLICT')
        .map((c) => `${c.subjectKey}::${c.predicate}`);
      throw new ConflictException({
        code: 'EPISTEMIC_CONFLICT_BLOCKS_PROMOTION',
        message: `GEN-INV-03: Promotion denied — unresolved epistemic conflicts (${conflicts.join(', ')})`,
        conflicts,
      });
    }

    const now = new Date();
    const promoted = await this.runScopedTx(
      row.scope as SelfModelScope,
      row.businessId,
      async (tx) => {
        const active = await tx.keySelfModelSnapshot.findFirst({
          where: { scope: row.scope, businessId: row.businessId, stateKind: 'CURRENT' },
          orderBy: { version: 'desc' },
        });
        if (active) {
          await tx.keySelfModelSnapshot.update({
            where: { id: active.id },
            data: { stateKind: 'HISTORICAL', validTo: now },
          });
        }
        return tx.keySelfModelSnapshot.update({
          where: { id: row.id },
          data: {
            stateKind: 'CURRENT',
            validFrom: now,
            validTo: null,
            verifiedReceipt: receipt as unknown as Prisma.InputJsonValue,
          },
          include: { entities: true, edges: true, claims: true },
        });
      },
    );

    return toRecord(promoted);
  }

  async getCurrent(
    scope: SelfModelScope = 'PLATFORM',
    businessId: string | null = null,
  ): Promise<SelfModelSnapshotRecord | null> {
    if (scope === 'TENANT' && businessId) {
      const row = await this.prisma.withStrictTenantRls(businessId, (tx) =>
        (tx as unknown as typeof this.prisma.client).keySelfModelSnapshot.findFirst({
          where: { scope, businessId, stateKind: 'CURRENT' },
          orderBy: { version: 'desc' },
          include: { entities: true, edges: true, claims: true },
        }),
      );
      return row ? toRecord(row) : null;
    }
    const row = await this.prisma.client.keySelfModelSnapshot.findFirst({
      where: { scope, businessId, stateKind: 'CURRENT' },
      orderBy: { version: 'desc' },
      include: { entities: true, edges: true, claims: true },
    });
    return row ? toRecord(row) : null;
  }

  async getHistory(
    scope: SelfModelScope = 'PLATFORM',
    businessId: string | null = null,
    limit = 20,
  ): Promise<Array<Omit<SelfModelSnapshotRecord, 'entities' | 'edges' | 'epistemicClaims'> & { summary: Record<string, unknown> }>> {
    const queryRows = (client: typeof this.prisma.client) =>
      client.keySelfModelSnapshot.findMany({
        where: { scope, businessId },
        orderBy: { version: 'desc' },
        take: Math.min(Math.max(limit, 1), 100),
      });
    const rows =
      scope === 'TENANT' && businessId
        ? await this.prisma.withStrictTenantRls(businessId, (tx) =>
            queryRows(tx as unknown as typeof this.prisma.client),
          )
        : await queryRows(this.prisma.client);
    return rows.map((row) => ({
      id: row.id,
      scope: row.scope as SelfModelScope,
      businessId: row.businessId,
      stateKind: row.stateKind as SelfModelStateKind,
      version: row.version,
      commitSha: row.commitSha,
      contentHash: row.contentHash,
      parentHash: row.parentHash,
      validFrom: row.validFrom.toISOString(),
      validTo: row.validTo ? row.validTo.toISOString() : null,
      recordedAt: row.recordedAt.toISOString(),
      facets: row.facets as unknown as Record<AwarenessDimension, FacetAvailability>,
      unavailableFacets: (row.unavailable as unknown as AwarenessDimension[]) ?? [],
      calibration: row.calibration as unknown as CalibrationMetrics,
      createdBy: row.createdBy,
      verifiedReceipt: (row.verifiedReceipt as unknown as IndependentReviewReceipt) ?? null,
      summary: (row.summary as Record<string, unknown>) ?? {},
    }));
  }

  async queryAsOf(params: {
    scope?: SelfModelScope;
    businessId?: string | null;
    validAt?: string;
    asOfRecordedAt?: string;
    stateKind?: SelfModelStateKind;
  }): Promise<SelfModelSnapshotRecord[]> {
    const scope = params.scope ?? 'PLATFORM';
    const businessId = scope === 'TENANT' ? (params.businessId ?? null) : null;
    const queryRows = (client: typeof this.prisma.client) =>
      client.keySelfModelSnapshot.findMany({
        where: { scope, businessId },
        orderBy: { version: 'desc' },
        take: 100,
        include: { entities: true, edges: true, claims: true },
      });
    const rows =
      scope === 'TENANT' && businessId
        ? await this.prisma.withStrictTenantRls(businessId, (tx) =>
            queryRows(tx as unknown as typeof this.prisma.client),
          )
        : await queryRows(this.prisma.client);
    const records = rows.map(toRecord);
    return selectBitemporalSnapshots(records, {
      validAt: params.validAt,
      asOfRecordedAt: params.asOfRecordedAt,
      stateKind: params.stateKind,
    });
  }

  async diffSnapshots(fromId: string, toId: string): Promise<SelfModelDiffResult> {
    const [fromRow, toRow] = await Promise.all([
      this.prisma.client.keySelfModelSnapshot.findUnique({
        where: { id: fromId },
        include: { entities: true, edges: true, claims: true },
      }),
      this.prisma.client.keySelfModelSnapshot.findUnique({
        where: { id: toId },
        include: { entities: true, edges: true, claims: true },
      }),
    ]);
    if (!fromRow) throw new NotFoundException(`Snapshot ${fromId} not found`);
    if (!toRow) throw new NotFoundException(`Snapshot ${toId} not found`);
    return diffSelfModelSnapshots(toRecord(fromRow), toRecord(toRow));
  }

  getConstitutionalMatrix(options?: {
    commitSha?: string;
    deployedCommitSha?: string | null;
    ciVerdictCommitSha?: string | null;
    ciGreen?: boolean;
    runtimeProbes?: RuntimeEvidenceContext['runtimeProbes'];
  }): ConstitutionalBindingSummary {
    return this.discovery.discoverConstitutionalMatrix(options);
  }
}
