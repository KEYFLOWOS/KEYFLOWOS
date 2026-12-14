import { Injectable, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { FRICTION_EVENT_NAMES } from './friction-ledger.service';

export const DEFAULT_K_ANONYMITY_THRESHOLD = 10;

const ALLOWLISTED_MODULES = new Set([
  'crm',
  'commerce',
  'bookings',
  'projects',
  'finance',
  'communications',
  'marketing',
  'contracts',
  'key',
  'genome',
  'onboarding',
  'command-center',
  'temporal-flow',
  'settings',
  'store',
  'autopilot',
  'app',
]);

export interface AnonymizedStructuralPrior {
  module: string;
  eventName: string;
  distinctBusinessCount: number;
  totalEventCount: number;
  kind: 'friction_hotspot' | 'adoption_prior';
}

export interface CrossTenantPriorsReport {
  kThreshold: number;
  windowDays: number;
  generatedAt: string;
  suppressedBuckets: number;
  priors: AnonymizedStructuralPrior[];
}

/**
 * Pure k-anonymity aggregator: enforces that NO single tenant or cohort below
 * `kThreshold` distinct businesses can ever surface in global platform priors,
 * and strips everything except allowlisted structural enums (zero PII/text).
 */
export function aggregateKAnonymizedPriors(
  rows: Array<{
    businessId: string | null;
    module: string | null;
    eventName: string;
  }>,
  kThreshold = DEFAULT_K_ANONYMITY_THRESHOLD,
): { priors: AnonymizedStructuralPrior[]; suppressedBuckets: number } {
  const effectiveK = Math.max(2, kThreshold);
  const buckets = new Map<
    string,
    {
      module: string;
      eventName: string;
      businesses: Set<string>;
      count: number;
    }
  >();

  for (const row of rows) {
    if (!row.businessId) continue;
    const mod = (row.module ?? 'app').toLowerCase().trim();
    const safeModule = ALLOWLISTED_MODULES.has(mod) ? mod : 'other';
    // Only allow strict dotted structural event identifiers (e.g. "friction.dead_click", "invoice.created")
    if (!/^[a-z][a-z0-9_.-]{2,64}$/.test(row.eventName)) continue;

    const key = `${safeModule}::${row.eventName}`;
    const bucket = buckets.get(key) ?? {
      module: safeModule,
      eventName: row.eventName,
      businesses: new Set<string>(),
      count: 0,
    };
    bucket.businesses.add(row.businessId);
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  let suppressedBuckets = 0;
  const priors: AnonymizedStructuralPrior[] = [];

  for (const b of buckets.values()) {
    if (b.businesses.size < effectiveK) {
      suppressedBuckets += 1;
      continue;
    }
    priors.push({
      module: b.module,
      eventName: b.eventName,
      distinctBusinessCount: b.businesses.size,
      totalEventCount: b.count,
      kind: FRICTION_EVENT_NAMES.has(b.eventName) ? 'friction_hotspot' : 'adoption_prior',
    });
  }

  priors.sort((a, b) => b.distinctBusinessCount - a.distinctBusinessCount || b.totalEventCount - a.totalEventCount);
  return { priors, suppressedBuckets };
}

@Injectable()
export class CrossTenantPriorsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async computeStructuralPriors(
    options: { windowDays?: number; kThreshold?: number } = {},
  ): Promise<CrossTenantPriorsReport> {
    const windowDays = Math.max(1, Math.min(options.windowDays ?? 30, 90));
    const kThreshold = Math.max(DEFAULT_K_ANONYMITY_THRESHOLD, options.kThreshold ?? DEFAULT_K_ANONYMITY_THRESHOLD);
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);

    // Explicitly select ONLY structural non-PII columns — never properties/messages/entityIds.
    const rows = await this.prisma.client.productEvent.findMany({
      where: { occurredAt: { gte: since } },
      select: {
        businessId: true,
        module: true,
        eventName: true,
      },
      take: 25000,
    });

    const { priors, suppressedBuckets } = aggregateKAnonymizedPriors(rows, kThreshold);

    return {
      kThreshold,
      windowDays,
      generatedAt: new Date().toISOString(),
      suppressedBuckets,
      priors,
    };
  }
}
