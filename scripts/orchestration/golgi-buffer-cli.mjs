#!/usr/bin/env node
/**
 * ORCH-04 CLI: Real Git Adapter & In-Memory `git merge-tree --write-tree` Fusion Proof
 * for the Pre-GitHub Enzymatic Buffer (`golgi-buffer.mjs`).
 *
 * Capabilities:
 *  1. Inspects real local Git branches against `--base` (default `origin/main`), auto-detecting
 *     stacked parent-child ancestry (e.g. `feat/rr-cash-target` stacked on `feat/rr-migration-cash-target`),
 *     exact changed files, LOC, and `Packet:` trailers.
 *  2. Runs real zero-worktree in-memory `git merge-tree --write-tree` against `base` for every
 *     candidate branch AND sequentially across every packet in each planned Vesicle, emitting
 *     the cryptographically verifiable fused Git `treeSha` (or failing closed on conflict).
 *  3. Optionally materializes a verified Vesicle onto a real local branch in a clean worktree
 *     (`--materialize <vesicleId> --target-branch <name>`), preserving every `Packet: <ID>` trailer
 *     for `status.mjs` attribution without ever pushing to GitHub.
 *
 * Pure Node 22 ESM, zero external dependencies (D-403).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  extractPacketTrailers,
  formatGolgiReport,
  runGolgiBufferPlan,
} from './golgi-buffer.mjs';

/**
 * Run a git command safely without shell interpolation.
 *
 * @param {string} cwd
 * @param {string[]} args
 * @returns {{ ok: boolean, status: number, stdout: string, stderr: string }}
 */
export function runGit(cwd, args) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024,
    });
    return { ok: true, status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      ok: false,
      status: typeof err?.status === 'number' ? err.status : 1,
      stdout: String(err?.stdout || ''),
      stderr: String(err?.stderr || err?.message || ''),
    };
  }
}

/**
 * Perform a zero-worktree in-memory 3-way merge via `git merge-tree --write-tree`.
 * Returns `{ clean: true, treeSha }` or `{ clean: false, conflicts, error }`.
 *
 * @param {string} cwd
 * @param {string} treeOrCommitA
 * @param {string} treeOrCommitB
 * @param {string | null} [mergeBase=null]
 */
export function inMemoryMergeTree(cwd, treeOrCommitA, treeOrCommitB, mergeBase = null) {
  const args = ['merge-tree', '--write-tree'];
  if (mergeBase) {
    args.push(`--merge-base=${mergeBase}`);
  }
  args.push(treeOrCommitA, treeOrCommitB);
  const res = runGit(cwd, args);
  const lines = res.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  if (res.ok && lines.length > 0 && /^[0-9a-f]{40}$/i.test(lines[0])) {
    return { clean: true, treeSha: lines[0], conflicts: [], error: null };
  }
  const conflictLines = lines.filter((l) => l.includes('CONFLICT') || l.includes('\t'));
  return {
    clean: false,
    treeSha: null,
    conflicts: conflictLines.slice(0, 20),
    error: (res.stderr.trim() || lines.slice(1, 5).join(' | ') || 'MERGE_TREE_CONFLICT').slice(0, 240),
  };
}

/**
 * Inspect real Git branches relative to `baseRef`, auto-detecting stacked parent branches
 * among the supplied branch list so stacked packets only count their own incremental diff
 * AND carry their explicit `dependsOn` edge into the Proteasome/Golgi enzymes.
 *
 * @param {string} cwd
 * @param {string} baseRef
 * @param {string[]} branches
 */
