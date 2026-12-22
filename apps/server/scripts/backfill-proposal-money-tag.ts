#!/usr/bin/env tsx
/**
 * Backfill KeyActionProposal.carries_money on legacy untagged rows
 * (packet FU-PROPOSAL-LEGACY-FAIL-CLOSED / FU-L-041, owner rulings D-226, D-227, D-234, D-238).
 *
 * Dry run by default: scans `key_action_proposals` rows where `carries_money IS NULL`
 * in bounded keyset batches, classifies each row structurally via
 * `computeProposalCarriesMoney` + `genome_recommendations` provenance (failing closed
 * on missing/financial recommendation provenance), prints counts and
 * `<proposal_id>  <true|false>` lines without printing any proposal content or
 * business id, and writes nothing unless `--apply` is passed.
 *
 * Updates are guarded by `WHERE id = $2 AND business_id = $3 AND carries_money IS NULL`,
 * so already-tagged rows are never downgraded or rewritten.
 *
 * Usage (from apps/server; reads DATABASE_URL from the repo-root .env):
 *   pnpm exec tsx --tsconfig scripts/tsconfig.json scripts/backfill-proposal-money-tag.ts
 *   pnpm exec tsx --tsconfig scripts/tsconfig.json scripts/backfill-proposal-money-tag.ts --business=<id>
 *   pnpm exec tsx --tsconfig scripts/tsconfig.json scripts/backfill-proposal-money-tag.ts --apply
 *
 * Exit status: 0 done, 1 database read/update failure, 2 bad arguments.
 */
import { db } from '@keyflow/db';
import { computeProposalCarriesMoney } from '../src/modules/key-autonomy/proposal-money-tag';
import { isFinanceRecommendation } from '../src/modules/business-genome/key-genome/genome-finance-scope';

type Db = Pick<typeof db, '$queryRawUnsafe' | '$executeRawUnsafe'>;
type Log = (...args: unknown[]) => void;

const DEFAULT_BATCH_SIZE = 500;
const MAX_BATCH_SIZE = 2000;

export interface LegacyProposalRow {
  id: string;
  business_id: string;
  source_type: string | null;
  action_type: string | null;
  module: string | null;
  tool_name: string | null;
  title: string | null;
  summary: string | null;
  description: string | null;
  rationale: string | null;
  expected_benefit: string | null;
  risks: unknown;
  evidence: unknown;
  payload: unknown;
  input_payload: unknown;
  affected_entities: unknown;
  execution_result: unknown;
  rejection_reason: string | null;
}

interface RecommendationRow {
  id: string;
  business_id: string;
  domain: string | null;
  title: string | null;
  diagnosis: string | null;
}

export interface PlannedProposalBackfillRow {
  id: string;
  businessId: string;
  carriesMoney: boolean;
}

export type Args = { apply: boolean; businessIds: string[]; batchSize: number } | { error: string };

export function parseArgs(argv: string[]): Args {
  let apply = false;
  let batchSize = DEFAULT_BATCH_SIZE;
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
    if (arg.startsWith('--batch=')) {
      const raw = arg.slice('--batch='.length).trim();
      const parsed = Number.parseInt(raw, 10);
      if (!/^\d+$/.test(raw) || !Number.isFinite(parsed) || parsed < 1 || parsed > MAX_BATCH_SIZE) {
        return { error: `--batch= must be an integer between 1 and ${MAX_BATCH_SIZE}` };
      }
      batchSize = parsed;
      continue;
    }
    return { error: 'unknown argument' };
  }
  return { apply, businessIds, batchSize };
}

/** The error's class and its code: never its message (which may carry a value or URL). */
export function describeFailure(err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? `${name} (code ${code})` : name;
}

function recommendationIdOf(row: LegacyProposalRow): string | null {
  for (const source of [row.payload, row.input_payload]) {
    if (source && typeof source === 'object' && !Array.isArray(source)) {
      const id = (source as Record<string, unknown>).recommendationId;
      if (typeof id === 'string' && id) return id;
    }
  }
  return null;
}

export function classifyLegacyProposalRow(
  row: LegacyProposalRow,
  recommendationsByBusinessAndId?: ReadonlyMap<string, RecommendationRow>,
): boolean {
  const own = computeProposalCarriesMoney({
    sourceType: row.source_type,
    actionType: row.action_type,
    module: row.module,
    toolName: row.tool_name,
    title: row.title,
    summary: row.summary,
    description: row.description,
    rationale: row.rationale,
    expectedBenefit: row.expected_benefit,
    risks: row.risks,
    evidence: row.evidence,
    payload: row.payload,
    inputPayload: row.input_payload,
    affectedEntities: row.affected_entities,
    executionResult: row.execution_result,
    rejectionReason: row.rejection_reason,
  });
  if (own) return true;

  const recId = recommendationIdOf(row);
  if (!recId) return false;
  const rec = recommendationsByBusinessAndId?.get(`${row.business_id}\0${recId}`);
  if (!rec) return true;
  return isFinanceRecommendation({
    domain: rec.domain,
    title: rec.title,
    diagnosis: rec.diagnosis,
  });
}

