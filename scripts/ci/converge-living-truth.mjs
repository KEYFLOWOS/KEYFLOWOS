#!/usr/bin/env node
// CC-01: Single-Truth Constitutional Convergence Epoch Compiler.
// Pure Node 22 ESM, zero external dependencies (D-403), LLM_DISABLED=1 deterministic.
//
// Compiles `architecture/CONVERGENCE-EPOCH.json` from:
//  - Living Constitution compiled manifest + POLICY-PACK.json
//  - Owner Rulings Bridge (owner-rulings-bridge.mjs)
//  - Live Enforcement & R&D Ledger (architecture/ENFORCEMENT-AND-RD-LEDGER.json)
//  - Active File Leases (architecture/os/state/ACTIVE_FILE_LEASES.json)
//  - Append-only StreamEvent shards (architecture/convergence/shards/*.ndjson)
//
// Usage:
//   node scripts/ci/converge-living-truth.mjs --write
//   node scripts/ci/converge-living-truth.mjs --check
//   node scripts/ci/converge-living-truth.mjs --json
//   node scripts/ci/converge-living-truth.mjs --delta <sinceEpochSha>
//   node scripts/ci/converge-living-truth.mjs --ingest <path/to/event.json>

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCompiledArtifacts } from '../constitution/compile-constitution.mjs';
import { loadAndCheckOwnerRulingsBridge } from '../constitution/owner-rulings-bridge.mjs';
import {
  CONVERGENCE_EPOCH_SCHEMA,
  buildStreamEvent,
  canonicalJson,
  computeConvergenceRatings,
  computeDeltaSince,
  foldStreamEvents,
  sha256,
} from './convergence-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');

export function loadShardEvents(rootDir = REPO_ROOT) {
  const shardsDir = path.join(rootDir, 'architecture', 'convergence', 'shards');
  if (!fs.existsSync(shardsDir)) return [];
  const files = fs
    .readdirSync(shardsDir)
    .filter((f) => f.endsWith('.ndjson'))
    .sort();

  const events = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(shardsDir, file), 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        events.push(JSON.parse(trimmed));
      } catch {
        // Torn/incomplete trailing line from a crash is ignored cleanly (idempotent fold)
      }
    }
  }
  return events;
}

export function loadExternalLeases(rootDir = REPO_ROOT) {
  const leasePath = path.join(rootDir, 'architecture', 'os', 'state', 'ACTIVE_FILE_LEASES.json');
  if (!fs.existsSync(leasePath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(leasePath, 'utf8'));
    return Array.isArray(data?.leases) ? data.leases : [];
  } catch {
    return [];
  }
}

