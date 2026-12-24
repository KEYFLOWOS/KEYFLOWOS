import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface ConvergenceRatings {
  epochFreshnessIndexPct: number;
  constitutionalAlignmentScorePct: number;
  seamContentionIndex: number;
  surfaceSyncLagEpochs: number;
}

export interface ConvergenceEpochSnapshot {
  readOnly: true;
  source: string;
  epochSha256: string;
  constitution: {
    totalClauses: number;
    manifestSha256: string;
    paperGreenViolations: number;
    unmappedOwnerRulings: number;
    projectionDriftCount: number;
  };
  ratings: ConvergenceRatings;
  streamFold: {
    merkleRoot: string;
    totalUniqueEvents: number;
    convergedCount: number;
    activeLeaseCount: number;
    holdCount: number;
    rejectedHardBanCount: number;
    quarantinedTruthCount: number;
  };
  pendingOwnerRatification: unknown[];
  ratifiedProposals: unknown[];
  activeLeases: unknown[];
  holds: unknown[];
  rejectedAudit: unknown[];
  quarantinedTruth: unknown[];
  generatedAt: string;
}

export interface ConvergenceDeltaSnapshot {
  readOnly: true;
  upToDate: boolean;
  fromEpochSha256: string | null;
  toEpochSha256: string;
  constitutionSha256: string;
  pendingOwnerRatificationCount: number;
  activeCollisionsCount: number;
  ratings: ConvergenceRatings;
}

function resolveRepoRoot(): string {
  let cursor = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(cursor, 'packages', 'shared', 'constitution'))) {
      return cursor;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return process.cwd();
}

function readJsonSafe<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

@Injectable()
export class SystemConvergenceService {
  private readonly repoRoot: string;

  constructor() {
    this.repoRoot = resolveRepoRoot();
  }

