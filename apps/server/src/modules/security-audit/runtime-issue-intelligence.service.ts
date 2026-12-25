import { Injectable } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { errorRegistry, type ErrorSnapshot } from '../../core/observability/error-registry';
import {
  securitySignals,
  SECURITY_SIGNAL_TYPES,
  type SecuritySignalsSnapshot,
  type SecuritySignalType,
} from '../../core/observability/security-signals';

export type IssueBucket = 'P0_CRITICAL' | 'P1_MATERIAL' | 'P2_HYGIENE' | 'P3_NOISE';
export type RemediationMode =
  | 'DETERMINISTIC_CODEMOD'
  | 'BOUNDED_AGENT_PACKET'
  | 'ARCHITECTURAL_SPLIT'
  | 'HUMAN_DECISION_REQUIRED';

export interface UnifiedRuntimeIssue {
  id: string;
  source: 'runtime-error' | 'security-signal' | 'static-ledger';
  category: string;
  title: string;
  target: string;
  count: number;
  unitRpn: number;
  totalRiskPoints: number;
  bucket: IssueBucket;
  remediationMode: RemediationMode;
  lastSeen?: string;
}

export interface RemediationPacket {
  packetId: string;
  issueId: string;
  bucket: IssueBucket;
  unitRpn: number;
  source: UnifiedRuntimeIssue['source'];
  title: string;
  target: string;
  remediationMode: RemediationMode;
  candidateOnly: true;
  lifecycleStage: 'CANDIDATE_PACKET';
  verificationContract: {
    requireRedBeforeFix: true;
    requireGreenAfterFix: true;
    requireGuardTheBar: true;
    requireMonotonicRatchet: true;
  };
}

export interface LiveIssueIntelligenceSnapshot {
  schema: 'keyflowos.runtime-issue-intelligence.v1';
  generatedAt: string;
  staticLedgerAvailable: boolean;
  runtimeErrorTotal: number;
  securitySignalTotal: number;
  pareto: {
    totalIssueRecords: number;
    totalItemCount: number;
    totalRiskPoints: number;
    materialCountPct: number;
    materialRiskPct: number;
  };
  issues: UnifiedRuntimeIssue[];
}

interface StaticLedgerFile {
  schema?: string;
  topMaterialIssues?: Array<{
    id?: string;
    category?: string;
    title?: string;
    target?: string;
    count?: number;
    unitRpn?: number;
    totalRiskPoints?: number;
    bucket?: IssueBucket;
    remediationMode?: RemediationMode;
  }>;
}

function computeRpn(severity: number, blast: number, exposure: number, recurrence: number): number {
  const s = Math.max(0, Math.round(severity));
  const b = Math.max(1, Math.min(11, Math.round(blast)));
  const e = Math.max(1, Math.min(8, Math.round(exposure)));
  const r = Math.max(1, Math.min(4, Math.round(recurrence)));
  return Math.min(10000, s * b * e * r);
}

function bucketFor(rpn: number): IssueBucket {
  if (rpn >= 1600) return 'P0_CRITICAL';
  if (rpn >= 400) return 'P1_MATERIAL';
  if (rpn >= 80) return 'P2_HYGIENE';
  return 'P3_NOISE';
}