const formatRow = (label: string, n: number) => `  ${label.padEnd(24)} ${n}`;

export async function main(argv: string[], deps: { db?: Db; log?: Log; error?: Log } = {}): Promise<number> {
  const log: Log = deps.log ?? console.log;
  const error: Log = deps.error ?? console.error;
  const args = parseArgs(argv);
  if ('error' in args) {
    error(
      `Bad arguments (${args.error}). Usage: backfill-proposal-money-tag [--apply] [--business=<id> ...] [--batch=<1..2000>]`,
    );
    return 2;
  }

  const database = deps.db ?? db;
  const scope = args.businessIds.length > 0 ? ` (limited to ${args.businessIds.length} business(es))` : ' (every business)';
  log(
    args.apply
      ? `Proposal money-tag backfill (FU-PROPOSAL-LEGACY-FAIL-CLOSED, D-234) - APPLY: stamping legacy rows${scope}`
      : `Proposal money-tag backfill (FU-PROPOSAL-LEGACY-FAIL-CLOSED, D-234) - DRY RUN: nothing is written; re-run with --apply to stamp${scope}`,
  );

  let scanned = 0;
  let taggedTrue = 0;
  let taggedFalse = 0;
  let updatedCount = 0;
  let changedSinceRead = 0;
  let failed = 0;
  let lastId = '';

  for (;;) {
    let batch: LegacyProposalRow[];
    try {
      const params: unknown[] = [lastId, args.batchSize];
      let scopeSql = '';
      if (args.businessIds.length > 0) {
        params.push(args.businessIds);
        scopeSql = ` AND business_id = ANY($3::text[])`;
      }
      batch = (await database.$queryRawUnsafe(
        `SELECT id, business_id, source_type, action_type, module, tool_name,
                title, summary, description, rationale, expected_benefit,
                risks, evidence, payload, input_payload, affected_entities,
                execution_result, rejection_reason
         FROM key_action_proposals
         WHERE carries_money IS NULL
           AND id > $1${scopeSql}
         ORDER BY id ASC
         LIMIT $2`,
        ...params,
      )) as LegacyProposalRow[];
    } catch (err: unknown) {
      error(`Legacy proposals could not be read: ${describeFailure(err)}.`);
      return 1;
    }

    if (batch.length === 0) break;
    lastId = batch[batch.length - 1].id;

    // Fetch referenced genome recommendations in one query per batch so bridged proposals
    // inherit financial provenance (fail closed when missing or unreadable).
    const wantedRecIds = [...new Set(batch.map(recommendationIdOf).filter((id): id is string => id !== null))];
    const wantedBizIds = [...new Set(batch.map((r) => r.business_id))];
    const recMap = new Map<string, RecommendationRow>();
    if (wantedRecIds.length > 0) {
      try {
        const recs = (await database.$queryRawUnsafe(
          `SELECT id, business_id, domain, title, diagnosis
           FROM genome_recommendations
           WHERE business_id = ANY($1::text[])
             AND id = ANY($2::text[])`,
          wantedBizIds,
          wantedRecIds,
        )) as RecommendationRow[];
        for (const rec of recs) {
          recMap.set(`${rec.business_id}\0${rec.id}`, rec);
        }
      } catch (err: unknown) {
        error(`Genome recommendations could not be read: ${describeFailure(err)}.`);
        return 1;
      }
    }

    const planned: PlannedProposalBackfillRow[] = batch.map((r) => ({
      id: r.id,
      businessId: r.business_id,
      carriesMoney: classifyLegacyProposalRow(r, recMap),
    }));

    for (const item of planned) {
      scanned += 1;
      if (item.carriesMoney) taggedTrue += 1;
      else taggedFalse += 1;

      if (!args.apply) {
        log(`  ${item.id}  ${item.carriesMoney}`);
        continue;
      }

      try {
        const updated = await database.$executeRawUnsafe(
          `UPDATE key_action_proposals
           SET carries_money = $1
           WHERE id = $2
             AND business_id = $3
             AND carries_money IS NULL`,
          item.carriesMoney,
          item.id,
          item.businessId,
        );
        if (updated === 1) updatedCount += 1;
        else changedSinceRead += 1;
      } catch (err: unknown) {
        failed += 1;
        error(`Failed updating proposal ${item.id}: ${describeFailure(err)}`);
      }
    }

    if (batch.length < args.batchSize) break;
  }

  log(formatRow('proposals_scanned', scanned));
  log(formatRow('carries_money_true', taggedTrue));
  log(formatRow('carries_money_false', taggedFalse));
  if (args.apply) {
    log(formatRow('updated', updatedCount));
    log(formatRow('changed_since_read', changedSinceRead));
    log(formatRow('failed', failed));
  }

  return failed > 0 ? 1 : 0;
}

if (require.main === module) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      console.error(`Proposal money-tag backfill failed: ${describeFailure(err)}`);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