export function inspectGitBranches(cwd, baseRef, branches) {
  const baseRes = runGit(cwd, ['rev-parse', baseRef]);
  if (!baseRes.ok) {
    throw new Error(`Failed to resolve base ref "${baseRef}": ${baseRes.stderr.trim()}`);
  }
  const baseSha = baseRes.stdout.trim();

  // First pass: resolve each branch HEAD SHA and merge-base with baseSha
  const resolved = [];
  for (const rawBranch of branches) {
    const branch = String(rawBranch || '').trim();
    if (!branch) continue;
    const shaRes = runGit(cwd, ['rev-parse', '--verify', branch]);
    if (!shaRes.ok) {
      throw new Error(`Branch "${branch}" not found in ${cwd}`);
    }
    const headSha = shaRes.stdout.trim();
    const mbRes = runGit(cwd, ['merge-base', baseSha, headSha]);
    const mergeBaseWithMain = mbRes.ok ? mbRes.stdout.trim() : baseSha;
    resolved.push({ branch, headSha, mergeBaseWithMain });
  }

  // Detect direct stacked parent among the candidate branch set:
  // branch P is a stacked parent of branch C iff P.headSha is an ancestor of C.headSha,
  // P.headSha != C.headSha, and P.headSha is strictly ahead of mergeBaseWithMain.
  const packets = resolved.map((entry) => {
    let parent = null;
    let parentDistance = Infinity;
    for (const other of resolved) {
      if (other.branch === entry.branch || other.headSha === entry.headSha) continue;
      // Check if other.headSha is strictly ahead of base and an ancestor of entry.headSha
      const otherAhead = runGit(cwd, ['rev-list', '--count', `${baseSha}..${other.headSha}`]);
      if (!otherAhead.ok || Number(otherAhead.stdout.trim()) === 0) continue;
      const isAnc = runGit(cwd, ['merge-base', '--is-ancestor', other.headSha, entry.headSha]);
      if (!isAnc.ok) continue;
      const distRes = runGit(cwd, ['rev-list', '--count', `${other.headSha}..${entry.headSha}`]);
      const dist = distRes.ok ? Number(distRes.stdout.trim()) : Infinity;
      if (dist > 0 && dist < parentDistance) {
        parentDistance = dist;
        parent = other;
      }
    }

    const diffBase = parent ? parent.headSha : entry.mergeBaseWithMain;
    const filesRes = runGit(cwd, ['diff', '--name-only', `${diffBase}..${entry.headSha}`]);
    const files = filesRes.ok
      ? filesRes.stdout.split('\n').map((l) => l.trim()).filter(Boolean)
      : [];

    const numstatRes = runGit(cwd, ['diff', '--numstat', `${diffBase}..${entry.headSha}`]);
    let linesChanged = 0;
    if (numstatRes.ok) {
      for (const line of numstatRes.stdout.split('\n')) {
        const parts = line.split('\t');
        if (parts.length >= 2) {
          const added = Number(parts[0]);
          const deleted = Number(parts[1]);
          if (Number.isFinite(added)) linesChanged += added;
          if (Number.isFinite(deleted)) linesChanged += deleted;
        }
      }
    }

    const msgRes = runGit(cwd, ['log', '--format=%B%n---', `${diffBase}..${entry.headSha}`]);
    const commitMessages = msgRes.ok ? msgRes.stdout : '';
    const trailers = extractPacketTrailers(commitMessages);
    const inferredFromBranch = entry.branch
      .replace(/^(?:feat|fix|chore|refactor|buffer|pkt)\//i, '')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const id = trailers[0] || inferredFromBranch || entry.branch;

    // Test real zero-worktree mergeability against baseSha (for root packets) or parent (for stacked)
    const mergeCheck = inMemoryMergeTree(
      cwd,
      parent ? parent.headSha : baseSha,
      entry.headSha,
      diffBase,
    );

    return {
      id,
      branch: entry.branch,
      headSha: entry.headSha,
      diffBaseSha: diffBase,
      files,
      linesChanged,
      commitMessages,
      packetIds: trailers.length > 0 ? trailers : [id],
      dependsOn: parent ? [parent.branch] : [],
      verified: true,
      mergeTreeCleanWithBase: mergeCheck.clean,
      mergeTreeError: mergeCheck.error,
    };
  });

  return { baseRef, baseSha, packets };
}

/**
 * Cryptographically verify in-memory fusion of every planned Vesicle onto `baseSha`
 * using `git merge-tree --write-tree` (without touching any files in the working tree!).
 *
 * @param {string} cwd
 * @param {string} baseSha
 * @param {Array<any>} inspectedPackets
 * @param {ReturnType<typeof runGolgiBufferPlan>} plan
 */
export function verifyVesiclesInMemory(cwd, baseSha, inspectedPackets, plan) {
  const byId = new Map(inspectedPackets.map((p) => [p.id, p]));
  const fusedByVesicleId = new Map();
  const results = [];

  for (const vesicle of plan.vesicles) {
    let currentTree = baseSha;
    let clean = true;
    let error = null;
    const steps = [];

    // If this vesicle depends on earlier vesicles, compose their fused trees first
    // so stacked packets (e.g. migration -> service consumer) verify against their true parent tree.
    for (const depVesicleId of vesicle.dependsOnVesicles || []) {
      const parentTree = fusedByVesicleId.get(depVesicleId);
      if (!parentTree) {
        clean = false;
        error = `PARENT_VESICLE_NOT_FUSED:${depVesicleId}`;
        break;
      }
      if (currentTree === baseSha) {
        currentTree = parentTree;
      } else {
        const depMerge = inMemoryMergeTree(cwd, currentTree, parentTree, baseSha);
        if (!depMerge.clean || !depMerge.treeSha) {
          clean = false;
          error = `PARENT_VESICLE_MERGE_CONFLICT:${depVesicleId}:${depMerge.error || 'unknown'}`;
          break;
        }
        currentTree = depMerge.treeSha;
      }
    }

    if (clean) {
      for (const vp of vesicle.packets) {
        const full = byId.get(vp.id);
        if (!full) {
          clean = false;
          error = `MISSING_INSPECTED_PACKET:${vp.id}`;
          break;
        }
        const stepMerge = inMemoryMergeTree(cwd, currentTree, full.headSha, full.diffBaseSha);
        steps.push({
          packetId: vp.id,
          branch: full.branch,
          clean: stepMerge.clean,
          treeSha: stepMerge.treeSha,
          error: stepMerge.error,
        });
        if (!stepMerge.clean || !stepMerge.treeSha) {
          clean = false;
          error = `FUSION_CONFLICT:${vp.id}:${stepMerge.error || 'unknown'}`;
          break;
        }
        currentTree = stepMerge.treeSha;
      }
    }

    if (clean && currentTree) {
      fusedByVesicleId.set(vesicle.vesicleId, currentTree);
    }

    results.push({
      vesicleId: vesicle.vesicleId,
      clean,
      fusedTreeSha: clean ? currentTree : null,
      error,
      steps,
    });
  }

  return results;
}

/**
 * Materialize a clean in-memory fused Vesicle into a real local Git branch pointing at a single
 * squashed commit on top of `baseSha` containing EVERY `Packet: <ID>` trailer — zero working-tree
 * mutation (`git commit-tree` + `git update-ref`)!
 *
 * @param {string} cwd
 * @param {string} baseSha
 * @param {any} vesicle
 * @param {string} fusedTreeSha
 * @param {string} targetBranch
 */
export function materializeVesicleBranch(cwd, baseSha, vesicle, fusedTreeSha, targetBranch) {
  if (!/^[0-9a-f]{40}$/i.test(String(fusedTreeSha || ''))) {
    throw new Error(`Invalid fusedTreeSha: ${fusedTreeSha}`);
  }
  const title = `feat(golgi): ${vesicle.vesicleId} (${vesicle.packets.map((p) => p.id).join(', ')})`;
  const body = [
    title,
    '',
    `Packed by ORCH-04 Pre-GitHub Golgi Buffer (${vesicle.lane}).`,
    `Vesicle SHA-256: ${vesicle.vesicleSha256}`,
    `Constituent branches: ${vesicle.packets.map((p) => `${p.branch}@${String(p.headSha || '').slice(0, 10)}`).join(', ')}`,
    '',
    vesicle.trailerBlock,
    '',
  ].join('\n');

  const commitSha = execFileSync(
    'git',
    ['commit-tree', fusedTreeSha, '-p', baseSha],
    {
      cwd,
      input: body,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  ).trim();

  const ref = targetBranch.startsWith('refs/heads/') ? targetBranch : `refs/heads/${targetBranch}`;
  const upd = runGit(cwd, ['update-ref', ref, commitSha]);
  if (!upd.ok) {
    throw new Error(`Failed to update ref ${ref}: ${upd.stderr.trim()}`);
  }
  return { ref, commitSha, fusedTreeSha, title };
}

function parseArgs(argv) {
  const opts = {
    cwd: process.cwd(),
    base: 'origin/main',
    branches: [],
    openPrFilesPath: null,
    openPrCount: 0,
    mqDepth: 0,
    ownerWaiver: false,
    allowStackedMigrationConsumer: false,
    maxBatch: 6,
    json: false,
    materialize: null,
    targetBranch: null,
    parentRef: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cwd') opts.cwd = path.resolve(argv[++i]);
    else if (arg === '--base') opts.base = argv[++i];
    else if (arg === '--branches') {
      opts.branches.push(
        ...String(argv[++i] || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (arg === '--open-pr-files') opts.openPrFilesPath = argv[++i];
    else if (arg === '--open-pr-count') opts.openPrCount = Number(argv[++i]);
    else if (arg === '--mq-depth') opts.mqDepth = Number(argv[++i]);
    else if (arg === '--max-batch') opts.maxBatch = Number(argv[++i]);
    else if (arg === '--owner-waiver') opts.ownerWaiver = true;
    else if (arg === '--allow-stacked-migration-consumer') {
      opts.allowStackedMigrationConsumer = true;
    } else if (arg === '--json') opts.json = true;
    else if (arg === '--materialize') opts.materialize = argv[++i];
    else if (arg === '--target-branch') opts.targetBranch = argv[++i];
    else if (arg === '--parent') opts.parentRef = argv[++i];
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.branches.length === 0) {
    console.error(
      'Usage: node scripts/orchestration/golgi-buffer-cli.mjs --branches b1,b2,... [--base origin/main] [--open-pr-files /tmp/open_pr_files.json] [--open-pr-count 31] [--mq-depth 0] [--json] [--materialize vesicle-01 --target-branch buffer/vesicle-01 [--parent buffer/vesicle-00]]',
    );
    process.exit(2);
  }

  let openPrFiles = {};
  if (opts.openPrFilesPath && fs.existsSync(opts.openPrFilesPath)) {
    openPrFiles = JSON.parse(fs.readFileSync(opts.openPrFilesPath, 'utf8'));
    if (opts.openPrCount === 0 && openPrFiles && typeof openPrFiles === 'object') {
      opts.openPrCount = Array.isArray(openPrFiles)
        ? openPrFiles.length
        : Object.keys(openPrFiles).length;
    }
  }

  const { baseRef, baseSha, packets } = inspectGitBranches(opts.cwd, opts.base, opts.branches);
  const plan = runGolgiBufferPlan({
    baseRef,
    baseSha,
    packets,
    openPrFiles,
    githubState: {
      openPrCount: opts.openPrCount,
      mergeQueueDepth: opts.mqDepth,
      ownerWaiver: opts.ownerWaiver,
    },
    golgiOptions: {
      maxBatchSize: opts.maxBatch,
      allowStackedMigrationConsumer: opts.allowStackedMigrationConsumer,
    },
    snareOptions: {
      allowOwnerWaiver: opts.ownerWaiver,
    },
  });

  const fusionChecks = verifyVesiclesInMemory(opts.cwd, baseSha, packets, plan);

  let materialized = null;
  if (opts.materialize) {
    const vesicle = plan.vesicles.find((v) => v.vesicleId === opts.materialize);
    const check = fusionChecks.find((c) => c.vesicleId === opts.materialize);
    if (!vesicle || !check) {
      throw new Error(`Vesicle "${opts.materialize}" not found in plan`);
    }
    if (!check.clean || !check.fusedTreeSha) {
      throw new Error(`Refusing to materialize conflicting vesicle ${opts.materialize}: ${check.error}`);
    }
    let commitParentSha = baseSha;
    if (opts.parentRef) {
      const pRes = runGit(opts.cwd, ['rev-parse', '--verify', opts.parentRef]);
      if (!pRes.ok) {
        throw new Error(`Parent ref "${opts.parentRef}" not found: ${pRes.stderr.trim()}`);
      }
      commitParentSha = pRes.stdout.trim();
    }
    const targetBranch = opts.targetBranch || `buffer/${vesicle.vesicleId}`;
    materialized = materializeVesicleBranch(
      opts.cwd,
      commitParentSha,
      vesicle,
      check.fusedTreeSha,
      targetBranch,
    );
  }

  const output = { ...plan, inMemoryFusion: fusionChecks, materialized };
  if (opts.json) {
    console.log(JSON.stringify(output, null, 2));
  } else {
    console.log(formatGolgiReport(plan));
    console.log('\n### In-Memory Git Merge-Tree Fusion Verification (Zero Worktree Mutation)');
    for (const c of fusionChecks) {
      console.log(
        `- \`${c.vesicleId}\`: ${c.clean ? `CLEAN tree=\`${c.fusedTreeSha.slice(0, 12)}\`` : `CONFLICT (${c.error})`}`,
      );
    }
    if (materialized) {
      console.log(
        `\n### Materialized Local Vesicle Branch\n- \`${materialized.ref}\` -> \`${materialized.commitSha.slice(0, 12)}\` (tree \`${materialized.fusedTreeSha.slice(0, 12)}\`)`,
      );
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[ORCH-04 golgi-buffer-cli] ERROR: ${err?.message || err}`);
    process.exit(1);
  });
}
