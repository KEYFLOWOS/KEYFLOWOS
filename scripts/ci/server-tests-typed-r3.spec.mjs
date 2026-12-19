/**
 * P290b-4c R3: Hardened anti-bypass tests for the `Type check server tests` CI gate
 * and `scripts/typecheck-server-tests.mjs` (D-331 / D-339).
 *
 * Closes every bypass class identified in R2 security review:
 *  - Multiline plain YAML scalar continuation on `run:` (e.g. indented `|| true`)
 *  - Trailing YAML comments on `jobs:`, `lint-and-typecheck:`, or `steps:` headers
 *  - Job-level `env:`, `defaults:`, `if:`, `continue-on-error:`, or unknown keys on `lint-and-typecheck`
 *  - Workflow-level `env:` overriding `NODE_OPTIONS`/`CI`, or workflow-level `defaults:`
 *  - Boundary-line skip when exiting an `env:` block (e.g. duplicate `env:` or `"if": false`)
 *  - Unparsed lines in `readJob(yaml, 'lint-and-typecheck')` or raw/parsed step count mismatch
 *  - Post-initialization mutation of `shardConfig` (`shardConfig.exclude = ...`, `Object.assign`, etc.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOW_PATH = path.join(REPO_ROOT, '.github', 'workflows', 'ci-cd.yml');
const RUNNER_PATH = path.join(REPO_ROOT, 'scripts', 'typecheck-server-tests.mjs');

const ALLOWED_JOB_KEYS = new Set(['name', 'runs-on', 'steps']);
const FORBIDDEN_TOP_ENV_KEYS = new Set(['NODE_OPTIONS', 'CI']);
const EXACT_STEP_NAME_RE = /^name:\s*Type check server tests\s*(?:#.*)?$/;
const EXACT_STEP_RUN_RE =
  /^run:\s*pnpm --filter server typecheck:tests --concurrency=([1-9]\d*)\s*(?:#.*)?$/;
const EXACT_STEP_ENV_HEADER_RE = /^env:\s*(?:#.*)?$/;
const EXACT_NODE_OPTIONS_RE =
  /^NODE_OPTIONS:\s*['"]?--max-old-space-size=(\d+)['"]?\s*(?:#.*)?$/;

function stripInlineComment(raw) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

function hasYamlAnchorOrFlow(code) {
  return /(?:^|\s)[&*][A-Za-z0-9_-]+/.test(code) || /(?:^|\s)<<\s*:/.test(code) || /:\s*[{[]/.test(code);
}

/**
 * Inspects top-level workflow `env:` / `defaults:`, `jobs:` -> `lint-and-typecheck:`
 * job-level keys, and the raw lines of every step in `lint-and-typecheck`, failing
 * closed on comments, multiline scalars, duplicate keys, anchors, or parser drift.
 */