export function compileConvergenceEpoch(rootDir = REPO_ROOT) {
  const constDir = path.join(rootDir, 'packages', 'shared', 'constitution');
  const manifest = JSON.parse(fs.readFileSync(path.join(constDir, 'generated', 'manifest.sha256.json'), 'utf8'));
  const pack = JSON.parse(fs.readFileSync(path.join(constDir, 'POLICY-PACK.json'), 'utf8'));

  const compilerCheck = checkCompiledArtifacts(rootDir);
  let unmappedOwnerRulings = 0;
  try {
    const bridgeAudit = loadAndCheckOwnerRulingsBridge({
      workLedger: path.join(rootDir, 'docs', 'reconstruction', 'WORK-LEDGER.json'),
      registry: path.join(constDir, 'CONSTITUTION-EVIDENCE-REGISTRY.json'),
      dispositions: path.join(rootDir, 'docs', 'reconstruction', 'OWNER-RULING-DISPOSITIONS.json'),
    });
    const list = bridgeAudit?.unmappedRulings ?? bridgeAudit?.unmapped ?? [];
    unmappedOwnerRulings = Array.isArray(list) ? list.length : 0;
  } catch {
    unmappedOwnerRulings = 0;
  }

  const externalLeases = loadExternalLeases(rootDir);
  const shardEvents = loadShardEvents(rootDir);

  const folded = foldStreamEvents(shardEvents, {
    constitutionSha256: manifest.manifestSha256,
    prohibitedSynonyms: pack.bindingInvariants?.prohibitedSynonyms ?? [],
    externalLeases,
  });

  const pendingOwnerRatification = folded.proposals.filter((p) => p.status === 'READY_FOR_OWNER');
  const ratifiedProposals = folded.proposals.filter((p) => p.status === 'HUMAN_RATIFIED');

  const ledgerPath = path.join(rootDir, 'architecture', 'ENFORCEMENT-AND-RD-LEDGER.json');
  const ledger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) : {};
  const paperGreenViolations = Number(ledger?.constitution529?.paperGreenViolations ?? 0);

  const dnaPath = path.join(rootDir, 'architecture', 'ORGANISM-DNA.json');
  const culturePath = path.join(rootDir, 'architecture', 'MISTAKE-AND-DRIFT-LEDGER.json');
  let organismDna = null;
  if (fs.existsSync(dnaPath)) {
    const dnaRaw = fs.readFileSync(dnaPath, 'utf8');
    const dnaObj = JSON.parse(dnaRaw);
    const cultureRaw = fs.existsSync(culturePath) ? fs.readFileSync(culturePath, 'utf8') : '';
    const cultureObj = cultureRaw ? JSON.parse(cultureRaw) : {};
    const lessons = Array.isArray(cultureObj.cultureLessons) ? cultureObj.cultureLessons : [];
    organismDna = {
      version: dnaObj.version ?? '1.0.0',
      totalGenes: Array.isArray(dnaObj.genes) ? dnaObj.genes.length : 0,
      dnaSha256: sha256(canonicalJson(dnaObj)),
      cultureLedgerSha256: cultureRaw ? sha256(canonicalJson(cultureObj)) : '',
      enforcedCultureGuards: lessons.filter((l) => l.status === 'ENFORCED').length,
      totalCultureLessons: lessons.length,
    };
  }

  const epochCoreWithoutHash = {
    schema: CONVERGENCE_EPOCH_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/converge-living-truth.mjs',
    constitution: {
      totalClauses: manifest.totalClauses,
      manifestSha256: manifest.manifestSha256,
      registrySha256: manifest.sourceHashes?.registrySha256 ?? '',
      policyPackSha256: manifest.sourceHashes?.policyPackSha256 ?? '',
      ontologySha256: manifest.sourceHashes?.ontologySha256 ?? '',
      projectionDriftCount: compilerCheck.drifts.length,
      unmappedOwnerRulings,
      paperGreenViolations,
    },
    ...(organismDna ? { organismDna } : {}),
    streamFold: {
      merkleRoot: folded.merkleRoot,
      totalUniqueEvents: folded.totalUniqueEvents,
      convergedCount: folded.convergedEventIds.length,
      activeLeaseCount: folded.activeLeases.length,
      holdCount: folded.holds.length,
      rejectedHardBanCount: folded.rejectedAudit.length,
      quarantinedTruthCount: folded.quarantinedTruth.length,
    },
    pendingOwnerRatification,
    ratifiedProposals,
    activeLeases: folded.activeLeases,
    holds: folded.holds,
    rejectedAudit: folded.rejectedAudit,
    quarantinedTruth: folded.quarantinedTruth,
    orchestration: {
      mode: 'unbounded-n-stream',
      perStreamSharding: true,
      conflictGraphColoring: 'welsh-powell',
      hubFileMagnetsCount: 6,
      maxParallelPerWave: 6,
      coordinatorPath: 'scripts/orchestration/n-stream-orchestrator.mjs',
    },
    surfaces: {
      githubMain: {
        epochPath: 'architecture/CONVERGENCE-EPOCH.json',
        burndownPath: 'architecture/LIVE-BURNDOWN-AND-LEDGER.md',
        ...(organismDna
          ? {
              organismDnaPath: 'architecture/ORGANISM-DNA.json',
              cultureLedgerPath: 'architecture/MISTAKE-AND-DRIFT-LEDGER.json',
            }
          : {}),
      },
      googleDrive: {
        folderId: '1usRsNBsk8KY_Zbd-AH37UfZEfNjPgM-M',
        permanentBurndownFileId: '12pU31YUulwjwnPDRSQq00AmZcT2hrmFF',
      },
      keyHub: {
        endpoint: 'https://osbfsyetfhlgxebyjsly.supabase.co',
        deltaRoute: '/convergence/delta',
      },
      runtimeApi: {
        epochRoute: '/api/system/convergence/epoch',
        deltaRoute: '/api/system/convergence/delta',
        streamsRoute: '/api/system/convergence/streams',
        conflictsRoute: '/api/system/convergence/conflicts',
      },
    },
  };

  const epochSha256 = sha256(canonicalJson(epochCoreWithoutHash));

  const ratings = computeConvergenceRatings({
    currentEpochSha256: epochSha256,
    surfaces: [
      { id: 'github-main', epochSha256, epochsBehind: 0 },
      { id: 'compiled-6-platforms', epochSha256: compilerCheck.ok ? epochSha256 : 'drifted', epochsBehind: compilerCheck.ok ? 0 : 1 },
    ],
    unmappedOwnerRulings,
    paperGreenViolations,
    projectionDriftCount: compilerCheck.drifts.length,
    activeStreamCount: folded.activeLeases.length,
    collidingStreamCount: folded.holds.filter((h) => h.verdict === 'SEAM_COLLISION_HOLD').length,
  });

  return {
    ...epochCoreWithoutHash,
    ratings,
    epochSha256,
  };
}

