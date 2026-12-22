#!/usr/bin/env tsx
/**
 * Remove stale and duplicate semantic copies of temporal flow summaries (packet
 * MEM-TEMPORAL-EMBED-DEDUP).
 *
 * WHY THIS EXISTS
 *
 * Temporal flow summaries (temporal_flow_memories) are indexed in ai_memory_embeddings with
 * source_type = 'temporal_memory', source_id = temporal_flow_memories.id, and canonical
 * serialized content `<entityType>:<type> — <content>` (matching `temporalCopyOf` in
 * `apps/server/src/modules/ai/semantic-memory-sight.ts` and `TemporalFlowMemoryService.createMemory`
 * / `updateMemory`). Before MEM-TEMPORAL-EMBED-DEDUP made temporal writes drop prior copies,
 * re-summarizing a temporal memory left older embedding copies holding outdated text or duplicate
 * vectors. This script lists and removes every stale or duplicate temporal_memory copy, keeping
 * at most one copy per (business_id, source_id) holding the current canonical summary text.
 *
 * WHAT IS REMOVED
 *
 * A copy `e` (source_type = 'temporal_memory') is stale or duplicate when:
 *   - row_gone: no TemporalFlowMemory row exists for (e.business_id, e.source_id);
 *   - stale_content: the TemporalFlowMemory row exists but `e.content` does not equal
 *     `<t.entity_type>:<t.type> — <t.content>`;
 *   - duplicate_copy: the row exists with matching canonical text, AND a strictly newer copy
 *     (`ORDER BY created_at DESC, id DESC`, rank 1 kept) for the same
 *     (business_id, 'temporal_memory', source_id) also holds the current canonical text.
 * Other source types ('memory', 'document', 'event', 'conversation', 'action') are never read
 * or deleted.
 *
 * SAFETY & RLS
 *
 * - Dry run by default: prints anonymized per-tenant counts, aggregate counts, and opaque copy
 *   ids; deletes nothing unless `--apply` is passed.
 * - Strict RLS (`keyflow_app`, `app.rls_strict = 'on'`): when `--business=<id>` is passed, each
 *   business executes inside a transaction that binds `SELECT set_config('app.current_business_id',
 *   $1, true)` alongside explicit `business_id` predicates. All-business runs (without
 *   `--business`) verify that the database role bypasses RLS (or that strict/scoped RLS is not
 *   active) and fail closed with exit code 1 instead of silently reporting zero rows.
 * - Serialization: `--apply` deletes in batches of `DELETE_BATCH`, each inside a transaction that
 *   locks the candidate `temporal_flow_memories` rows `FOR SHARE` in deterministic order and then
 *   re-evaluates the single-pass window-ranked CTE before deleting. Concurrent writers
 *   (`createMemory`, `updateMemory`, `updateMemoryIfUnchanged`) therefore serialize with cleanup.
 * - Privacy (D-24): never prints copy content or business ids — tenants are labeled anonymously
 *   (`tenant #1`, `tenant #2`, ...), and failures print only error class and code.
 *
 * Usage (from apps/server; reads DATABASE_URL from the repo-root .env):
 *   pnpm cleanup:temporal-memory-duplicates                  # dry run: counts per tenant + copy ids
 *   pnpm cleanup:temporal-memory-duplicates --business=<id>  # dry run for one business (strict-RLS safe)
 *   pnpm cleanup:temporal-memory-duplicates --apply          # delete duplicates/stale copies
 *
 * Exit status: 0 done, 1 a database read/delete or RLS guard failed, 2 bad arguments.
 */
import { db } from '@keyflow/db';