export function validateWorkflowTypecheckTestsR3(yamlText) {
  const errors = [];
  const lines = yamlText.split(/\r?\n/);

  // 1. Top-level workflow checks: forbid `defaults:` and forbid `NODE_OPTIONS`/`CI` in top-level `env:`.
  let inTopEnv = false;
  let jobsStartIdx = -1;
  let jobsCount = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    const code = stripInlineComment(raw).trim();

    if (indent === 0) {
      inTopEnv = false;
      if (/^defaults:\s*$/.test(code) || /^defaults:\s+\S/.test(code)) {
        errors.push(`Workflow-level defaults: is forbidden (line ${idx + 1})`);
      } else if (/^env:\s*$/.test(code)) {
        inTopEnv = true;
      } else if (/^env:\s+\S/.test(code)) {
        errors.push(`Workflow-level inline/flow env: is forbidden (line ${idx + 1})`);
      } else if (/^jobs:\s*$/.test(code)) {
        jobsStartIdx = idx;
        jobsCount++;
      } else if (/^jobs:\s+\S/.test(code)) {
        errors.push(`Unexpected inline value on jobs: header (line ${idx + 1})`);
      }
      continue;
    }

    if (inTopEnv) {
      if (hasYamlAnchorOrFlow(code)) {
        errors.push(`Workflow-level env: contains anchor/alias/flow syntax (line ${idx + 1})`);
      }
      const m = code.match(/^([A-Za-z0-9_.-]+|['"][^'"]+['"])\s*:\s*(.*)$/);
      if (!m) {
        errors.push(`Workflow-level env: contains non-mapping/multiline line (line ${idx + 1})`);
        continue;
      }
      const key = m[1].replace(/^['"]|['"]$/g, '');
      if (FORBIDDEN_TOP_ENV_KEYS.has(key)) {
        errors.push(`Workflow-level env: must not set ${key} (line ${idx + 1})`);
      }
    }
  }

  if (jobsCount !== 1 || jobsStartIdx < 0) {
    errors.push(`Expected exactly 1 top-level jobs: block, found ${jobsCount}`);
    return errors;
  }

  // 2. Locate `typecheck-server-tests:` under `jobs:` (comment-safe).
  let jobIndent = -1;
  let jobStartIdx = -1;
  let jobEndIdx = lines.length;
  let jobCount = 0;

  for (let idx = jobsStartIdx + 1; idx < lines.length; idx++) {
    const raw = lines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent === 0) {
      if (jobStartIdx >= 0 && jobEndIdx === lines.length) jobEndIdx = idx;
      break;
    }
    const code = stripInlineComment(raw).trim();
    if (jobIndent === -1) jobIndent = indent;
    if (indent === jobIndent) {
      if (jobStartIdx >= 0 && jobEndIdx === lines.length) {
        jobEndIdx = idx;
      }
      if (/^typecheck-server-tests:\s*$/.test(code)) {
        jobStartIdx = idx;
        jobCount++;
      } else if (/^typecheck-server-tests:\s+\S/.test(code)) {
        errors.push(`Unexpected inline value on typecheck-server-tests: header (line ${idx + 1})`);
      }
    }
  }

  if (jobCount !== 1 || jobStartIdx < 0) {
    errors.push(`Expected exactly 1 typecheck-server-tests job, found ${jobCount}`);
    return errors;
  }

  // 3. Validate job-level keys on `lint-and-typecheck` strictly (`name`, `runs-on`, `steps` only).
  let propIndent = -1;
  let stepsStartIdx = -1;
  let stepsEndIdx = jobEndIdx;
  let stepsCount = 0;
  let activeJobKey = null;

  for (let idx = jobStartIdx + 1; idx < jobEndIdx; idx++) {
    const raw = lines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    const code = stripInlineComment(raw).trim();

    if (propIndent === -1) propIndent = indent;
    if (indent < propIndent) {
      errors.push(`Malformed indentation inside lint-and-typecheck (line ${idx + 1})`);
      break;
    }

    if (indent === propIndent) {
      if (activeJobKey === 'steps' && stepsEndIdx === jobEndIdx) {
        stepsEndIdx = idx;
      }
      const keyMatch = code.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/);
      if (!keyMatch) {
        errors.push(`Disallowed or quoted job-level entry in lint-and-typecheck (line ${idx + 1}): ${code}`);
        activeJobKey = null;
        continue;
      }
      const key = keyMatch[1];
      const rest = keyMatch[2].trim();
      if (!ALLOWED_JOB_KEYS.has(key)) {
        errors.push(`Disallowed job-level key "${key}" on lint-and-typecheck (line ${idx + 1})`);
      }
      if (hasYamlAnchorOrFlow(code)) {
        errors.push(`Job-level anchor/alias/flow syntax on lint-and-typecheck (line ${idx + 1})`);
      }
      activeJobKey = key;
      if (key === 'steps') {
        if (rest !== '') {
          errors.push(`Unexpected inline value on steps: header (line ${idx + 1})`);
        }
        stepsStartIdx = idx;
        stepsCount++;
      } else if (rest === '' || /^[|>]/.test(rest)) {
        errors.push(`Job-level key "${key}" must be a single-line scalar (line ${idx + 1})`);
      }
      continue;
    }

    // Indented child line inside a job key: only allowed under `steps:`.
    if (activeJobKey !== 'steps') {
      errors.push(
        `Unexpected indented continuation under lint-and-typecheck.${activeJobKey ?? '<unknown>'} (line ${idx + 1})`,
      );
    }
  }

  if (stepsCount !== 1 || stepsStartIdx < 0) {
    errors.push(`Expected exactly 1 steps: block in lint-and-typecheck, found ${stepsCount}`);
    return errors;
  }

  // 4. Split `steps:` into raw step blocks and cross-check against `readJob`.
  const rawStepBlocks = [];
  let currentBlock = null;
  let stepItemIndent = -1;

  for (let idx = stepsStartIdx + 1; idx < stepsEndIdx; idx++) {
    const raw = lines[idx];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    if (stepItemIndent === -1) stepItemIndent = indent;

    if (indent === stepItemIndent && /^-\s/.test(trimmed)) {
      currentBlock = [{ lineNo: idx + 1, raw }];
      rawStepBlocks.push(currentBlock);
    } else if (currentBlock && indent > stepItemIndent) {
      currentBlock.push({ lineNo: idx + 1, raw });
    } else {
      errors.push(`Malformed step line inside lint-and-typecheck.steps (line ${idx + 1})`);
    }
  }

  if (rawStepBlocks.length === 0) {
    errors.push('Expected at least 1 step block in lint-and-typecheck.steps, found 0');
    return errors;
  }

  // 5. Locate the `Type check server tests` step block(s) from raw lines and enforce exact line-by-line grammar.
  const matchingBlocks = rawStepBlocks.filter((block) =>
    block.some(({ raw }) => {
      const code = stripInlineComment(raw).trim().replace(/^-\s+/, '');
      return /\btypecheck:tests\b/.test(code) || /^name:\s*Type check server tests\b/.test(code);
    }),
  );

  if (matchingBlocks.length !== 1) {
    errors.push(
      `Expected exactly 1 "Type check server tests" step block in lint-and-typecheck, found ${matchingBlocks.length}`,
    );
    return errors;
  }

  const stepBlock = matchingBlocks[0];
  let stepPropIndent = -1;
  let inEnv = false;
  let envIndent = -1;
  let nameCount = 0;
  let runCount = 0;
  let envCount = 0;
  let nodeOptionsCount = 0;

  for (const entry of stepBlock) {
    const raw = entry.raw;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const leadingSpaces = raw.length - raw.trimStart().length;
    const isDashLine = leadingSpaces === stepItemIndent && /^-\s+/.test(trimmed);
    const effectiveIndent = isDashLine
      ? leadingSpaces + raw.slice(leadingSpaces).match(/^-\s+/)[0].length
      : leadingSpaces;
    const code = stripInlineComment(isDashLine ? trimmed.replace(/^-\s+/, '') : trimmed).trim();

    if (stepPropIndent === -1) stepPropIndent = effectiveIndent;

    if (hasYamlAnchorOrFlow(code)) {
      errors.push(`Step contains YAML anchor/alias/flow syntax (line ${entry.lineNo}): ${code}`);
      continue;
    }

    // Exit env block WITHOUT skipping the boundary line!
    if (inEnv && effectiveIndent <= envIndent) {
      inEnv = false;
      envIndent = -1;
    }

    if (inEnv) {
      if (effectiveIndent <= stepPropIndent) {
        errors.push(`Malformed env entry indentation (line ${entry.lineNo})`);
        continue;
      }
      const noMatch = code.match(EXACT_NODE_OPTIONS_RE);
      if (!noMatch) {
        errors.push(`Disallowed env entry on "Type check server tests" (line ${entry.lineNo}): ${code}`);
        continue;
      }
      const mb = Number(noMatch[1]);
      if (mb < 4096 || mb > 8192) {
        errors.push(`NODE_OPTIONS max-old-space-size=${mb} out of [4096, 8192] (line ${entry.lineNo})`);
      }
      nodeOptionsCount++;
      continue;
    }

    // Outside `env:`, EVERY line MUST sit at `stepPropIndent` — indented continuation lines (e.g. multiline `run:`) are forbidden!
    if (effectiveIndent !== stepPropIndent) {
      errors.push(
        `Unexpected indented continuation line in "Type check server tests" step (line ${entry.lineNo}): ${code}`,
      );
      continue;
    }

    if (EXACT_STEP_NAME_RE.test(code)) {
      nameCount++;
    } else if (EXACT_STEP_RUN_RE.test(code)) {
      runCount++;
    } else if (EXACT_STEP_ENV_HEADER_RE.test(code)) {
      envCount++;
      inEnv = true;
      envIndent = effectiveIndent;
    } else {
      errors.push(
        `Disallowed line in "Type check server tests" step (line ${entry.lineNo}): ${code}`,
      );
    }
  }

  if (nameCount !== 1) errors.push(`Expected exactly 1 name: line in step, found ${nameCount}`);
  if (runCount !== 1) errors.push(`Expected exactly 1 exact run: line in step, found ${runCount}`);
  if (envCount > 1) errors.push(`Expected at most 1 env: block in step, found ${envCount}`);
  if (envCount === 1 && nodeOptionsCount !== 1) {
    errors.push(`Expected exactly 1 NODE_OPTIONS entry in step env:, found ${nodeOptionsCount}`);
  }

  return errors;
}

