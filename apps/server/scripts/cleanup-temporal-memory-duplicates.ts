#!/usr/bin/env tsx
/**
 * Remove stale and duplicate semantic copies of temporal flow summaries (packet
 * MEM-TEMPORAL-EMBED-DEDUP).
 *
 * WHY THIS EXISTS
 *
 * Temporal flow summaries (temporal_flow_memories) are indexed in ai_memory_embeddings with
 * source_type = 'temporal_memory' and source_id = temporal_flow_memories.id. Before
 * MEM-TEMPORAL-EMBED-DEDUP made SemanticMemoryService.store atomically purge prior copies for
 * (business_id, 'temporal_memory', source_id), re-summarizing a temporal memory left older
 * embedding copies holding outdated text or duplicate vectors. This script lists and removes
 * every stale or duplicate temporal_memory copy, keeping at most one copy per
 * (business_id, source_id) holding the current summary text.
 *
 * WHAT IS REMOVED
 *
 * A copy `e` (source_type = 'temporal_memory') is stale or duplicate when:
 *   - row_gone: no TemporalFlowMemory row exists for (e.business_id, e.source_id);
 *   - stale_content: the TemporalFlowMemory row exists but holds different content;
 *   - duplicate_copy: the row exists with matching content, AND a strictly newer copy
 *     (`e2.created_at > e.created_at OR (e2.created_at = e.created_at AND e2.id > e.id)`)
 *     for the same (business_id, 'temporal_memory', source_id) also holds the current text.
 * Other source types ('memory', 'document', 'event', 'conversation', 'action') are never read
 * or deleted.
 *
 * SAFETY
 *
 * Dry run by default: prints counts and opaque copy ids and deletes nothing unless `--apply`
 * is passed. `--apply` deletes in batches of DELETE_BATCH, re-checking the predicate inside
 * each DELETE statement until a batch deletes 0 rows (idempotent). `--business=<id>`
 * (repeatable) restricts a run to those businesses. Never prints copy content or business ids
 * (D-24), and on failure prints only the error's class and code.
 *
 * Usage (from apps/server; reads DATABASE_URL from the repo-root .env):
 *   pnpm cleanup:temporal-memory-duplicates                  # dry run: list and count
 *   pnpm cleanup:temporal-memory-duplicates --business=<id>  # dry run for one business
 *   pnpm cleanup:temporal-memory-duplicates --apply          # delete duplicates/stale copies
 *
 * Exit status: 0 done, 1 a database read or delete failed, 2 bad arguments.
 */
import { db } from '@keyflow/db';

export interface TemporalCleanupDb {
  $queryRawUnsafe(query: string, ...values: unknown[]): Promise<unknown>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}
type Db = TemporalCleanupDb;

export const TEMPORAL_SOURCE_TYPE = 'temporal_memory';
/** How many rows one --apply statement deletes at most. */
export const DELETE_BATCH = 1000;

const ROW_OF_COPY = 't.id = e.source_id AND t.business_id = e.business_id';
const CURRENT_MATCH = `EXISTS (SELECT 1 FROM temporal_flow_memories t WHERE ${ROW_OF_COPY} AND e.content = t.content)`;
const NEWER_CURRENT_COPY_EXISTS = `EXISTS (
  SELECT 1
  FROM ai_memory_embeddings e2
  JOIN temporal_flow_memories t2
    ON t2.id = e2.source_id AND t2.business_id = e2.business_id AND e2.content = t2.content
  WHERE e2.business_id = e.business_id
    AND e2.source_type = '${TEMPORAL_SOURCE_TYPE}'
    AND e2.source_id = e.source_id
    AND (e2.created_at > e.created_at OR (e2.created_at = e.created_at AND e2.id > e.id))
)`;

export const STALE_OR_DUPLICATE_PREDICATE =
  `e.source_type = '${TEMPORAL_SOURCE_TYPE}' AND (NOT (${CURRENT_MATCH}) OR ${NEWER_CURRENT_COPY_EXISTS})`;