export interface TemporalCleanupTx {
  $queryRawUnsafe(query: string, ...values: unknown[]): Promise<unknown>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

export interface TemporalCleanupDb extends TemporalCleanupTx {
  $transaction<T>(fn: (tx: TemporalCleanupTx) => Promise<T>): Promise<T>;
}

type Db = TemporalCleanupDb;

export const TEMPORAL_SOURCE_TYPE = 'temporal_memory';
/** How many rows one --apply batch deletes at most. */
export const DELETE_BATCH = 1000;

/**
 * Canonical serialized form embedded by TemporalFlowMemoryService.createMemory (:187)
 * and updateMemory (:522), matching `temporalCopyOf` in semantic-memory-sight.ts.
 */
export const CANONICAL_TEMPORAL_COPY_SQL = "(t.entity_type || ':' || t.type || ' — ' || t.content)";

export const SET_LOCAL_BUSINESS_RLS_SQL = "SELECT set_config('app.current_business_id', $1, true)";

export const CHECK_ALL_BUSINESS_RLS_SQL = `SELECT
  COALESCE(r.rolsuper OR r.rolbypassrls, false) AS bypasses_rls,
  COALESCE(current_setting('app.rls_strict', true), '') AS rls_strict,
  COALESCE(NULLIF(current_setting('app.current_business_id', true), ''), '') AS current_business_id
FROM pg_roles r
WHERE r.rolname = current_user`;

/**
 * Single-pass non-quadratic CTE classifying every temporal_memory embedding copy in scope.
 * Partitioning by `(business_id, source_id, is_current)` guarantees that stale copies never
 * displace rank 1 of a valid current copy even if a stale copy carries a newer timestamp.
 */
export function buildStaleOrDuplicateCte(businessFilterSql: string): string {
  return `WITH temporal_copies AS (
  SELECT
    e.id,
    e.business_id,
    e.source_id,
    e.created_at,
    t.id AS row_id,
    (t.id IS NOT NULL AND e.content = ${CANONICAL_TEMPORAL_COPY_SQL}) AS is_current
  FROM ai_memory_embeddings e
  LEFT JOIN temporal_flow_memories t
    ON t.id = e.source_id AND t.business_id = e.business_id
  WHERE e.source_type = '${TEMPORAL_SOURCE_TYPE}'${businessFilterSql}
),
ranked AS (
  SELECT
    id,
    business_id,
    source_id,
    row_id,
    is_current,
    CASE
      WHEN is_current THEN ROW_NUMBER() OVER (
        PARTITION BY business_id, source_id, is_current
        ORDER BY created_at DESC, id DESC
      )
      ELSE 0
    END AS current_rank
  FROM temporal_copies
)`;
}

/** Exported canonical SQL classification predicate over the `ranked` CTE for tests/audits. */
export const STALE_OR_DUPLICATE_CTE = buildStaleOrDuplicateCte('');

export type TemporalCleanupReason = 'row_gone' | 'stale_content' | 'duplicate_copy';

export interface StaleTemporalCopy {
  id: string;
  reason: TemporalCleanupReason;
  /** Anonymized 1-based tenant ordinal (never exposes businessId, D-24). */
  tenantIndex: number;
}

export interface TenantCopyBreakdown {
  /** Anonymized label (`tenant #1`, `tenant #2`, ... — never exposes businessId, D-24). */
  tenantLabel: string;
  rowGone: number;
  staleContent: number;
  duplicateCopy: number;
  total: number;
}

export interface FindDuplicatesResult {
  copies: StaleTemporalCopy[];
  tenants: TenantCopyBreakdown[];
  /** Internal opaque map for correlating anonymized labels between preview and --apply. */
  tenantOrder: string[];
}

export interface DeleteDuplicatesResult {
  totalDeleted: number;
  perTenantDeleted: Array<{ tenantLabel: string; deleted: number }>;
}

export class RlsMaintenanceRequiredError extends Error {
  readonly code = 'RLS_ALL_BUSINESS_BLOCKED';
  constructor() {
    super('All-business cleanup refused under strict or tenant-scoped RLS');
    this.name = 'RlsMaintenanceRequiredError';
  }
}

export type Args = { apply: boolean; businessIds: string[] } | { error: string };

export function parseArgs(argv: string[]): Args {
  let apply = false;
  const businessIds: string[] = [];
  for (const arg of argv) {
    if (arg === '--apply') {
      apply = true;
      continue;
    }
    if (arg.startsWith('--business=')) {
      const id = arg.slice('--business='.length).trim();
      if (!id) return { error: '--business= needs a business id' };
      if (!businessIds.includes(id)) businessIds.push(id);
      continue;
    }
    return { error: 'unknown argument' };
  }
  return { apply, businessIds };
}

async function assertAllBusinessRlsAllowed(tx: TemporalCleanupTx): Promise<void> {
  const rows = (await tx.$queryRawUnsafe(CHECK_ALL_BUSINESS_RLS_SQL)) as Array<{
    bypasses_rls?: boolean;
    rls_strict?: string;
    current_business_id?: string;
  }>;
  const state = rows[0];
  if (!state) {
    throw new RlsMaintenanceRequiredError();
  }
  const bypassesRls = Boolean(state.bypasses_rls);
  const rlsStrict = state.rls_strict === 'on';
  const scopedBusiness = typeof state.current_business_id === 'string' && state.current_business_id.length > 0;
  if (!bypassesRls && (rlsStrict || scopedBusiness)) {
    throw new RlsMaintenanceRequiredError();
  }
}

function summarizeByTenant(
  rawRows: Array<{ id: string; business_id: string; reason: TemporalCleanupReason }>,
  explicitBusinessOrder: string[],
): FindDuplicatesResult {
  const tenantOrder: string[] = [];
  const indexByBusiness = new Map<string, number>();

  const registerTenant = (bizId: string): number => {
    const existing = indexByBusiness.get(bizId);
    if (existing !== undefined) return existing;
    const idx = tenantOrder.length + 1;
    tenantOrder.push(bizId);
    indexByBusiness.set(bizId, idx);
    return idx;
  };

  for (const bizId of explicitBusinessOrder) {
    registerTenant(bizId);
  }
  // Deterministic ordering for any additional businesses returned in all-business mode
  const discovered = [...new Set(rawRows.map((r) => r.business_id))].sort();
  for (const bizId of discovered) {
    registerTenant(bizId);
  }

  const breakdowns: TenantCopyBreakdown[] = tenantOrder.map((_, i) => ({
    tenantLabel: `tenant #${i + 1}`,
    rowGone: 0,
    staleContent: 0,
    duplicateCopy: 0,
    total: 0,
  }));

  const copies: StaleTemporalCopy[] = [];
  for (const r of rawRows) {
    const tenantIndex = registerTenant(r.business_id);
    const entry = breakdowns[tenantIndex - 1];
    if (r.reason === 'row_gone') entry.rowGone += 1;
    else if (r.reason === 'stale_content') entry.staleContent += 1;
    else entry.duplicateCopy += 1;
    entry.total += 1;
    copies.push({ id: r.id, reason: r.reason, tenantIndex });
  }

  return { copies, tenants: breakdowns, tenantOrder };
}

/**
 * Lists every stale or duplicate temporal_memory embedding copy in scope with anonymized
 * per-tenant counts. When `businessIds` is provided, each business runs inside its own
 * transaction binding `app.current_business_id` for strict RLS (`keyflow_app`).
 */
export async function findDuplicateTemporalMemoryCopies(
  database: Db,
  businessIds: string[] = [],
): Promise<FindDuplicatesResult> {
  if (businessIds.length > 0) {
    const allRows: Array<{ id: string; business_id: string; reason: TemporalCleanupReason }> = [];
    for (const businessId of businessIds) {
      const rows = await database.$transaction(async (tx) => {
        await tx.$queryRawUnsafe(SET_LOCAL_BUSINESS_RLS_SQL, businessId);
        return (await tx.$queryRawUnsafe(
          `${buildStaleOrDuplicateCte(' AND e.business_id = $1')}
SELECT
  id,
  business_id,
  CASE
    WHEN row_id IS NULL THEN 'row_gone'
    WHEN NOT is_current THEN 'stale_content'
    ELSE 'duplicate_copy'
  END AS reason
FROM ranked
WHERE NOT is_current OR current_rank > 1
ORDER BY id`,
          businessId,
        )) as Array<{ id: string; business_id: string; reason: TemporalCleanupReason }>;
      });
      allRows.push(...rows);
    }
    return summarizeByTenant(allRows, businessIds);
  }

  const rows = await database.$transaction(async (tx) => {
    await assertAllBusinessRlsAllowed(tx);
    return (await tx.$queryRawUnsafe(
      `${buildStaleOrDuplicateCte('')}
SELECT
  id,
  business_id,
  CASE
    WHEN row_id IS NULL THEN 'row_gone'
    WHEN NOT is_current THEN 'stale_content'
    ELSE 'duplicate_copy'
  END AS reason
FROM ranked
WHERE NOT is_current OR current_rank > 1
ORDER BY business_id, id`,
    )) as Array<{ id: string; business_id: string; reason: TemporalCleanupReason }>;
  });
  return summarizeByTenant(rows, []);
}

/**
 * Deletes every stale or duplicate temporal_memory embedding copy in scope, `batchSize` at a time.
 * Each batch runs in a transaction that locks the affected `temporal_flow_memories` rows
 * `FOR SHARE` in deterministic order and re-evaluates the canonical CTE before deleting.
 */
export async function deleteDuplicateTemporalMemoryCopies(
  database: Db,
  businessIds: string[] = [],
  options: { batchSize?: number; tenantOrder?: string[] } = {},
): Promise<DeleteDuplicatesResult> {
  const limit = Math.max(1, Math.floor(options.batchSize ?? DELETE_BATCH));
  const deletedByBusiness = new Map<string, number>();

  if (businessIds.length > 0) {
    for (const businessId of businessIds) {
      deletedByBusiness.set(businessId, 0);
      let prevZeroCandidateKey: string | null = null;
      for (;;) {
        const batch = await database.$transaction(async (tx) => {
          await tx.$queryRawUnsafe(SET_LOCAL_BUSINESS_RLS_SQL, businessId);
          const candidates = (await tx.$queryRawUnsafe(
            `${buildStaleOrDuplicateCte(' AND e.business_id = $1')}
SELECT id, source_id
FROM ranked
WHERE NOT is_current OR current_rank > 1
ORDER BY id
LIMIT $2`,
            businessId,
            limit,
          )) as Array<{ id: string; source_id: string }>;
          if (candidates.length === 0) {
            return { candidateKey: '', deleted: 0 };
          }

          const candidateIds = candidates.map((c) => c.id);
          const sourceIds = [...new Set(candidates.map((c) => c.source_id))].sort();

          // Serialize with concurrent temporal writers (createMemory, updateMemory,
          // updateMemoryIfUnchanged) before re-evaluating the CTE on post-lock state.
          await tx.$queryRawUnsafe(
            `SELECT id
FROM temporal_flow_memories
WHERE business_id = $1 AND id = ANY($2::text[])
ORDER BY id
FOR SHARE`,
            businessId,
            sourceIds,
          );

          const deletedRows = (await tx.$queryRawUnsafe(
            `${buildStaleOrDuplicateCte(' AND e.business_id = $1 AND e.source_id = ANY($2::text[])')}
DELETE FROM ai_memory_embeddings e
USING ranked r
WHERE e.id = r.id
  AND e.business_id = $1
  AND e.source_type = '${TEMPORAL_SOURCE_TYPE}'
  AND e.id = ANY($3::text[])
  AND (NOT r.is_current OR r.current_rank > 1)
RETURNING e.business_id`,
            businessId,
            sourceIds,
            candidateIds,
          )) as Array<{ business_id: string }>;

          return { candidateKey: candidateIds.join(','), deleted: deletedRows.length };
        });

        deletedByBusiness.set(businessId, (deletedByBusiness.get(businessId) ?? 0) + batch.deleted);
        if (batch.candidateKey === '') break;
        if (batch.deleted === 0) {
          // If a concurrent writer restored the row during FOR SHARE, retry once to pick up any
          // remaining stale candidates; stop if the exact same batch still deletes 0 rows.
          if (prevZeroCandidateKey === batch.candidateKey) break;
          prevZeroCandidateKey = batch.candidateKey;
        } else {
          prevZeroCandidateKey = null;
        }
      }
    }
  } else {
    let prevZeroCandidateKey: string | null = null;
    for (;;) {
      const batch = await database.$transaction(async (tx) => {
        await assertAllBusinessRlsAllowed(tx);
        const candidates = (await tx.$queryRawUnsafe(
          `${buildStaleOrDuplicateCte('')}
SELECT id, business_id, source_id
FROM ranked
WHERE NOT is_current OR current_rank > 1
ORDER BY business_id, id
LIMIT $1`,
          limit,
        )) as Array<{ id: string; business_id: string; source_id: string }>;
        if (candidates.length === 0) {
          return { candidateKey: '', deletedRows: [] as Array<{ business_id: string }> };
        }

        const candidateIds = candidates.map((c) => c.id);
        const pairMap = new Map<string, { businessId: string; sourceId: string }>();
        for (const c of candidates) {
          const key = `${c.business_id}\u0000${c.source_id}`;
          if (!pairMap.has(key)) pairMap.set(key, { businessId: c.business_id, sourceId: c.source_id });
        }
        const pairs = [...pairMap.values()].sort(
          (a, b) => a.businessId.localeCompare(b.businessId) || a.sourceId.localeCompare(b.sourceId),
        );
        const pairBusinesses = pairs.map((p) => p.businessId);
        const pairSources = pairs.map((p) => p.sourceId);

        // Lock candidate source rows in deterministic (business_id, id) order FOR SHARE.
        await tx.$queryRawUnsafe(
          `SELECT t.id
FROM temporal_flow_memories t
JOIN unnest($1::text[], $2::text[]) AS k(business_id, source_id)
  ON t.business_id = k.business_id AND t.id = k.source_id
ORDER BY t.business_id, t.id
FOR SHARE`,
          pairBusinesses,
          pairSources,
        );

        const deletedRows = (await tx.$queryRawUnsafe(
          `WITH locked_sources AS (
  SELECT DISTINCT business_id, source_id
  FROM unnest($1::text[], $2::text[]) AS k(business_id, source_id)
),
temporal_copies AS (
  SELECT
    e.id,
    e.business_id,
    e.source_id,
    e.created_at,
    t.id AS row_id,
    (t.id IS NOT NULL AND e.content = ${CANONICAL_TEMPORAL_COPY_SQL}) AS is_current
  FROM ai_memory_embeddings e
  JOIN locked_sources ls
    ON ls.business_id = e.business_id AND ls.source_id = e.source_id
  LEFT JOIN temporal_flow_memories t
    ON t.id = e.source_id AND t.business_id = e.business_id
  WHERE e.source_type = '${TEMPORAL_SOURCE_TYPE}'
),
ranked AS (
  SELECT
    id,
    business_id,
    source_id,
    row_id,
    is_current,
    CASE
      WHEN is_current THEN ROW_NUMBER() OVER (
        PARTITION BY business_id, source_id, is_current
        ORDER BY created_at DESC, id DESC
      )
      ELSE 0
    END AS current_rank
  FROM temporal_copies
)
DELETE FROM ai_memory_embeddings e
USING ranked r
WHERE e.id = r.id
  AND e.business_id = r.business_id
  AND e.source_type = '${TEMPORAL_SOURCE_TYPE}'
  AND e.id = ANY($3::text[])
  AND (NOT r.is_current OR r.current_rank > 1)
RETURNING e.business_id`,
          pairBusinesses,
          pairSources,
          candidateIds,
        )) as Array<{ business_id: string }>;

        return { candidateKey: candidateIds.join(','), deletedRows };
      });

      for (const r of batch.deletedRows) {
        deletedByBusiness.set(r.business_id, (deletedByBusiness.get(r.business_id) ?? 0) + 1);
      }
      if (batch.candidateKey === '') break;
      if (batch.deletedRows.length === 0) {
        if (prevZeroCandidateKey === batch.candidateKey) break;
        prevZeroCandidateKey = batch.candidateKey;
      } else {
        prevZeroCandidateKey = null;
      }
    }
  }

  const orderedTenants = [...(options.tenantOrder ?? businessIds)];
  for (const bizId of [...deletedByBusiness.keys()].sort()) {
    if (!orderedTenants.includes(bizId)) orderedTenants.push(bizId);
  }

  let totalDeleted = 0;
  const perTenantDeleted = orderedTenants.map((bizId, idx) => {
    const deleted = deletedByBusiness.get(bizId) ?? 0;
    totalDeleted += deleted;
    return { tenantLabel: `tenant #${idx + 1}`, deleted };
  });

  return { totalDeleted, perTenantDeleted };
}

/** Error class and code only — never raw database messages (D-24). */
export function describeFailure(err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? `${name} (code ${code})` : name;
}

type Log = (...args: unknown[]) => void;
const row = (label: string, n: number) => `  ${label.padEnd(32)} ${n}`;

export async function main(
  argv: string[],
  deps: { db?: Db; log?: Log; error?: Log; batchSize?: number } = {},
): Promise<number> {
  const log: Log = deps.log ?? console.log;
  const error: Log = deps.error ?? console.error;
  const args = parseArgs(argv);
  if ('error' in args) {
    error(`Bad arguments (${args.error}). Usage: cleanup-temporal-memory-duplicates [--apply] [--business=<id> ...]`);
    return 2;
  }
  const database: Db = deps.db ?? (db as unknown as Db);
  const scope =
    args.businessIds.length > 0
      ? ` (limited to ${args.businessIds.length} business(es))`
      : ' (every business)';
  log(
    args.apply
      ? `Temporal memory embedding dedup cleanup (MEM-TEMPORAL-EMBED-DEDUP) - APPLY: deleting${scope}`
      : `Temporal memory embedding dedup cleanup (MEM-TEMPORAL-EMBED-DEDUP) - DRY RUN: nothing is deleted; re-run with --apply to delete${scope}`,
  );

  let found: FindDuplicatesResult;
  try {
    found = await findDuplicateTemporalMemoryCopies(database, args.businessIds);
  } catch (err: unknown) {
    if (err instanceof RlsMaintenanceRequiredError) {
      error(
        `All-business cleanup refused under strict or scoped RLS (${describeFailure(err)}). Pass --business=<id> or use a BYPASSRLS maintenance role.`,
      );
      return 1;
    }
    error(`The temporal copies could not be read: ${describeFailure(err)}. Nothing was deleted.`);
    return 1;
  }

  const { copies, tenants, tenantOrder } = found;
  log(row('tenants_in_report', tenants.length));
  log(row('stale_row_gone', copies.filter((c) => c.reason === 'row_gone').length));
  log(row('stale_content', copies.filter((c) => c.reason === 'stale_content').length));
  log(row('duplicate_copy', copies.filter((c) => c.reason === 'duplicate_copy').length));
  for (const t of tenants) {
    log(
      `  ${t.tenantLabel.padEnd(16)} total=${t.total} (row_gone=${t.rowGone}, stale_content=${t.staleContent}, duplicate_copy=${t.duplicateCopy})`,
    );
  }
  if (!args.apply) {
    log(row('would_delete', copies.length));
    for (const copy of copies) log(`  stale temporal copy ${copy.id} ${copy.reason} (tenant #${copy.tenantIndex})`);
    return 0;
  }

  try {
    const result = await deleteDuplicateTemporalMemoryCopies(database, args.businessIds, {
      batchSize: deps.batchSize,
      tenantOrder,
    });
    for (const t of result.perTenantDeleted) {
      log(`  ${t.tenantLabel.padEnd(16)} deleted=${t.deleted}`);
    }
    log(row('deleted', result.totalDeleted));
  } catch (err: unknown) {
    if (err instanceof RlsMaintenanceRequiredError) {
      error(
        `All-business cleanup refused under strict or scoped RLS (${describeFailure(err)}). Pass --business=<id> or use a BYPASSRLS maintenance role.`,
      );
      return 1;
    }
    error(
      `A delete failed: ${describeFailure(err)}. Batches deleted before it stay deleted; re-run to finish.`,
    );
    return 1;
  }
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      console.error(`Temporal memory embedding dedup cleanup failed: ${describeFailure(err)}`);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
