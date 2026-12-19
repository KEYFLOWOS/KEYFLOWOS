import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

export interface IntegrityCheckDefinition {
  readonly check: string;
  readonly childTable: string;
  readonly parentTable: string;
  readonly countSql: string;
  readonly sampleSql: string;
}

export interface IntegrityCheckResult {
  check: string;
  childTable: string;
  parentTable: string;
  count: number;
  sampleIds: string[];
}

export interface IntegrityWatchReport {
  checkedAt: string;
  statementTimeoutMs: number;
  totalAnomalies: number;
  checks: IntegrityCheckResult[];
}

export const INTEGRITY_SAMPLE_LIMIT = 20;
export const DEFAULT_INTEGRITY_STATEMENT_TIMEOUT_MS = 5000;
const MIN_STATEMENT_TIMEOUT_MS = 100;
const MAX_STATEMENT_TIMEOUT_MS = 30_000;

/**
 * V1-72 (RR-INTEGRITY-WATCH): Data-driven registry of read-only cross-tenant parent/child
 * `business_id` invariants. Each check reads row IDs and `business_id` only — never amounts,
 * names, emails, or contact details — and repairs nothing.
 */
export const INTEGRITY_CHECKS: readonly IntegrityCheckDefinition[] = [
  {
    check: 'payment_invoice_business_mismatch',
    childTable: 'payments',
    parentTable: 'invoices',
    countSql:
      'SELECT COUNT(*)::int AS cnt FROM payments c INNER JOIN invoices p ON c.invoice_id = p.id WHERE c.business_id <> p.business_id',
    sampleSql: `SELECT c.id FROM payments c INNER JOIN invoices p ON c.invoice_id = p.id WHERE c.business_id <> p.business_id ORDER BY c.id ASC LIMIT ${INTEGRITY_SAMPLE_LIMIT}`,
  },
  {
    check: 'invoice_contact_business_mismatch',
    childTable: 'invoices',
    parentTable: 'contacts',
    countSql:
      'SELECT COUNT(*)::int AS cnt FROM invoices c INNER JOIN contacts p ON c.contact_id = p.id WHERE c.business_id <> p.business_id',
    sampleSql: `SELECT c.id FROM invoices c INNER JOIN contacts p ON c.contact_id = p.id WHERE c.business_id <> p.business_id ORDER BY c.id ASC LIMIT ${INTEGRITY_SAMPLE_LIMIT}`,
  },
  {
    check: 'booking_contact_business_mismatch',
    childTable: 'bookings',
    parentTable: 'contacts',
    countSql:
      'SELECT COUNT(*)::int AS cnt FROM bookings c INNER JOIN contacts p ON c.contact_id = p.id WHERE c.business_id <> p.business_id',
    sampleSql: `SELECT c.id FROM bookings c INNER JOIN contacts p ON c.contact_id = p.id WHERE c.business_id <> p.business_id ORDER BY c.id ASC LIMIT ${INTEGRITY_SAMPLE_LIMIT}`,
  },
  {
    check: 'booking_service_business_mismatch',
    childTable: 'bookings',
    parentTable: 'services',
    countSql:
      'SELECT COUNT(*)::int AS cnt FROM bookings c INNER JOIN services p ON c.service_id = p.id WHERE c.business_id <> p.business_id',
    sampleSql: `SELECT c.id FROM bookings c INNER JOIN services p ON c.service_id = p.id WHERE c.business_id <> p.business_id ORDER BY c.id ASC LIMIT ${INTEGRITY_SAMPLE_LIMIT}`,
  },
];

@Injectable()
export class IntegrityWatchService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async runIntegrityWatch(requestedTimeoutMs?: number): Promise<IntegrityWatchReport> {
    const rawTimeout =
      typeof requestedTimeoutMs === 'number' && Number.isFinite(requestedTimeoutMs)
        ? Math.trunc(requestedTimeoutMs)
        : DEFAULT_INTEGRITY_STATEMENT_TIMEOUT_MS;
    const statementTimeoutMs = Math.min(
      Math.max(rawTimeout, MIN_STATEMENT_TIMEOUT_MS),
      MAX_STATEMENT_TIMEOUT_MS,
    );

    const checks: IntegrityCheckResult[] = [];
    for (const def of INTEGRITY_CHECKS) {
      const result = await this.prisma.client.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = ${statementTimeoutMs}`);
        const countRows = await tx.$queryRawUnsafe<Array<{ cnt: number | bigint | string }>>(
          def.countSql,
        );
        const count = Number(countRows[0]?.cnt ?? 0);
        const sampleIds =
          count > 0
            ? (await tx.$queryRawUnsafe<Array<{ id: string }>>(def.sampleSql)).map((row) => row.id)
            : [];
        return {
          check: def.check,
          childTable: def.childTable,
          parentTable: def.parentTable,
          count,
          sampleIds,
        };
      });
      checks.push(result);
    }

    const totalAnomalies = checks.reduce((sum, item) => sum + item.count, 0);
    return {
      checkedAt: new Date().toISOString(),
      statementTimeoutMs,
      totalAnomalies,
      checks,
    };
  }
}