const REASON_EXPR = `CASE
  WHEN NOT EXISTS (SELECT 1 FROM temporal_flow_memories t WHERE ${ROW_OF_COPY}) THEN 'row_gone'
  WHEN NOT (${CURRENT_MATCH}) THEN 'stale_content'
  ELSE 'duplicate_copy' END`;

export type TemporalCleanupReason = 'row_gone' | 'stale_content' | 'duplicate_copy';

export interface StaleTemporalCopy {
  id: string;
  reason: TemporalCleanupReason;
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

function scopeOf(businessIds: string[]): { term: string; params: unknown[] } {
  return businessIds.length > 0
    ? { term: ' AND e.business_id = ANY($1::text[])', params: [businessIds] }
    : { term: '', params: [] };
}

/** Lists every stale or duplicate temporal_memory embedding copy in scope, ordered by id. */
export async function findDuplicateTemporalMemoryCopies(
  database: Db,
  businessIds: string[] = [],
): Promise<StaleTemporalCopy[]> {
  const scope = scopeOf(businessIds);
  const rows = (await database.$queryRawUnsafe(
    `SELECT e.id, ${REASON_EXPR} AS reason FROM ai_memory_embeddings e WHERE ${STALE_OR_DUPLICATE_PREDICATE}${scope.term} ORDER BY e.id`,
    ...scope.params,
  )) as Array<{ id: string; reason: TemporalCleanupReason }>;
  return rows.map((r) => ({ id: r.id, reason: r.reason }));
}

/** Deletes every stale or duplicate temporal_memory embedding copy in scope, DELETE_BATCH at a time. */
export async function deleteDuplicateTemporalMemoryCopies(
  database: Db,
  businessIds: string[] = [],
): Promise<number> {
  const scope = scopeOf(businessIds);
  let deleted = 0;
  for (;;) {
    const n = await database.$executeRawUnsafe(
      `DELETE FROM ai_memory_embeddings e
        WHERE e.id IN (SELECT e.id FROM ai_memory_embeddings e WHERE ${STALE_OR_DUPLICATE_PREDICATE}${scope.term} ORDER BY e.id LIMIT ${DELETE_BATCH})
          AND ${STALE_OR_DUPLICATE_PREDICATE}`,
      ...scope.params,
    );
    deleted += n;
    if (n === 0) return deleted;
  }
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
  deps: { db?: Db; log?: Log; error?: Log } = {},
): Promise<number> {
  const log: Log = deps.log ?? console.log;
  const error: Log = deps.error ?? console.error;
  const args = parseArgs(argv);
  if ('error' in args) {
    error(`Bad arguments (${args.error}). Usage: cleanup-temporal-memory-duplicates [--apply] [--business=<id> ...]`);
    return 2;
  }
  const database = deps.db ?? db;
  const scope =
    args.businessIds.length > 0
      ? ` (limited to ${args.businessIds.length} business(es))`
      : ' (every business)';
  log(
    args.apply
      ? `Temporal memory embedding dedup cleanup (MEM-TEMPORAL-EMBED-DEDUP) - APPLY: deleting${scope}`
      : `Temporal memory embedding dedup cleanup (MEM-TEMPORAL-EMBED-DEDUP) - DRY RUN: nothing is deleted; re-run with --apply to delete${scope}`,
  );

  let copies: StaleTemporalCopy[];
  try {
    copies = await findDuplicateTemporalMemoryCopies(database, args.businessIds);
  } catch (err: unknown) {
    error(`The temporal copies could not be read: ${describeFailure(err)}. Nothing was deleted.`);
    return 1;
  }

  log(row('stale_row_gone', copies.filter((c) => c.reason === 'row_gone').length));
  log(row('stale_content', copies.filter((c) => c.reason === 'stale_content').length));
  log(row('duplicate_copy', copies.filter((c) => c.reason === 'duplicate_copy').length));
  if (!args.apply) {
    log(row('would_delete', copies.length));
    for (const copy of copies) log(`  stale temporal copy ${copy.id} ${copy.reason}`);
    return 0;
  }

  try {
    log(row('deleted', await deleteDuplicateTemporalMemoryCopies(database, args.businessIds)));
  } catch (err: unknown) {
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