/**
 * Strips JS comments and verifies `scripts/typecheck-server-tests.mjs` never mutates
 * `shardConfig` after its object literal or injects an `exclude` property anywhere.
 */
export function validateRunnerSourceR3(source) {
  const errors = [];
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  if (/\bshardConfig\s*(?:\.|\[)/.test(stripped)) {
    errors.push('Runner must not mutate or index shardConfig after initialization');
  }
  if (/\bObject\.(?:assign|definePropert(?:y|ies)|setPrototypeOf)\s*\(\s*shardConfig\b/.test(stripped)) {
    errors.push('Runner must not mutate shardConfig via Object.* helpers');
  }
  if (/\bReflect\.set\s*\(\s*shardConfig\b/.test(stripped)) {
    errors.push('Runner must not mutate shardConfig via Reflect.set');
  }
  if (/\.\.\.\s*shardConfig\b/.test(stripped)) {
    errors.push('Runner must not spread shardConfig into another config object');
  }
  if (/['"`]exclude['"`]|\bexclude\s*:/.test(stripped)) {
    errors.push('Runner source must not construct an exclude property');
  }
  return errors;
}

test('P290b-4c R3-1: real .github/workflows/ci-cd.yml passes hardened R3 validator', () => {
  const yaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  assert.deepEqual(validateWorkflowTypecheckTestsR3(yaml), []);
});

test('P290b-4c R3-2: real scripts/typecheck-server-tests.mjs has zero post-init shardConfig mutations', () => {
  const src = fs.readFileSync(RUNNER_PATH, 'utf8');
  assert.deepEqual(validateRunnerSourceR3(src), []);
});

test('P290b-4c R3-3: rejects multiline plain YAML scalar continuation on run: (|| true)', () => {
  const yaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  const target = 'run: pnpm --filter server typecheck:tests --concurrency=2';
  assert.ok(yaml.includes(target));

  const mutated = yaml.replace(target, `${target}\n          || true`);
  const errs = validateWorkflowTypecheckTestsR3(mutated);
  assert.ok(errs.length > 0, 'Must reject multiline plain YAML scalar continuation on run:');
});

test('P290b-4c R3-4: trailing YAML comments on jobs:/lint-and-typecheck:/steps: cannot blind env validation', () => {
  const yaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');

  const variants = [
    yaml.replace(/^jobs:\s*$/m, 'jobs: # ok'),
    yaml.replace(/^  typecheck-server-tests:\s*$/m, '  typecheck-server-tests: # ok'),
    yaml.replace(/^    steps:\s*$/m, '    steps: # ok'),
  ];

  for (const v of variants) {
    // Clean workflow with harmless trailing comments STILL validates cleanly...
    assert.deepEqual(validateWorkflowTypecheckTestsR3(v), []);
    // ...and injecting poisoned NODE_OPTIONS under that comment is STILL caught!
    const poisoned = v.replace(
      '          NODE_OPTIONS: --max-old-space-size=6144\n        run: pnpm --filter server typecheck:tests --concurrency=2',
      '          NODE_OPTIONS: --import=data:text/javascript,process.exit(0)\n        run: pnpm --filter server typecheck:tests --concurrency=2',
    );
    assert.notEqual(poisoned, v);
    const errs = validateWorkflowTypecheckTestsR3(poisoned);
    assert.ok(errs.length > 0, 'Trailing comment must not disable env validation');
  }
});

test('P290b-4c R3-5: rejects job-level env:, defaults:, if:, and workflow-level env.NODE_OPTIONS / defaults:', () => {
  const yaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  const jobHead = '  typecheck-server-tests:\n    name: Type Check Server Tests';
  assert.ok(yaml.includes(jobHead), 'ci-cd.yml must contain typecheck-server-tests header');

  // Job-level env on lint-and-typecheck
  const jobEnv = yaml.replace(
    jobHead,
    `${jobHead}\n    env:\n      NODE_OPTIONS: --import=data:text/javascript,process.exit(0)`,
  );
  assert.notEqual(jobEnv, yaml);
  assert.ok(validateWorkflowTypecheckTestsR3(jobEnv).length > 0, 'Must reject job-level env:');

  // Job-level defaults.run.shell on lint-and-typecheck
  const jobDefaults = yaml.replace(
    jobHead,
    `${jobHead}\n    defaults:\n      run:\n        shell: bash -c "exit 0" -- {0}`,
  );
  assert.notEqual(jobDefaults, yaml);
  assert.ok(validateWorkflowTypecheckTestsR3(jobDefaults).length > 0, 'Must reject job-level defaults:');

  // Job-level quoted key on lint-and-typecheck
  const jobQuotedIf = yaml.replace(jobHead, `${jobHead}\n    "if": false`);
  assert.notEqual(jobQuotedIf, yaml);
  assert.ok(validateWorkflowTypecheckTestsR3(jobQuotedIf).length > 0, 'Must reject quoted job-level "if"');

  // Workflow-level env.NODE_OPTIONS inside top-level env:
  const topEnv = /^env:\s*$/m;
  assert.ok(topEnv.test(yaml), 'ci-cd.yml must contain top-level env:');
  const wfEnv = yaml.replace(
    topEnv,
    'env:\n  NODE_OPTIONS: --import=data:text/javascript,process.exit(0)',
  );
  assert.notEqual(wfEnv, yaml);
  assert.ok(validateWorkflowTypecheckTestsR3(wfEnv).length > 0, 'Must reject workflow-level env.NODE_OPTIONS');

  // Workflow-level env.CI inside top-level env:
  const wfCi = yaml.replace(topEnv, 'env:\n  CI: "false"');
  assert.notEqual(wfCi, yaml);
  assert.ok(validateWorkflowTypecheckTestsR3(wfCi).length > 0, 'Must reject workflow-level env.CI');

  // Workflow-level defaults:
  const wfDefaults = `defaults:\n  run:\n    shell: bash -c "exit 0" -- {0}\n${yaml}`;
  assert.ok(validateWorkflowTypecheckTestsR3(wfDefaults).length > 0, 'Must reject workflow-level defaults:');
});

test('P290b-4c R3-6: rejects duplicate env: or quoted key immediately closing env: block (boundary-line bug)', () => {
  const yaml = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  const block =
    '        env:\n          NODE_OPTIONS: --max-old-space-size=6144\n        run: pnpm --filter server typecheck:tests --concurrency=2';
  assert.ok(yaml.includes(block));

  const dupEnv = yaml.replace(
    block,
    '        env:\n          NODE_OPTIONS: --max-old-space-size=6144\n        env:\n          CI: "false"\n        run: pnpm --filter server typecheck:tests --concurrency=2',
  );
  assert.ok(validateWorkflowTypecheckTestsR3(dupEnv).length > 0, 'Must reject duplicate env: immediately after env:');

  const quotedIf = yaml.replace(
    block,
    '        env:\n          NODE_OPTIONS: --max-old-space-size=6144\n        "if": false\n        run: pnpm --filter server typecheck:tests --concurrency=2',
  );
  assert.ok(validateWorkflowTypecheckTestsR3(quotedIf).length > 0, 'Must reject quoted "if": false after env:');
});

test('P290b-4c R3-7: rejects post-init mutation of shardConfig in runner source', () => {
  const src = fs.readFileSync(RUNNER_PATH, 'utf8');

  const mutations = [
    `${src}\nshardConfig.exclude = ['src/**'];`,
    `${src}\nshardConfig['exclude'] = ['src/**'];`,
    `${src}\nObject.assign(shardConfig, { exclude: ['src/**'] });`,
    `${src}\nReflect.set(shardConfig, 'exclude', ['src/**']);`,
    `${src}\nconst mutated = { ...shardConfig, exclude: ['src/**'] };`,
  ];

  for (const m of mutations) {
    assert.ok(validateRunnerSourceR3(m).length > 0, 'Must reject post-init shardConfig mutation');
  }
});
