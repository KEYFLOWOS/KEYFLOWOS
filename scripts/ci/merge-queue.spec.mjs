/**
 * FU-CI-MERGE-QUEUE (P38, owner ruling D-278):
 *
 * Every required workflow in REQUIRED_WORKFLOW_FILES must trigger on GitHub's
 * `merge_group` event and remain sound when `github.event.pull_request` is
 * absent (as it is on every merge-queue check run):
 *
 *   1. Every required workflow declares top-level `on.merge_group`.
 *   2. `ci-cd.yml` resolves `SCAN_BASE`/`SCAN_HEAD` from
 *      `github.event.merge_group.base_sha` / `head_sha` in `Require usable
 *      secret scan range`, passes those exact event-derived inputs to
 *      TruffleHog (empty on `pull_request`/`push` -> native discovery; exact
 *      range on `merge_group` -> never widens to full history), and keeps
 *      deployment jobs gated off `merge_group`.
 *   3. `agent-control-worker-proof.yml` falls back to `github.ref` in
 *      `concurrency.group` and to `github.event.merge_group.head_sha ||
 *      github.sha` in every `actions/checkout` `ref:`.
 *   4. `native-dast.yml`, `agent-control-gate.yml`, and `branch-divergence.yml`
 *      declare `on.merge_group` and do not dereference `pull_request` without
 *      a `pull_request` guard on `merge_group` runs.
 *   5. Negative controls: removing `merge_group` or its event fallbacks fails
 *      the validator.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseYaml } from '../agent-control/lib/yaml.mjs';
import { REQUIRED_WORKFLOW_FILES } from '../agent-control/lib/events.mjs';

const lf = (text) => text.replace(/\r\n/g, '\n');
const read = (file) => lf(fs.readFileSync(file, 'utf8'));

/** Extract top-level trigger names from a parsed GitHub Actions workflow. */
function triggerNames(doc) {
  const on = doc?.on;
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return [...on];
  return Object.keys(on || {});
}

/**
 * Pure validator over a `{ [workflowFile]: yamlText }` map so negative controls
 * can mutate any workflow in memory without touching disk.
 */