function findStaticLedgerFile(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    const candidate = path.join(dir, 'architecture', 'ISSUE-INTELLIGENCE-LEDGER.json');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

@Injectable()
export class RuntimeIssueIntelligenceService {
  /**
   * Aggregates live runtime errors, live security signals, and static issue intelligence
   * into one deterministic fixed-point RPN Pareto snapshot (zero LLM calls).
   */
  collectLiveSnapshot(options?: {
    errorSnapshot?: ErrorSnapshot;
    securitySnapshot?: SecuritySignalsSnapshot;
    searchRoot?: string;
    maxIssues?: number;
  }): LiveIssueIntelligenceSnapshot {
    const errSnap = options?.errorSnapshot ?? errorRegistry.snapshot(100);
    const secSnap = options?.securitySnapshot ?? securitySignals.snapshot();
    const maxIssues = Math.min(Math.max(Math.round(options?.maxIssues ?? 50), 1), 200);
    const issues: UnifiedRuntimeIssue[] = [];

    // 1. Live runtime errors (HTTP 500s, guarded scheduler failures, boot faults)
    for (const entry of errSnap.entries) {
      const exposure = entry.source === 'http' ? 8 : entry.source === 'boot' ? 8 : 4;
      const blast = entry.source === 'boot' ? 6 : 3;
      const recurrence = entry.count >= 3 ? 4 : 2;
      const unitRpn = computeRpn(50, blast, exposure, recurrence);
      issues.push({
        id: `RUNTIME:${entry.source}:${entry.label}`,
        source: 'runtime-error',
        category: `runtime-${entry.source}`,
        title: `${entry.failureClass} on ${entry.label}`,
        target: entry.label,
        count: Math.max(1, entry.count),
        unitRpn,
        totalRiskPoints: unitRpn * Math.max(1, entry.count),
        bucket: bucketFor(unitRpn),
        remediationMode: 'BOUNDED_AGENT_PACKET',
        lastSeen: entry.lastSeen,
      });
    }

    // 2. Live security & tenant-isolation signals
    let securitySignalTotal = 0;
    for (const sigType of SECURITY_SIGNAL_TYPES) {
      const count = secSnap.counts[sigType] ?? 0;
      securitySignalTotal += count;
      if (count <= 0) continue;
      const unitRpn = this.rpnForSecuritySignal(sigType, count);
      issues.push({
        id: `SECURITY:${sigType}`,
        source: 'security-signal',
        category: 'security-and-tenant',
        title: `Live security signal: ${sigType} (${count} events)`,
        target: sigType,
        count,
        unitRpn,
        totalRiskPoints: unitRpn * count,
        bucket: bucketFor(unitRpn),
        remediationMode:
          sigType === 'authority_shadow_mismatch' || sigType === 'cross_business_refusal'
            ? 'BOUNDED_AGENT_PACKET'
            : 'HUMAN_DECISION_REQUIRED',
      });
    }

    // 3. Static ISSUE-INTELLIGENCE-LEDGER.json (honestly reports unavailable if absent)
    const ledgerPath = findStaticLedgerFile(options?.searchRoot ?? process.cwd());
    let staticLedgerAvailable = false;
    if (ledgerPath) {
      try {
        const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as StaticLedgerFile;
        if (parsed.schema === 'keyflowos.issue-intelligence.v1' && Array.isArray(parsed.topMaterialIssues)) {
          staticLedgerAvailable = true;
          for (const item of parsed.topMaterialIssues.slice(0, 25)) {
            if (!item.id || typeof item.unitRpn !== 'number') continue;
            const cnt = Math.max(1, Math.round(item.count ?? 1));
            const rpn = Math.min(10000, Math.max(0, Math.round(item.unitRpn)));
            issues.push({
              id: item.id,
              source: 'static-ledger',
              category: item.category ?? 'static',
              title: item.title ?? item.id,
              target: item.target ?? '',
              count: cnt,
              unitRpn: rpn,
              totalRiskPoints: rpn * cnt,
              bucket: item.bucket ?? bucketFor(rpn),
              remediationMode: item.remediationMode ?? 'BOUNDED_AGENT_PACKET',
            });
          }
        }
      } catch {
        staticLedgerAvailable = false;
      }
    }

    issues.sort(
      (a, b) =>
        b.unitRpn - a.unitRpn ||
        b.totalRiskPoints - a.totalRiskPoints ||
        a.id.localeCompare(b.id),
    );

    let totalItemCount = 0;
    let totalRiskPoints = 0;
    let materialItems = 0;
    let materialRisk = 0;
    for (const issue of issues) {
      totalItemCount += issue.count;
      totalRiskPoints += issue.totalRiskPoints;
      if (issue.bucket === 'P0_CRITICAL' || issue.bucket === 'P1_MATERIAL') {
        materialItems += issue.count;
        materialRisk += issue.totalRiskPoints;
      }
    }

    const materialCountPct =
      totalItemCount > 0 ? Number((Math.round((materialItems * 10000) / totalItemCount) / 100).toFixed(1)) : 0;
    const materialRiskPct =
      totalRiskPoints > 0 ? Number((Math.round((materialRisk * 10000) / totalRiskPoints) / 100).toFixed(1)) : 0;

    return {
      schema: 'keyflowos.runtime-issue-intelligence.v1',
      generatedAt: new Date().toISOString(),
      staticLedgerAvailable,
      runtimeErrorTotal: errSnap.total,
      securitySignalTotal,
      pareto: {
        totalIssueRecords: issues.length,
        totalItemCount,
        totalRiskPoints,
        materialCountPct,
        materialRiskPct,
      },
      issues: issues.slice(0, maxIssues),
    };
  }

  /**
   * Emits bounded, strictly candidate-only RemediationPackets for P0/P1 issues.
   * Preserves BAN-004 & RR-SELFTUNE-CANDIDATE-ONLY (zero autonomous mutation).
   */
  buildRemediationPackets(
    snapshot: LiveIssueIntelligenceSnapshot,
    limit = 5,
  ): RemediationPacket[] {
    const clamped = Math.min(Math.max(Math.round(limit), 1), 20);
    const material = snapshot.issues.filter(
      (i) => i.bucket === 'P0_CRITICAL' || i.bucket === 'P1_MATERIAL',
    );
    return material.slice(0, clamped).map((issue, idx) => ({
      packetId: `REM-${String(idx + 1).padStart(3, '0')}`,
      issueId: issue.id,
      bucket: issue.bucket,
      unitRpn: issue.unitRpn,
      source: issue.source,
      title: issue.title,
      target: issue.target,
      remediationMode: issue.remediationMode,
      candidateOnly: true,
      lifecycleStage: 'CANDIDATE_PACKET',
      verificationContract: {
        requireRedBeforeFix: true,
        requireGreenAfterFix: true,
        requireGuardTheBar: true,
        requireMonotonicRatchet: true,
      },
    }));
  }

  private rpnForSecuritySignal(signal: SecuritySignalType, count: number): number {
    const blast = signal === 'cross_business_refusal' || signal === 'authority_shadow_mismatch' ? 6 : 4;
    const recurrence = count >= 5 ? 4 : 2;
    return computeRpn(100, blast, 8, recurrence);
  }
}
