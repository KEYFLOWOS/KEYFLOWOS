import { Inject, Injectable } from '@nestjs/common';
import {
  allocateLotsFefo,
  evaluateCadenceSchedule,
  evaluateMembershipStanding,
  scanLotExpiryAlerts,
  summarizeContinuingEducation,
  type AssociationMemberRecord,
  type CadenceActionItem,
  type CadenceRule,
  type CadenceTargetRecord,
  type ContinuingEdRecord,
  type FefoAllocationResult,
  type InventoryLotRecord,
  type LotExpiryAlert,
  type SplitPayerRule,
  type StaffCredentialRecord,
  type UomConversionRule,
  type WorkspaceComplianceMode,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

export interface WorkspaceSiteAssetRecord {
  assetId: string;
  label: string;
  model?: string;
  serialNumber: string;
  siteLocation?: string;
  contactId?: string;
  warrantyExpiresAt?: string | null;
  nextCalibrationAt?: string | null;
  nextPmAt?: string | null;
}

export interface WorkspaceCommissionDefaults {
  deductionMinor: number;
  flatRateBps: number;
}

export interface WorkspaceCapabilityState {
  inventoryLots: InventoryLotRecord[];
  uomRules: UomConversionRule[];
  cadenceRules: CadenceRule[];
  cadenceRecords: CadenceTargetRecord[];
  staffCredentials: StaffCredentialRecord[];
  commissionDefaults: WorkspaceCommissionDefaults;
  splitPayerRules: SplitPayerRule[];
  associationMembers: AssociationMemberRecord[];
  continuingEdRecords: ContinuingEdRecord[];
  siteAssets: WorkspaceSiteAssetRecord[];
  updatedAt: string | null;
}

export interface WorkspaceCapabilityDashboardSummary {
  asOf: string;
  complianceMode: WorkspaceComplianceMode;
  expiryAlerts: LotExpiryAlert[];
  cadenceActions: CadenceActionItem[];
  expiringCredentialsCount: number;
  lapsedMembershipsCount: number;
  trackedAssetsCount: number;
  trackedLotsCount: number;
}

const EMPTY_STATE: WorkspaceCapabilityState = {
  inventoryLots: [],
  uomRules: [
    { fromUnit: 'CASE', toUnit: 'BOX', factor: 12 },
    { fromUnit: 'BOX', toUnit: 'EACH', factor: 24 },
  ],
  cadenceRules: [],
  cadenceRecords: [],
  staffCredentials: [],
  commissionDefaults: { deductionMinor: 0, flatRateBps: 4500 },
  splitPayerRules: [],
  associationMembers: [],
  continuingEdRecords: [],
  siteAssets: [],
  updatedAt: null,
};

function asPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray<T>(value: unknown, fallback: T[]): T[] {
  return Array.isArray(value) ? (value as T[]) : [...fallback];
}

/**
 * Persistent Multi-Tenant Workspace Capability Store (LC-D57 Stage 2D / D-388).
 *
 * Stores and mutates operational capability state (FEFO lots, UOM rules, recall/PM
 * cadences, staff credentials, split-payer & commission rules, association dues/CE,
 * and multi-site customer equipment/serial assets) atomically inside
 * `Business.complianceData.capabilityState` with zero schema migrations and strict
 * `NonPhiBoundaryService` fail-closed enforcement on every write.
 */
@Injectable()
export class WorkspaceCapabilityStoreService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NonPhiBoundaryService) private readonly nonPhiBoundary: NonPhiBoundaryService,
  ) {}

  private normalizeState(raw: unknown): WorkspaceCapabilityState {
    const obj = asPlainObject(raw);
    const comm = asPlainObject(obj.commissionDefaults);
    return {
      inventoryLots: asArray<InventoryLotRecord>(obj.inventoryLots, EMPTY_STATE.inventoryLots),
      uomRules: asArray<UomConversionRule>(obj.uomRules, EMPTY_STATE.uomRules),
      cadenceRules: asArray<CadenceRule>(obj.cadenceRules, EMPTY_STATE.cadenceRules),
      cadenceRecords: asArray<CadenceTargetRecord>(obj.cadenceRecords, EMPTY_STATE.cadenceRecords),
      staffCredentials: asArray<StaffCredentialRecord>(
        obj.staffCredentials,
        EMPTY_STATE.staffCredentials,
      ),
      commissionDefaults: {
        deductionMinor:
          typeof comm.deductionMinor === 'number' && Number.isFinite(comm.deductionMinor)
            ? Math.max(0, Math.trunc(comm.deductionMinor))
            : EMPTY_STATE.commissionDefaults.deductionMinor,
        flatRateBps:
          typeof comm.flatRateBps === 'number' && Number.isFinite(comm.flatRateBps)
            ? Math.max(0, Math.min(10_000, Math.trunc(comm.flatRateBps)))
            : EMPTY_STATE.commissionDefaults.flatRateBps,
      },
      splitPayerRules: asArray<SplitPayerRule>(obj.splitPayerRules, EMPTY_STATE.splitPayerRules),
      associationMembers: asArray<AssociationMemberRecord>(
        obj.associationMembers,
        EMPTY_STATE.associationMembers,
      ),
      continuingEdRecords: asArray<ContinuingEdRecord>(
        obj.continuingEdRecords,
        EMPTY_STATE.continuingEdRecords,
      ),
      siteAssets: asArray<WorkspaceSiteAssetRecord>(obj.siteAssets, EMPTY_STATE.siteAssets),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : null,
    };
  }

  async getState(businessId: string): Promise<{
    businessId: string;
    complianceMode: WorkspaceComplianceMode;
    state: WorkspaceCapabilityState;
  }> {
    const complianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      businessId,
    );
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { complianceData: true },
    });
    const meta = asPlainObject(biz?.complianceData);
    return {
      businessId,
      complianceMode,
      state: this.normalizeState(meta.capabilityState),
    };
  }

  async patchState(
    businessId: string,
    patch: Partial<Omit<WorkspaceCapabilityState, 'updatedAt'>>,
    surface: string,
  ): Promise<{
    businessId: string;
    complianceMode: WorkspaceComplianceMode;
    state: WorkspaceCapabilityState;
  }> {
    const complianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(
      this.prisma.client,
      businessId,
    );
    if (complianceMode === 'NON_PHI_PRACTICE') {
      this.nonPhiBoundary.assertPayloadAllowed(patch, complianceMode, {
        businessId,
        surface,
      });
    }

    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { complianceData: true },
    });
    const prevMeta = asPlainObject(biz?.complianceData);
    const current = this.normalizeState(prevMeta.capabilityState);
    const nextState: WorkspaceCapabilityState = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        complianceData: {
          ...prevMeta,
          capabilityState: nextState,
        } as never,
      },
    });

    return { businessId, complianceMode, state: nextState };
  }

  private readonly fefoLocks = new Map<string, Promise<unknown>>();

  private runSerializedForBusiness<T>(businessId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.fefoLocks.get(businessId) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.then(
      () => {
        if (this.fefoLocks.get(businessId) === cleanup) {
          this.fefoLocks.delete(businessId);
        }
      },
      () => {
        if (this.fefoLocks.get(businessId) === cleanup) {
          this.fefoLocks.delete(businessId);
        }
      },
    );
    this.fefoLocks.set(businessId, cleanup);
    return next;
  }

  /**
   * U04 (Defect D-02): Atomically allocate and consume stock from persisted workspace
   * inventory lots in strict FEFO order inside a serialized transaction guarded by
   * PostgreSQL `pg_advisory_xact_lock` (and per-tenant in-process queue) so concurrent
   * allocations never double-allocate or drive balances negative.
   */
  async consumeLotsFefo(
    businessId: string,
    sku: string,
    requestedQty: number,
    asOf: Date = new Date(),
  ): Promise<{
    allocation: FefoAllocationResult;
    expiryAlerts: LotExpiryAlert[];
    updatedLots: InventoryLotRecord[];
  }> {
    if (!Number.isFinite(requestedQty) || requestedQty < 0) {
      throw new Error('consumeLotsFefo: requestedQty must be a finite non-negative number');
    }

    return this.runSerializedForBusiness(businessId, async () => {
      const executeWithinClient = async (db: {
        $executeRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
        business: {
          findUnique: typeof this.prisma.client.business.findUnique;
          update: typeof this.prisma.client.business.update;
        };
      }) => {
        if (typeof db.$executeRaw === 'function') {
          const lockKey = `keyflow:fefo:${businessId}`;
          await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        }

        const complianceMode = await this.nonPhiBoundary.resolveBusinessComplianceMode(db, businessId);
        const biz = await db.business.findUnique({
          where: { id: businessId },
          select: { complianceData: true },
        });
        const prevMeta = asPlainObject(biz?.complianceData);
        const state = this.normalizeState(prevMeta.capabilityState);

        const allocation = allocateLotsFefo(state.inventoryLots, sku, requestedQty, asOf);
        const deductedByLot = new Map<string, number>();
        for (const line of allocation.allocations) {
          deductedByLot.set(line.lotId, (deductedByLot.get(line.lotId) ?? 0) + line.quantityAllocated);
        }

        const updatedLots = state.inventoryLots.map((lot) => {
          const used = deductedByLot.get(lot.lotId) ?? 0;
          if (used <= 0) return lot;
          const remaining = lot.quantityAvailable - used;
          if (remaining < 0) {
            throw new Error(`FEFO conservation violation on lot ${lot.lotId}: remaining ${remaining} < 0`);
          }
          return {
            ...lot,
            quantityAvailable: remaining,
          };
        });

        if (allocation.allocatedQty > 0) {
          const patch = { inventoryLots: updatedLots };
          if (complianceMode === 'NON_PHI_PRACTICE') {
            this.nonPhiBoundary.assertPayloadAllowed(patch, complianceMode, {
              businessId,
              surface: 'reusable_capabilities.consume_fefo',
            });
          }
          const nextState: WorkspaceCapabilityState = {
            ...state,
            ...patch,
            updatedAt: new Date().toISOString(),
          };
          await db.business.update({
            where: { id: businessId },
            data: {
              complianceData: {
                ...prevMeta,
                capabilityState: nextState,
              } as never,
            },
          });
        }

        const expiryAlerts = scanLotExpiryAlerts(updatedLots, asOf, {
          warningDays: 60,
          criticalDays: 14,
        });
        return { allocation, expiryAlerts, updatedLots };
      };

      const prismaWithTx = this.prisma.client as unknown as {
        $transaction?: <R>(
          fn: (tx: {
            $executeRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
            business: {
              findUnique: typeof this.prisma.client.business.findUnique;
              update: typeof this.prisma.client.business.update;
            };
          }) => Promise<R>,
        ) => Promise<R>;
        business: {
          findUnique: typeof this.prisma.client.business.findUnique;
          update: typeof this.prisma.client.business.update;
        };
      };

      if (typeof prismaWithTx.$transaction === 'function') {
        return prismaWithTx.$transaction((tx) => executeWithinClient(tx));
      }
      return executeWithinClient(prismaWithTx);
    });
  }

  /**
   * Synthesize asset warranty / calibration / PM dates into cadence actions alongside
   * explicit workspace cadence rules and compute live operational counts.
   */
  async getDashboardSummary(
    businessId: string,
    asOf: Date = new Date(),
  ): Promise<{
    businessId: string;
    state: WorkspaceCapabilityState;
    summary: WorkspaceCapabilityDashboardSummary;
  }> {
    const { complianceMode, state } = await this.getState(businessId);

    const syntheticRules: CadenceRule[] = [
      {
        ruleId: '__asset_warranty',
        kind: 'WARRANTY_EXPIRY',
        label: 'Asset Warranty Expiry',
        intervalDays: 0,
        leadNoticeDays: 45,
        overdueGraceDays: 1,
      },
      {
        ruleId: '__asset_calibration',
        kind: 'CALIBRATION',
        label: 'Equipment Calibration Due',
        intervalDays: 0,
        leadNoticeDays: 30,
        overdueGraceDays: 1,
      },
      {
        ruleId: '__asset_pm',
        kind: 'PREVENTIVE_MAINTENANCE',
        label: 'Equipment Preventive Maintenance',
        intervalDays: 0,
        leadNoticeDays: 21,
        overdueGraceDays: 1,
      },
    ];

    const syntheticRecords: CadenceTargetRecord[] = [];
    for (const asset of state.siteAssets) {
      const title = asset.siteLocation
        ? `${asset.label} (${asset.serialNumber} · ${asset.siteLocation})`
        : `${asset.label} (${asset.serialNumber})`;
      if (asset.warrantyExpiresAt) {
        syntheticRecords.push({
          recordId: `asset-w-${asset.assetId}`,
          ruleId: '__asset_warranty',
          subjectType: 'asset',
          subjectId: asset.assetId,
          subjectLabel: title,
          explicitDueAt: asset.warrantyExpiresAt,
        });
      }
      if (asset.nextCalibrationAt) {
        syntheticRecords.push({
          recordId: `asset-c-${asset.assetId}`,
          ruleId: '__asset_calibration',
          subjectType: 'asset',
          subjectId: asset.assetId,
          subjectLabel: title,
          explicitDueAt: asset.nextCalibrationAt,
        });
      }
      if (asset.nextPmAt) {
        syntheticRecords.push({
          recordId: `asset-pm-${asset.assetId}`,
          ruleId: '__asset_pm',
          subjectType: 'asset',
          subjectId: asset.assetId,
          subjectLabel: title,
          explicitDueAt: asset.nextPmAt,
        });
      }
    }

    const cadenceActions = evaluateCadenceSchedule(
      [...state.cadenceRecords, ...syntheticRecords],
      [...state.cadenceRules, ...syntheticRules],
      asOf,
    );
    const expiryAlerts = scanLotExpiryAlerts(state.inventoryLots, asOf, {
      warningDays: 60,
      criticalDays: 14,
    });

    const asOfMs = asOf.getTime();
    const soonThresholdMs = asOfMs + 30 * 86_400_000;
    const expiringCredentialsCount = state.staffCredentials.filter((c) => {
      if (!c.expiresAt) return false;
      const ms = Date.parse(String(c.expiresAt));
      return Number.isFinite(ms) && ms <= soonThresholdMs;
    }).length;

    const lapsedMembershipsCount = state.associationMembers.filter((m) => {
      const standing = evaluateMembershipStanding(m, asOf, 30);
      return standing.standing === 'LAPSED' || standing.standing === 'SUSPENDED';
    }).length;

    return {
      businessId,
      state,
      summary: {
        asOf: asOf.toISOString(),
        complianceMode,
        expiryAlerts,
        cadenceActions,
        expiringCredentialsCount,
        lapsedMembershipsCount,
        trackedAssetsCount: state.siteAssets.length,
        trackedLotsCount: state.inventoryLots.length,
      },
    };
  }

  /** Helper exposing cycle CE/CME summary for a persisted member record. */
  summarizeMemberContinuingEd(
    state: WorkspaceCapabilityState,
    memberId: string,
    cycleStart: Date,
    cycleEnd: Date,
    requiredCredits: number,
  ) {
    return summarizeContinuingEducation(
      memberId,
      state.continuingEdRecords,
      cycleStart,
      cycleEnd,
      requiredCredits,
    );
  }
}