export function mergeQueueProblems(workflowTexts) {
  const problems = [];

  for (const [name, file] of Object.entries(REQUIRED_WORKFLOW_FILES)) {
    const text = workflowTexts[file];
    if (typeof text !== 'string') {
      problems.push(`missing workflow text for ${name} (${file})`);
      continue;
    }
    const doc = parseYaml(text) || {};
    const triggers = triggerNames(doc);
    if (!triggers.includes('merge_group')) {
      problems.push(`${file} (${name}) is missing the merge_group trigger`);
    }
  }

  const ciText = workflowTexts['.github/workflows/ci-cd.yml'] || '';
  if (!ciText.includes('SCAN_BASE: ${{ github.event.pull_request.base.sha || github.event.merge_group.base_sha || github.event.before }}')) {
    problems.push('ci-cd.yml SCAN_BASE must fall back to github.event.merge_group.base_sha');
  }
  if (!ciText.includes('SCAN_HEAD: ${{ github.event.pull_request.head.sha || github.event.merge_group.head_sha || github.sha }}')) {
    problems.push('ci-cd.yml SCAN_HEAD must fall back to github.event.merge_group.head_sha');
  }
  if (!ciText.includes('base: ${{ github.event.merge_group.base_sha || steps.secret_scan_range.outputs.schedule_base }}')) {
    problems.push('ci-cd.yml TruffleHog step must pass base: ${{ github.event.merge_group.base_sha || steps.secret_scan_range.outputs.schedule_base }}');
  }
  if (!ciText.includes('head: ${{ github.event.merge_group.head_sha || steps.secret_scan_range.outputs.schedule_head }}')) {
    problems.push('ci-cd.yml TruffleHog step must pass head: ${{ github.event.merge_group.head_sha || steps.secret_scan_range.outputs.schedule_head }}');
  }

  const workerText = workflowTexts['.github/workflows/agent-control-worker-proof.yml'] || '';
  if (!workerText.includes('group: agent-control-worker-proof-${{ github.event.pull_request.number || github.ref }}')) {
    problems.push('agent-control-worker-proof.yml concurrency.group must fall back to github.ref on merge_group');
  }
  const refMatches = workerText.match(/ref:\s*\$\{\{\s*github\.event\.pull_request\.head\.sha\s*\|\|\s*github\.event\.merge_group\.head_sha\s*\|\|\s*github\.sha\s*\}\}/g) || [];
  if (refMatches.length < 2) {
    problems.push(`agent-control-worker-proof.yml must set merge_group head_sha fallback on both portable and windows checkout refs (found ${refMatches.length})`);
  }

  const dastText = workflowTexts['.github/workflows/native-dast.yml'] || '';
  if (/\bgithub\.event\.pull_request\b/.test(dastText)) {
    problems.push('native-dast.yml must not dereference github.event.pull_request unconditionally');
  }

  const bdText = workflowTexts['.github/workflows/branch-divergence.yml'] || '';
  const bdDoc = parseYaml(bdText) || {};
  const bdBranchesIgnore = bdDoc?.on?.push?.['branches-ignore'] || [];
  if (!Array.isArray(bdBranchesIgnore) || !bdBranchesIgnore.includes('gh-readonly-queue/**')) {
    problems.push('branch-divergence.yml on.push.branches-ignore must include gh-readonly-queue/** so push does not collide with merge_group');
  }
  if (!bdText.includes('group: branch-divergence-${{ github.event_name }}-${{ github.ref }}')) {
    problems.push('branch-divergence.yml concurrency.group must include github.event_name');
  }
  if (!bdText.includes("cancel-in-progress: ${{ github.event_name != 'merge_group' }}")) {
    problems.push('branch-divergence.yml concurrency.cancel-in-progress must not cancel merge_group runs');
  }

  // P317a: branch-divergence.yml must execute a real divergence check on merge_group
  // (not skip every divergence job and report a green no-op).
  const continueOnErrorMayBeTrue = (v) => v !== undefined && v !== false;
  const splitTopLevelOr = (expr) => {
    const parts = [];
    let depth = 0;
    let quote = null;
    let start = 0;
    for (let i = 0; i < expr.length; i += 1) {
      const ch = expr[i];
      if (quote) {
        if (ch === quote) {
          if (quote === "'" && expr[i + 1] === "'") {
            i += 1;
          } else {
            quote = null;
          }
        }
        continue;
      }
      if (ch === "'" || ch === '"') {
        quote = ch;
        continue;
      }
      if (ch === '(') {
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
        if (depth < 0) return null; // unbalanced ')' -> fail closed
      } else if (depth === 0 && ch === '|' && expr[i + 1] === '|') {
        parts.push(expr.slice(start, i));
        i += 1;
        start = i + 1;
      }
    }
    if (depth !== 0 || quote !== null) return null; // unbalanced '(' or quote -> fail closed
    parts.push(expr.slice(start));
    return parts;
  };
  const isUnnegatedMergeGroupExpr = (rawIf) => {
    if (rawIf === undefined || rawIf === true) return true;
    if (typeof rawIf !== 'string') return false;
    const trimmed = rawIf
      .trim()
      .replace(/^\$\{\{\s*/, '')
      .replace(/\s*\}\}$/, '')
      .trim();
    if (trimmed === '') return false; // empty string `if: ""` is falsy in GHA
    const branches = splitTopLevelOr(trimmed);
    if (!branches) return false;
    return branches.some((branch) => /^github\.event_name\s*==\s*['"]merge_group['"]$/.test(branch.trim()));
  };
  const stepRunsOnMergeGroup = (step) => {
    if (!step || typeof step !== 'object') return false;
    if (step.if === undefined || step.if === true) return true;
    if (typeof step.if !== 'string') return false;
    const trimmed = step.if
      .trim()
      .replace(/^\$\{\{\s*/, '')
      .replace(/\s*\}\}$/, '')
      .trim();
    if (trimmed === '') return false;
    if (trimmed === 'always()' || trimmed === 'success()') return true;
    return isUnnegatedMergeGroupExpr(trimmed);
  };
  const hasUncommentedScriptCall = (runText, pattern) => {
    if (typeof runText !== 'string') return false;
    return runText
      .split('\n')
      .map((line) => line.replace(/#.*$/, '').trim())
      .some((line) => line.length > 0 && pattern.test(line));
  };
  const envOrWithIncludes = (step, needle) => {
    const envVals = step?.env && typeof step.env === 'object' ? Object.values(step.env) : [];
    const withVals = step?.with && typeof step.with === 'object' ? Object.values(step.with) : [];
    return [...envVals, ...withVals].some((v) => typeof v === 'string' && v.includes(needle));
  };

  const bdJobs = bdDoc?.jobs && typeof bdDoc.jobs === 'object' ? bdDoc.jobs : {};
  const mergeGroupDivergenceJobs = Object.entries(bdJobs).filter(([, job]) => {
    if (!job || typeof job !== 'object' || !Array.isArray(job.steps)) return false;
    if (continueOnErrorMayBeTrue(job['continue-on-error'])) return false;
    if (!isUnnegatedMergeGroupExpr(job.if)) return false;
    return job.steps.some(
      (s) =>
        stepRunsOnMergeGroup(s) &&
        hasUncommentedScriptCall(s?.run, /(?:^|[\s"'/])check-merge-group-divergence\.sh(?:$|[\s"'])/),
    );
  });
  if (mergeGroupDivergenceJobs.length === 0) {
    problems.push(
      'branch-divergence.yml has no divergence-checking job that runs on merge_group (all divergence jobs skip merge_group)',
    );
  } else {
    for (const [jobId, job] of mergeGroupDivergenceJobs) {
      const checkIdx = job.steps.findIndex(
        (s) =>
          stepRunsOnMergeGroup(s) &&
          hasUncommentedScriptCall(s?.run, /(?:^|[\s"'/])check-merge-group-divergence\.sh(?:$|[\s"'])/),
      );
      const checkStep = job.steps[checkIdx];
      const hasBothMergeGroupShas =
        envOrWithIncludes(checkStep, 'github.event.merge_group.base_sha') &&
        envOrWithIncludes(checkStep, 'github.event.merge_group.head_sha');
      if (!hasBothMergeGroupShas) {
        problems.push(
          `branch-divergence.yml job '${jobId}' merge_group divergence step must pass github.event.merge_group.base_sha and github.event.merge_group.head_sha via env/with`,
        );
      }
      if (continueOnErrorMayBeTrue(checkStep['continue-on-error'])) {
        const stepId = typeof checkStep.id === 'string' ? checkStep.id : '';
        const statusRefRe = stepId
          ? new RegExp(`^steps\\.${stepId}\\.outputs\\.status\\s*!=\\s*['"]0['"]$`)
          : null;
        const hasFailStep =
          statusRefRe !== null &&
          job.steps.slice(checkIdx + 1).some((s) => {
            if (!s || typeof s !== 'object' || typeof s.if !== 'string') return false;
            const normIf = s.if
              .trim()
              .replace(/^\$\{\{\s*/, '')
              .replace(/\s*\}\}$/, '')
              .trim();
            return (
              statusRefRe.test(normIf) &&
              hasUncommentedScriptCall(s.run, /\bexit\s+1\b/) &&
              !continueOnErrorMayBeTrue(s['continue-on-error'])
            );
          });
        if (!hasFailStep) {
          problems.push(
            `branch-divergence.yml job '${jobId}' sets continue-on-error on the divergence step without an unconditional merge_group fail step checking steps.${stepId}.outputs.status != '0'`,
          );
        }
      }
    }
  }

  return problems;
}

function loadRequiredWorkflows() {
  const map = {};
  for (const file of Object.values(REQUIRED_WORKFLOW_FILES)) {
    map[file] = read(file);
  }
  return map;
}

test('MQ-01..MQ-04 (D-278): every required workflow supports merge_group safely', () => {
  const problems = mergeQueueProblems(loadRequiredWorkflows());
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('MQ-05 (D-278 / P317a): negative controls reject missing merge_group triggers, missing SHA fallbacks, or skipped merge_group divergence', () => {
  const baseline = loadRequiredWorkflows();
  assert.deepEqual(mergeQueueProblems(baseline), [], 'baseline workflows must pass before negative controls run');

  for (const file of Object.values(REQUIRED_WORKFLOW_FILES)) {
    const mutated = {
      ...baseline,
      [file]: baseline[file].replace(/^\s*merge_group:\s*(?:\{\})?\s*$/m, ''),
    };
    const errs = mergeQueueProblems(mutated);
    assert.ok(
      errs.some((e) => e.includes(file) && e.includes('merge_group')),
      `removing merge_group from ${file} must fail; got: ${errs.join('; ')}`,
    );
  }

  const noScanBase = {
    ...baseline,
    '.github/workflows/ci-cd.yml': baseline['.github/workflows/ci-cd.yml'].replace(
      ' || github.event.merge_group.base_sha',
      '',
    ),
  };
  assert.ok(
    mergeQueueProblems(noScanBase).some((e) => e.includes('SCAN_BASE')),
    'dropping merge_group.base_sha from SCAN_BASE must fail',
  );

  const noTruffleBase = {
    ...baseline,
    '.github/workflows/ci-cd.yml': baseline['.github/workflows/ci-cd.yml'].replace(
      'base: ${{ github.event.merge_group.base_sha || steps.secret_scan_range.outputs.schedule_base }}',
      '',
    ),
  };
  assert.ok(
    mergeQueueProblems(noTruffleBase).some((e) => e.includes('TruffleHog')),
    'dropping merge_group.base_sha from TruffleHog step must fail',
  );

  const noWorkerRef = {
    ...baseline,
    '.github/workflows/agent-control-worker-proof.yml': baseline['.github/workflows/agent-control-worker-proof.yml'].replace(
      ' || github.event.merge_group.head_sha || github.sha',
      '',
    ),
  };
  assert.ok(
    mergeQueueProblems(noWorkerRef).some((e) => e.includes('checkout refs')),
    'dropping merge_group.head_sha fallback from worker proof checkout must fail',
  );

  const noQueueIgnore = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      /^\s*-\s*["']?gh-readonly-queue\/\*\*["']?\s*$/m,
      '',
    ),
  };
  assert.ok(
    mergeQueueProblems(noQueueIgnore).some((e) => e.includes('gh-readonly-queue/**')),
    'dropping gh-readonly-queue/** from branch-divergence.yml push.branches-ignore must fail',
  );

  const noEventConcurrency = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      'group: branch-divergence-${{ github.event_name }}-${{ github.ref }}',
      'group: branch-divergence-${{ github.ref }}',
    ),
  };
  assert.ok(
    mergeQueueProblems(noEventConcurrency).some((e) => e.includes('concurrency.group')),
    'dropping github.event_name from branch-divergence.yml concurrency.group must fail',
  );

  // P317a negative control: restoring pull_request-only `if:` skips merge_group and must fail
  const prOnlyDivergence = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      /if:\s*github\.event_name\s*==\s*'pull_request'\s*\|\|\s*github\.event_name\s*==\s*'merge_group'/,
      "if: github.event_name == 'pull_request'",
    ),
  };
  assert.ok(
    mergeQueueProblems(prOnlyDivergence).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'restricting check-pr to pull_request only must fail',
  );

  // P317a negative control: dropping merge_group.base_sha from branch-divergence.yml must fail
  const noDivergenceBaseSha = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replaceAll(
      'github.event.merge_group.base_sha',
      'github.event.pull_request.base.sha',
    ),
  };
  assert.ok(
    mergeQueueProblems(noDivergenceBaseSha).some((e) => e.includes('merge_group.base_sha')),
    'dropping github.event.merge_group.base_sha from branch-divergence.yml must fail',
  );

  // P317a R1 negative controls: dead job `if:`, step-level `if:`, commented script, gated fail step
  const deadJobIf = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      "if: github.event_name == 'pull_request' || github.event_name == 'merge_group'",
      "if: false && github.event_name == 'merge_group'",
    ),
  };
  assert.ok(
    mergeQueueProblems(deadJobIf).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'dead job `if: false && ...` must fail',
  );

  const stepGatedPrOnly = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      '      - name: Run divergence check\n        id: check',
      "      - name: Run divergence check\n        id: check\n        if: github.event_name == 'pull_request'",
    ),
  };
  assert.ok(
    mergeQueueProblems(stepGatedPrOnly).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'step-level `if: pull_request` on Run divergence check must fail',
  );

  const commentedScript = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      'bash scripts/ci/check-merge-group-divergence.sh',
      '# bash scripts/ci/check-merge-group-divergence.sh\n              true',
    ),
  };
  assert.ok(
    mergeQueueProblems(commentedScript).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'commenting out check-merge-group-divergence.sh must fail',
  );

  const gatedFailStep = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      "if: steps.check.outputs.status != '0'",
      "if: github.event_name == 'pull_request' && steps.check.outputs.status != '0'",
    ),
  };
  assert.ok(
    mergeQueueProblems(gatedFailStep).some((e) => e.includes('unconditional merge_group fail step')),
    'gating Fail when thresholds exceeded off merge_group must fail',
  );

  // P317a R2 negative controls: boolean/empty if:, parenthesized || smuggling, expression/job continue-on-error
  for (const [label, repl] of [
    ['boolean job if: false', 'if: false'],
    ['empty job if: ""', 'if: ""'],
    [
      'parenthesized false && (... || merge_group || false)',
      "if: false && (github.event_name == 'pull_request' || github.event_name == 'merge_group' || false)",
    ],
    [
      'negated !(pull_request || merge_group || false)',
      "if: ${{ !(github.event_name == 'pull_request' || github.event_name == 'merge_group' || false) }}",
    ],
  ]) {
    const mutated = {
      ...baseline,
      '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
        "if: github.event_name == 'pull_request' || github.event_name == 'merge_group'",
        repl,
      ),
    };
    assert.ok(
      mergeQueueProblems(mutated).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
      `${label} must fail`,
    );
  }

  const emptyStepIf = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      '      - name: Run divergence check\n        id: check',
      '      - name: Run divergence check\n        id: check\n        if: ""',
    ),
  };
  assert.ok(
    mergeQueueProblems(emptyStepIf).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'empty step `if: ""` must fail',
  );

  const jobContinueOnError = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      '    name: Check divergence vs main (PR)',
      '    name: Check divergence vs main (PR)\n    continue-on-error: true',
    ),
  };
  assert.ok(
    mergeQueueProblems(jobContinueOnError).some((e) => e.includes('no divergence-checking job that runs on merge_group')),
    'job-level continue-on-error: true must fail',
  );

  const exprContinueOnFailStep = {
    ...baseline,
    '.github/workflows/branch-divergence.yml': baseline['.github/workflows/branch-divergence.yml'].replace(
      "      - name: Fail when thresholds exceeded\n        if: steps.check.outputs.status != '0'",
      "      - name: Fail when thresholds exceeded\n        if: steps.check.outputs.status != '0'\n        continue-on-error: ${{ github.event_name == 'merge_group' }}",
    ),
  };
  assert.ok(
    mergeQueueProblems(exprContinueOnFailStep).some((e) => e.includes('unconditional merge_group fail step')),
    'expression-valued continue-on-error on fail step must fail',
  );
});