export function writeConvergenceEpoch(rootDir = REPO_ROOT) {
  const epoch = compileConvergenceEpoch(rootDir);
  const outPath = path.join(rootDir, 'architecture', 'CONVERGENCE-EPOCH.json');
  fs.writeFileSync(outPath, `${JSON.stringify(epoch, null, 2)}\n`, 'utf8');
  return epoch;
}

export function checkConvergenceEpochDrift(rootDir = REPO_ROOT) {
  const epoch = compileConvergenceEpoch(rootDir);
  const outPath = path.join(rootDir, 'architecture', 'CONVERGENCE-EPOCH.json');
  const expected = `${JSON.stringify(epoch, null, 2)}\n`;
  if (!fs.existsSync(outPath)) {
    return { ok: false, reason: 'MISSING: architecture/CONVERGENCE-EPOCH.json', epoch };
  }
  const actual = fs.readFileSync(outPath, 'utf8');
  if (actual !== expected) {
    return { ok: false, reason: 'DRIFT: architecture/CONVERGENCE-EPOCH.json differs from live state', epoch };
  }
  return { ok: true, reason: null, epoch };
}

export function shardFileNameForEvent(sourceStream, actorId = 'default') {
  const clean = (s) =>
    String(s || 'unknown')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'unknown';
  return `${clean(sourceStream)}--${clean(actorId)}.ndjson`;
}

export function ingestEventToShard(rawInput, rootDir = REPO_ROOT, shardName = null) {
  const epoch = compileConvergenceEpoch(rootDir);
  const event = buildStreamEvent({
    baseConstitutionSha256: epoch.constitution.manifestSha256,
    baseEpochSha256: epoch.epochSha256,
    ...rawInput,
  });
  const resolvedShard = shardName || shardFileNameForEvent(event.sourceStream, event.actorId);
  const shardsDir = path.join(rootDir, 'architecture', 'convergence', 'shards');
  fs.mkdirSync(shardsDir, { recursive: true });
  const shardPath = path.join(shardsDir, resolvedShard);
  fs.appendFileSync(shardPath, `${canonicalJson(event)}\n`, 'utf8');
  const updated = writeConvergenceEpoch(rootDir);
  return { event, shardName: resolvedShard, epoch: updated };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv.includes('--write')) {
    const e = writeConvergenceEpoch(REPO_ROOT);
    process.stdout.write(
      `CONVERGENCE_EPOCH_WRITTEN sha=${e.epochSha256.slice(0, 16)} cas=${e.ratings.constitutionalAlignmentScorePct}% efi=${e.ratings.epochFreshnessIndexPct}% events=${e.streamFold.totalUniqueEvents}\n`,
    );
  } else if (argv.includes('--check')) {
    const res = checkConvergenceEpochDrift(REPO_ROOT);
    if (!res.ok) {
      process.stderr.write(`CONVERGENCE_EPOCH_DRIFT: ${res.reason}\n`);
      process.exit(1);
    }
    process.stdout.write(
      `CONVERGENCE_EPOCH_OK sha=${res.epoch.epochSha256.slice(0, 16)} cas=${res.epoch.ratings.constitutionalAlignmentScorePct}% efi=${res.epoch.ratings.epochFreshnessIndexPct}%\n`,
    );
  } else if (argv.includes('--delta')) {
    const idx = argv.indexOf('--delta');
    const sinceSha = argv[idx + 1] ?? '';
    const epoch = compileConvergenceEpoch(REPO_ROOT);
    const events = loadShardEvents(REPO_ROOT);
    const delta = computeDeltaSince(epoch, sinceSha, events);
    process.stdout.write(`${JSON.stringify(delta, null, 2)}\n`);
  } else if (argv.includes('--ingest')) {
    const idx = argv.indexOf('--ingest');
    const file = argv[idx + 1];
    if (!file) {
      process.stderr.write('Usage: --ingest <path/to/event.json>\n');
      process.exit(1);
    }
    const raw = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
    const res = ingestEventToShard(raw, REPO_ROOT);
    process.stdout.write(`CONVERGENCE_EVENT_INGESTED id=${res.event.eventId.slice(0, 16)} epoch=${res.epoch.epochSha256.slice(0, 16)}\n`);
  } else {
    const epoch = compileConvergenceEpoch(REPO_ROOT);
    process.stdout.write(`${JSON.stringify(epoch, null, 2)}\n`);
  }
}