  getEpoch(): ConvergenceEpochSnapshot {
    const epochPath = path.join(this.repoRoot, 'architecture', 'CONVERGENCE-EPOCH.json');
    const persisted = readJsonSafe<Record<string, unknown>>(epochPath);
    if (persisted && typeof persisted.epochSha256 === 'string') {
      const constitution = (persisted.constitution ?? {}) as Record<string, unknown>;
      const ratings = (persisted.ratings ?? {}) as Record<string, unknown>;
      const streamFold = (persisted.streamFold ?? {}) as Record<string, unknown>;
      return {
        readOnly: true,
        source: 'architecture/CONVERGENCE-EPOCH.json',
        epochSha256: persisted.epochSha256,
        constitution: {
          totalClauses: Number(constitution.totalClauses ?? 0),
          manifestSha256: String(constitution.manifestSha256 ?? ''),
          paperGreenViolations: Number(constitution.paperGreenViolations ?? 0),
          unmappedOwnerRulings: Number(constitution.unmappedOwnerRulings ?? 0),
          projectionDriftCount: Number(constitution.projectionDriftCount ?? 0),
        },
        ratings: {
          epochFreshnessIndexPct: Number(ratings.epochFreshnessIndexPct ?? 100),
          constitutionalAlignmentScorePct: Number(ratings.constitutionalAlignmentScorePct ?? 100),
          seamContentionIndex: Number(ratings.seamContentionIndex ?? 0),
          surfaceSyncLagEpochs: Number(ratings.surfaceSyncLagEpochs ?? 0),
        },
        streamFold: {
          merkleRoot: String(streamFold.merkleRoot ?? ''),
          totalUniqueEvents: Number(streamFold.totalUniqueEvents ?? 0),
          convergedCount: Number(streamFold.convergedCount ?? 0),
          activeLeaseCount: Number(streamFold.activeLeaseCount ?? 0),
          holdCount: Number(streamFold.holdCount ?? 0),
          rejectedHardBanCount: Number(streamFold.rejectedHardBanCount ?? 0),
          quarantinedTruthCount: Number(streamFold.quarantinedTruthCount ?? 0),
        },
        pendingOwnerRatification: Array.isArray(persisted.pendingOwnerRatification)
          ? persisted.pendingOwnerRatification
          : [],
        ratifiedProposals: Array.isArray(persisted.ratifiedProposals)
          ? persisted.ratifiedProposals
          : [],
        activeLeases: Array.isArray(persisted.activeLeases) ? persisted.activeLeases : [],
        holds: Array.isArray(persisted.holds) ? persisted.holds : [],
        rejectedAudit: Array.isArray(persisted.rejectedAudit) ? persisted.rejectedAudit : [],
        quarantinedTruth: Array.isArray(persisted.quarantinedTruth)
          ? persisted.quarantinedTruth
          : [],
        generatedAt: new Date().toISOString(),
      };
    }

    const manifestPath = path.join(
      this.repoRoot,
      'packages',
      'shared',
      'constitution',
      'generated',
      'manifest.sha256.json',
    );
    const manifest = readJsonSafe<{ totalClauses?: number; manifestSha256?: string }>(manifestPath);
    const leasesFile = readJsonSafe<{ leases?: unknown[] }>(
      path.join(this.repoRoot, 'architecture', 'os', 'state', 'ACTIVE_FILE_LEASES.json'),
    );
    const activeLeases = Array.isArray(leasesFile?.leases) ? leasesFile.leases : [];
    const manifestSha = manifest?.manifestSha256 ?? createHash('sha256').update('fallback').digest('hex');

    return {
      readOnly: true,
      source: 'packages/shared/constitution/generated/manifest.sha256.json',
      epochSha256: manifestSha,
      constitution: {
        totalClauses: Number(manifest?.totalClauses ?? 563),
        manifestSha256: manifestSha,
        paperGreenViolations: 0,
        unmappedOwnerRulings: 0,
        projectionDriftCount: 0,
      },
      ratings: {
        epochFreshnessIndexPct: 100,
        constitutionalAlignmentScorePct: 100,
        seamContentionIndex: 0,
        surfaceSyncLagEpochs: 0,
      },
      streamFold: {
        merkleRoot: createHash('sha256').update(JSON.stringify(activeLeases)).digest('hex'),
        totalUniqueEvents: 0,
        convergedCount: 0,
        activeLeaseCount: activeLeases.length,
        holdCount: 0,
        rejectedHardBanCount: 0,
        quarantinedTruthCount: 0,
      },
      pendingOwnerRatification: [],
      ratifiedProposals: [],
      activeLeases,
      holds: [],
      rejectedAudit: [],
      quarantinedTruth: [],
      generatedAt: new Date().toISOString(),
    };
  }

  getDelta(sinceEpoch?: string): ConvergenceDeltaSnapshot {
    const epoch = this.getEpoch();
    const cleaned = typeof sinceEpoch === 'string' && sinceEpoch.trim() ? sinceEpoch.trim() : null;
    const upToDate = Boolean(cleaned && cleaned === epoch.epochSha256);
    const activeCollisionsCount = epoch.holds.filter(
      (h) => typeof h === 'object' && h !== null && (h as Record<string, unknown>).verdict === 'SEAM_COLLISION_HOLD',
    ).length;

    return {
      readOnly: true,
      upToDate,
      fromEpochSha256: cleaned,
      toEpochSha256: epoch.epochSha256,
      constitutionSha256: epoch.constitution.manifestSha256,
      pendingOwnerRatificationCount: epoch.pendingOwnerRatification.length,
      activeCollisionsCount,
      ratings: epoch.ratings,
    };
  }

  getStreams() {
    const epoch = this.getEpoch();
    return {
      readOnly: true as const,
      epochSha256: epoch.epochSha256,
      totalActiveLeases: epoch.activeLeases.length,
      activeLeases: epoch.activeLeases,
      pendingOwnerRatification: epoch.pendingOwnerRatification,
      ratifiedProposals: epoch.ratifiedProposals,
    };
  }

  getConflicts() {
    const epoch = this.getEpoch();
    return {
      readOnly: true as const,
      epochSha256: epoch.epochSha256,
      totalConflicts: epoch.holds.length + epoch.rejectedAudit.length + epoch.quarantinedTruth.length,
      holds: epoch.holds,
      rejectedAudit: epoch.rejectedAudit,
      quarantinedTruth: epoch.quarantinedTruth,
    };
  }
}