test('MQ-06 (P317a): check-merge-group-divergence.sh enforces Rule 5 per queued PR and fails closed on invalid ranges', () => {
  const repoRoot = process.cwd();
  const mgScript = path.join(repoRoot, 'scripts', 'ci', 'check-merge-group-divergence.sh');
  const divScript = path.join(repoRoot, 'scripts', 'check-branch-divergence.sh');
  assert.equal(fs.existsSync(mgScript), true, `missing helper script ${mgScript}`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p317a-mg-div-'));
  try {
    const git = (...args) =>
      execFileSync(
        'git',
        ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
        { cwd: tmp, encoding: 'utf8' },
      ).trim();

    const commitFiles = (prefix, count, msg) => {
      for (let i = 0; i < count; i += 1) {
        fs.writeFileSync(path.join(tmp, `${prefix}-${i}.txt`), `${msg}-${i}\n`);
      }
      git('add', '.');
      git('commit', '-m', msg);
    };

    git('init', '-b', 'main');
    fs.writeFileSync(path.join(tmp, 'base.txt'), 'base\n');
    git('add', '.');
    git('commit', '-m', 'base');
    const oldSha = git('rev-parse', 'HEAD');
    fs.writeFileSync(path.join(tmp, 'base2.txt'), 'base2\n');
    git('add', '.');
    git('commit', '-m', 'base2');
    const baseSha = git('rev-parse', 'HEAD');

    // PR 1: 3 files (within threshold of 4 files)
    git('checkout', '-b', 'pr-1', baseSha);
    commitFiles('pr1', 3, 'pr1 work');
    const pr1Head = git('rev-parse', 'HEAD');

    // PR 2: 3 different files (within threshold of 4 files; combined with PR 1 is 6 > 4)
    git('checkout', '-b', 'pr-2', baseSha);
    commitFiles('pr2', 3, 'pr2 work');
    const pr2Head = git('rev-parse', 'HEAD');

    // PR 3: 5 files (exceeds threshold of 4 files)
    git('checkout', '-b', 'pr-3-bad', baseSha);
    commitFiles('pr3', 5, 'pr3 too many files');
    const pr3Head = git('rev-parse', 'HEAD');

    // Merge queue entry: single compliant PR (pr-1)
    git('checkout', '-b', 'mq-single-ok', baseSha);
    git('merge', '--no-ff', '--no-edit', pr1Head);
    const mqSingleOk = git('rev-parse', 'HEAD');

    // Merge queue batch: two compliant PRs (pr-1 + pr-2 = 6 total files, each 3 <= 4)
    git('checkout', '-b', 'mq-batch-ok', mqSingleOk);
    git('merge', '--no-ff', '--no-edit', pr2Head);
    const mqBatchOk = git('rev-parse', 'HEAD');

    // Merge queue batch with one offender (pr-1 compliant + pr-3 exceeds 4 files)
    git('checkout', '-b', 'mq-batch-bad', mqSingleOk);
    git('merge', '--no-ff', '--no-edit', pr3Head);
    const mqBatchBad = git('rev-parse', 'HEAD');

    // Linear (non-merge) commits exceeding threshold (5 files > 4)
    git('checkout', '-b', 'mq-linear-bad', baseSha);
    commitFiles('lin', 5, 'linear 5 files');
    const mqLinearBad = git('rev-parse', 'HEAD');

    // Evil/synthetic merge commit (-p baseSha -p oldSha) adding 6 extra files in merge tree
    git('checkout', '-b', 'mq-evil-merge', baseSha);
    for (let i = 0; i < 6; i += 1) {
      fs.writeFileSync(path.join(tmp, `evil-${i}.txt`), `evil-${i}\n`);
    }
    git('add', '.');
    const evilTree = git('write-tree');
    const mqEvilMerge = git('commit-tree', evilTree, '-p', baseSha, '-p', oldSha, '-m', 'evil merge');

    const runMg = (env) =>
      spawnSync('bash', [mgScript], {
        cwd: tmp,
        encoding: 'utf8',
        env: {
          ...process.env,
          CHECK_BRANCH_DIVERGENCE_BIN: divScript,
          MAX_COMMITS: '5',
          MAX_FILES: '4',
          MAX_LINES: '0',
          ...env,
        },
      });

    // 1. Single compliant PR passes and produces valid JSON (1 parent entry + 1 merge_tree entry)
    const r1 = runMg({ BASE_SHA: baseSha, HEAD_SHA: mqSingleOk });
    assert.equal(r1.status, 0, `single compliant merge_group must pass: ${r1.stdout}\n${r1.stderr}`);
    const j1 = JSON.parse(fs.readFileSync(path.join(tmp, 'divergence.json'), 'utf8'));
    assert.equal(j1.status, 'ok');
    assert.equal(j1.entries.filter((e) => e.kind !== 'merge_tree').length, 1);
    assert.equal(j1.entries.filter((e) => e.kind === 'merge_tree').length, 1);

    // 2. Two batched compliant PRs pass (each 3 <= 4, not falsely penalized for combined 6 > 4)
    const r2 = runMg({ BASE_SHA: baseSha, HEAD_SHA: mqBatchOk });
    assert.equal(r2.status, 0, `batched compliant merge_group must pass: ${r2.stdout}\n${r2.stderr}`);
    const j2 = JSON.parse(fs.readFileSync(path.join(tmp, 'divergence.json'), 'utf8'));
    assert.equal(j2.status, 'ok');
    assert.equal(j2.entries.filter((e) => e.kind !== 'merge_tree').length, 2);
    assert.equal(j2.entries.filter((e) => e.kind === 'merge_tree').length, 2);

    // 3. Batch containing an oversized PR fails closed (exit 1)
    const r3 = runMg({ BASE_SHA: baseSha, HEAD_SHA: mqBatchBad });
    assert.equal(r3.status, 1, `batch with oversized PR must fail with exit 1; got ${r3.status}`);

    // 4. Linear non-merge queue exceeding threshold fails closed (exit 1)
    const r4 = runMg({ BASE_SHA: baseSha, HEAD_SHA: mqLinearBad });
    assert.equal(r4.status, 1, `linear oversized merge_group must fail with exit 1; got ${r4.status}`);

    // 5. Evil/synthetic merge commit adding files in its own tree fails closed (exit 1)
    const rEvil = runMg({ BASE_SHA: baseSha, HEAD_SHA: mqEvilMerge });
    assert.equal(rEvil.status, 1, `evil merge adding >MAX_FILES in merge tree must fail with exit 1; got ${rEvil.status}`);

    // 5b. CI-Wave 3: A compliant PR (1 commit, 2 files) branched >MAX_COMMITS commits behind
    // an advanced main (simulating a long merge queue wait) passes, while a PR with >MAX_COMMITS
    // commits of its own still fails closed (exit 1).
    git('reset', '--hard', oldSha);
    git('checkout', '-b', 'pr-stale-ok', oldSha);
    git('clean', '-fd');
    commitFiles('staleok', 2, 'small compliant pr from earlier main');
    const prStaleOkHead = git('rev-parse', 'HEAD');

    git('checkout', '-b', 'main-advanced', baseSha);
    for (let i = 0; i < 6; i += 1) {
      commitFiles(`adv-${i}`, 1, `unrelated merged pr ${i}`);
    }
    const advBaseSha = git('rev-parse', 'HEAD');
    git('checkout', '-b', 'mq-stale-ok', advBaseSha);
    git('merge', '--no-ff', '--no-edit', prStaleOkHead);
    const mqStaleOk = git('rev-parse', 'HEAD');

    const rStaleOk = runMg({ BASE_SHA: advBaseSha, HEAD_SHA: mqStaleOk });
    assert.equal(
      rStaleOk.status,
      0,
      `compliant PR queued behind >MAX_COMMITS unrelated merges on main must pass: ${rStaleOk.stdout}\n${rStaleOk.stderr}`,
    );

    git('checkout', '-b', 'pr-too-many-commits', advBaseSha);
    for (let i = 0; i < 6; i += 1) {
      commitFiles(`many-${i}`, 1, `pr commit ${i}`);
    }
    const prTooManyHead = git('rev-parse', 'HEAD');
    git('checkout', '-b', 'mq-too-many-commits', advBaseSha);
    git('merge', '--no-ff', '--no-edit', prTooManyHead);
    const mqTooMany = git('rev-parse', 'HEAD');

    const rTooMany = runMg({ BASE_SHA: advBaseSha, HEAD_SHA: mqTooMany });
    assert.equal(rTooMany.status, 1, `PR with >MAX_COMMITS commits of its own must still fail with exit 1; got ${rTooMany.status}`);

    // 6. Fail closed on missing, all-zero, unknown, empty-range, non-ancestor, or octal threshold inputs
    for (const [label, env] of [
      ['missing BASE_SHA', { BASE_SHA: '', HEAD_SHA: mqSingleOk }],
      ['missing HEAD_SHA', { BASE_SHA: baseSha, HEAD_SHA: '' }],
      ['all-zero BASE_SHA', { BASE_SHA: '0'.repeat(40), HEAD_SHA: mqSingleOk }],
      ['unknown HEAD_SHA', { BASE_SHA: baseSha, HEAD_SHA: 'f'.repeat(40) }],
      ['empty range', { BASE_SHA: baseSha, HEAD_SHA: baseSha }],
      ['reversed non-ancestor', { BASE_SHA: mqSingleOk, HEAD_SHA: baseSha }],
      ['leading-zero octal MAX_FILES', { BASE_SHA: baseSha, HEAD_SHA: mqSingleOk, MAX_FILES: '010' }],
    ]) {
      const res = runMg(env);
      assert.equal(res.status, 2, `${label} must fail closed with exit 2; got ${res.status}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('MQ-07: Multi-Chat PR Convergence Conductor enforces label contract, hold-for-audit hard stop, and merge-queue-only admission', async () => {
  const repoRoot = process.cwd();
  const wfPath = path.join(repoRoot, '.github', 'workflows', 'pr-convergence-conductor.yml');
  const scriptPath = path.join(repoRoot, 'scripts', 'ci', 'pr-convergence-conductor.mjs');

  assert.equal(fs.existsSync(wfPath), true, 'pr-convergence-conductor.yml must exist');
  assert.equal(fs.existsSync(scriptPath), true, 'pr-convergence-conductor.mjs must exist');

  const wf = fs.readFileSync(wfPath, 'utf8');
  const script = fs.readFileSync(scriptPath, 'utf8');

  assert.match(wf, /group:\s*keyflow-pr-convergence-conductor/, 'workflow must declare constant single-writer concurrency lock');
  assert.match(wf, /cancel-in-progress:\s*false/, 'workflow must not cancel in-progress convergence runs');
  assert.doesNotMatch(wf, /--admin/, 'workflow must NEVER use --admin merge bypass');
  assert.doesNotMatch(script, /--admin/, 'conductor script must NEVER use --admin merge bypass');
  assert.match(script, /enqueuePullRequest/, 'conductor must admit PRs strictly through GitHub Merge Queue');

  const {
    planConvergenceActions,
    LABEL_AUTO_CONVERGE,
    LABEL_HOLD_FOR_AUDIT,
    LABEL_NEEDS_CONFLICT_RESOLUTION,
  } = await import('./pr-convergence-conductor.mjs');

  const plan = planConvergenceActions(
    [
      // Ready PRs from diverse branch prefixes should enqueue in FIFO order
      { number: 702, baseRefName: 'main', headRefName: 'genesis/kg01', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      { number: 701, baseRefName: 'main', headRefName: 'wave-d/d01', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      // Negative control 1: hold-for-audit MUST block even when auto-converge is also set
      { number: 703, baseRefName: 'main', headRefName: 'u05-r1/fix', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE, LABEL_HOLD_FOR_AUDIT] },
      // Negative control 2: draft PR MUST NOT enqueue
      { number: 704, baseRefName: 'main', headRefName: 'feat/wip', isDraft: true, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      // Negative control 3: unlabeled PR MUST NOT enqueue
      { number: 705, baseRefName: 'main', headRefName: 'feat/unlabeled', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [] },
      // Negative control 4: already queued PR MUST NOT double-enqueue
      { number: 706, baseRefName: 'main', headRefName: 'feat/queued', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: true, labels: [LABEL_AUTO_CONVERGE] },
      // Negative control 5: non-main stacked PR MUST NOT be touched
      { number: 707, baseRefName: 'genesis/kg01', headRefName: 'genesis/kg02', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      // Negative control 6: CONFLICTING PR gets labeled needs-conflict-resolution, NEVER enqueued
      { number: 708, baseRefName: 'main', headRefName: 'genesis/kg04', isDraft: false, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      // Negative control 7: in-progress CI MUST NEVER be interrupted by update-branch
      { number: 709, baseRefName: 'main', headRefName: 'fix/running-ci', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE], hasPendingChecks: true },
      // Throttled update-branch (when opt-in allowUpdateBranch=true): 3 stale PRs with maxUpdatesPerRun=2 -> only 2 updated
      { number: 710, baseRefName: 'main', headRefName: 'fix/stale-1', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      { number: 711, baseRefName: 'main', headRefName: 'fix/stale-2', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE], isBehindBase: true, hasFailedChecks: true },
      { number: 712, baseRefName: 'main', headRefName: 'fix/stale-3', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
      // Already labeled needs-conflict-resolution should not be re-labeled
      { number: 713, baseRefName: 'main', headRefName: 'fix/dirty', isDraft: false, mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE, LABEL_NEEDS_CONFLICT_RESOLUTION] },
    ],
    { maxUpdatesPerRun: 2, allowUpdateBranch: true },
  );

  assert.deepEqual(plan.enqueue, [701, 702], 'only non-draft, CLEAN, auto-converge main PRs without hold-for-audit should enqueue in FIFO order');
  assert.deepEqual(plan.markConflicting, [708], 'only unlabeled conflicting PRs should be marked needs-conflict-resolution');
  assert.deepEqual(plan.updateBranch, [710, 711], 'stale-base branch updates must skip active CI (#709) and cap at maxUpdatesPerRun');

  // Default safe mode (allowUpdateBranch omitted/false) must NEVER call update-branch with GITHUB_TOKEN
  const defaultSafePlan = planConvergenceActions([
    { number: 710, baseRefName: 'main', headRefName: 'fix/stale-1', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND', isInMergeQueue: false, labels: [LABEL_AUTO_CONVERGE] },
  ]);
  assert.deepEqual(defaultSafePlan.updateBranch, [], 'default safe mode must not invoke GITHUB_TOKEN update-branch (which does not re-trigger CI)');
});

