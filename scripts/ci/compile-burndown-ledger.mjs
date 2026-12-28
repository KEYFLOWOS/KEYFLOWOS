#!/usr/bin/env node
// SE-09: Universal Live Burn-Down List & Ever-Evolving Session Ledger Compiler.
// Pure Node 22 ESM, zero third-party dependencies (D-403), LLM_DISABLED=1 deterministic.
//
// Compiles ONE authoritative human + AI front-door burn-down board (`architecture/LIVE-BURNDOWN-AND-LEDGER.md`
// and `architecture/LIVE-BURNDOWN-AND-LEDGER.json`) from live codebase measurements so EVERY chat opened
// anywhere (Antigravity, Claude Code, Claude Web, ChatGPT, Codex, KEY) starts from the exact same ground truth.
//
// Usage:
//   node scripts/ci/compile-burndown-ledger.mjs --write
//   node scripts/ci/compile-burndown-ledger.mjs --check
//   node scripts/ci/compile-burndown-ledger.mjs --json

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measure as measureLedgers } from '../os/ledger-sizes.mjs';
import { scanNestModulesGraph } from './module-dag-lib.mjs';
import { runEnforcementTruthAudit } from './audit-enforcement-truth.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const BURNDOWN_SCHEMA = 'keyflowos.live-burndown-ledger.v1';

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.next',
  '.turbo',
  '.git',
  'coverage',
  '__tests__',
  'test',
  'tests',
  'e2e',
]);

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function countLines(src) {
  if (!src) return 0;
  let n = 1;
  for (let i = 0; i < src.length; i += 1) {
    if (src.charCodeAt(i) === 10) n += 1;
  }
  return src.endsWith('\n') ? n - 1 : n;
}

function scanMonolithCounts(rootDir) {
  const counts = {
    serverOver500: 0,
    serverOver1000: 0,
    serverOver2000: 0,
    webOver500: 0,
    webOver1000: 0,
  };
  for (const [base, bucket] of [
    ['apps/server/src', 'server'],
    ['apps/web/src', 'web'],
  ]) {
    const startDir = path.join(rootDir, base);
    if (!fs.existsSync(startDir)) continue;
    const stack = [startDir];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) {
          if (IGNORED_DIRS.has(e.name)) continue;
          stack.push(path.join(dir, e.name));
        } else if (e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/(\.spec\.|\.test\.|\.d\.ts$)/.test(e.name)) {
          const lines = countLines(fs.readFileSync(path.join(dir, e.name), 'utf8'));
          if (bucket === 'server') {
            if (lines > 500) counts.serverOver500 += 1;
            if (lines > 1000) counts.serverOver1000 += 1;
            if (lines > 2000) counts.serverOver2000 += 1;
          } else {
            if (lines > 500) counts.webOver500 += 1;
            if (lines > 1000) counts.webOver1000 += 1;
          }
        }
      }
    }
  }
  return counts;
}

function readV1WorkLedgerSummary(rootDir) {
  const wlPath = path.join(rootDir, 'docs', 'reconstruction', 'WORK-LEDGER.json');
  if (!fs.existsSync(wlPath)) {
    return { available: false, done: 0, inProgress: 0, todo: 0, total: 0 };
  }
  try {
    const wl = JSON.parse(fs.readFileSync(wlPath, 'utf8'));
    const rows = Array.isArray(wl.packets) ? wl.packets : Array.isArray(wl.items) ? wl.items : [];
    let done = 0;
    let inProgress = 0;
    let todo = 0;
    for (const r of rows) {
      const st = String(r.status ?? '').toLowerCase();
      if (st === 'done' || st === 'closed' || st === 'merged') done += 1;
      else if (st === 'in_progress' || st === 'active' || st === 'review') inProgress += 1;
      else todo += 1;
    }
    return { available: true, done, inProgress, todo, total: rows.length };
  } catch {
    return { available: false, done: 0, inProgress: 0, todo: 0, total: 0 };
  }
}

function readOrganismDnaAndCultureSummary(rootDir) {
  const dnaPath = path.join(rootDir, 'architecture', 'ORGANISM-DNA.json');
  const culturePath = path.join(rootDir, 'architecture', 'MISTAKE-AND-DRIFT-LEDGER.json');
  if (!fs.existsSync(dnaPath)) {
    return {
      available: false,
      version: null,
      totalGenes: 0,
      missingRoots: 0,
      serverModulesTotal: 0,
      unmappedServerModules: 0,
      zeroTestServerModules: 0,
      maxZeroTestServerModules: 0,
      cultureLessonsTotal: 0,
      cultureEnforcedGuards: 0,
    };
  }

  const dna = JSON.parse(fs.readFileSync(dnaPath, 'utf8'));
  const genes = Array.isArray(dna.genes) ? dna.genes : [];
  let missingRoots = 0;
  const ownedPaths = [];
  for (const g of genes) {
    for (const p of g.ownedPaths ?? []) {
      const norm = String(p).replace(/\\/g, '/').replace(/\/+$/, '');
      ownedPaths.push(norm);
      if (!fs.existsSync(path.join(rootDir, norm))) missingRoots += 1;
    }
  }

  const modulesDir = path.join(rootDir, 'apps', 'server', 'src', 'modules');
  let serverModulesTotal = 0;
  let unmappedServerModules = 0;
  let zeroTestServerModules = 0;

  if (fs.existsSync(modulesDir)) {
    const dirs = fs
      .readdirSync(modulesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
    serverModulesTotal = dirs.length;

    const hasTestFile = (dir) => {
      const stack = [dir];
      while (stack.length > 0) {
        const cur = stack.pop();
        for (const e of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, e.name);
          if (e.isDirectory()) {
            if (!IGNORED_DIRS.has(e.name) || e.name === '__tests__' || e.name === 'tests') {
              stack.push(full);
            }
          } else if (e.isFile() && /\.(spec|test)\.(ts|tsx|js|mjs)$/.test(e.name)) {
            return true;
          }
        }
      }
      return false;
    };

    for (const modName of dirs) {
      const rel = `apps/server/src/modules/${modName}`;
      const mapped = ownedPaths.some((p) => rel === p || rel.startsWith(`${p}/`));
      if (!mapped) unmappedServerModules += 1;
      if (!hasTestFile(path.join(modulesDir, modName))) zeroTestServerModules += 1;
    }
  }

  let cultureLessonsTotal = 0;
  let cultureEnforcedGuards = 0;
  if (fs.existsSync(culturePath)) {
    try {
      const culture = JSON.parse(fs.readFileSync(culturePath, 'utf8'));
      const lessons = Array.isArray(culture.cultureLessons) ? culture.cultureLessons : [];
      cultureLessonsTotal = lessons.length;
      cultureEnforcedGuards = lessons.filter((l) => l.status === 'ENFORCED').length;
    } catch {
      // Non-fatal
    }
  }

  return {
    available: true,
    version: dna.version ?? '1.0.0',
    totalGenes: genes.length,
    missingRoots,
    serverModulesTotal,
    unmappedServerModules,
    zeroTestServerModules,
    maxZeroTestServerModules: dna.ratchetCeilings?.maxZeroTestServerModules ?? zeroTestServerModules,
    cultureLessonsTotal,
    cultureEnforcedGuards,
  };
}

/**
 * Compiles the complete live burn-down & ever-evolving ledger payload from repo ground truth.
 */
export function compileBurndownLedger(rootDir = REPO_ROOT) {
  const ledgerRun = measureLedgers((rel) => {
    const abs = path.join(rootDir, rel);
    return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  });
  const byName = new Map(ledgerRun.results.map((r) => [r.name, r.value]));
  const dag = scanNestModulesGraph(rootDir);
  const truth = runEnforcementTruthAudit(rootDir);
  const monoliths = scanMonolithCounts(rootDir);
  const v1 = readV1WorkLedgerSummary(rootDir);
  const organismDna = readOrganismDnaAndCultureSummary(rootDir);

  const c = truth.constitutionAudit;

  const zeroDebtLocks = [
    { name: 'Constitution paper-green clauses', value: c.jsonOnlyPaperGreen.length },
    { name: 'Constitution unwired runtime clauses (0 callers)', value: c.unwiredRuntimeFiles.length },
    { name: 'Constitution test/fixture-only productionFiles', value: c.testOrFixtureOnlyProductionFiles.length },
    { name: 'Unscoped tenant Prisma models (acknowledged debt)', value: byName.get('tenant.acknowledged_unscoped') ?? 0 },
    { name: 'Float money columns', value: byName.get('constitution.float_money_columns') ?? 0 },
    { name: 'Unmigrated mutating flow tools', value: byName.get('constitution.unmigrated_mutating_flow_tools') ?? 0 },
    { name: 'Unscoped off-HTTP Prisma files', value: byName.get('constitution.off_http_unscoped_prisma') ?? 0 },
    { name: 'Inline @Body() controllers', value: byName.get('constitution.inline_body_controllers') ?? 0 },
    { name: 'Unguarded schedulers', value: byName.get('constitution.unguarded_schedulers') ?? 0 },
    { name: 'Dead emitted domain events', value: byName.get('events.known_dead') ?? 0 },
    { name: 'Fabricated web screens', value: byName.get('web.known_fabricated') ?? 0 },
    { name: 'Unchecked tRPC routes', value: byName.get('trpc.unchecked') ?? 0 },
    { name: 'Route shadowing allowlist', value: byName.get('routes.shadowing_allow_listed') ?? 0 },
    ...(organismDna.available
      ? [
          { name: 'Organism DNA missing declared roots', value: organismDna.missingRoots },
          { name: 'Organism DNA unmapped NestJS server modules', value: organismDna.unmappedServerModules },
        ]
      : []),
  ];

  const burndownItems = [
    {
      priority: 'P0',
      domain: 'Security & Tenant',
      metric: 'auth.public_handlers',
      liveValue: byName.get('auth.public_handlers') ?? 0,
      ceiling: byName.get('auth.public_handlers') ?? 0,
      target: 0,
      note: 'Review intentional public routes vs auth-hardening candidates',
    },
    {
      priority: 'P0',
      domain: 'Security & Tenant',
      metric: 'tenant.skip_isolation_sites',
      liveValue: byName.get('tenant.skip_isolation_sites') ?? 0,
      ceiling: byName.get('tenant.skip_isolation_sites') ?? 0,
      target: 0,
      note: 'Explicit tenant-isolation bypass sites across server',
    },
    {
      priority: 'P0',
      domain: 'Security & Tenant',
      metric: 'tenant.named_business_allowed_hits',
      liveValue: byName.get('tenant.named_business_allowed_hits') ?? 0,
      ceiling: byName.get('tenant.named_business_allowed_hits') ?? 0,
      target: 0,
      note: 'D-388 industry-agnostic scrub remaining allowlist hits',
    },
    {
      priority: 'P1',
      domain: 'Routes & Billing',
      metric: 'trpc.broken_ctx_business',
      liveValue: byName.get('trpc.broken_ctx_business') ?? 0,
      ceiling: byName.get('trpc.broken_ctx_business') ?? 0,
      target: 0,
      note: 'High-ROI P1 burn-down: fix missing ctx.business bindings',
    },
    {
      priority: 'P1',
      domain: 'Routes & Billing',
      metric: 'routes.parity_absent',
      liveValue: byName.get('routes.parity_absent') ?? 0,
      ceiling: byName.get('routes.parity_absent') ?? 0,
      target: 0,
      note: 'Client routes lacking backend parity',
    },
    {
      priority: 'P1',
      domain: 'Routes & Billing',
      metric: 'billing.unpriced',
      liveValue: byName.get('billing.unpriced') ?? 0,
      ceiling: byName.get('billing.unpriced') ?? 0,
      target: 0,
      note: 'Unpriced billable features in plans.ts',
    },
    {
      priority: 'P1',
      domain: 'Architecture DAG',
      metric: 'arch.scc_max_size',
      liveValue: dag.maxSccSize,
      ceiling: byName.get('arch.scc_max_size') ?? dag.maxSccSize,
      target: 0,
      note: 'Circular NestJS module SCC (tighten slack & execute MFAS cuts)',
    },
    {
      priority: 'P1',
      domain: 'Architecture DAG',
      metric: 'arch.bidirectional_pairs',
      liveValue: dag.bidirectionalPairCount,
      ceiling: byName.get('arch.bidirectional_pairs') ?? dag.bidirectionalPairCount,
      target: 0,
      note: 'Mutually importing NestJS module pairs',
    },
    {
      priority: 'P1',
      domain: 'Architecture DAG',
      metric: 'arch.forward_ref_count',
      liveValue: dag.forwardRefCount,
      ceiling: byName.get('arch.forward_ref_count') ?? dag.forwardRefCount,
      target: 0,
      note: 'NestJS forwardRef() workarounds across modules',
    },
    {
      priority: 'P1',
      domain: 'Monoliths',
      metric: 'monoliths.server_over_1000L',
      liveValue: monoliths.serverOver1000,
      ceiling: monoliths.serverOver1000,
      target: 0,
      note: `Server prod files >1,000L (${monoliths.serverOver2000} >2,000L; ${monoliths.serverOver500} >500L)`,
    },
    {
      priority: 'P1',
      domain: 'Monoliths',
      metric: 'monoliths.web_over_1000L',
      liveValue: monoliths.webOver1000,
      ceiling: monoliths.webOver1000,
      target: 0,
      note: `Web prod files >1,000L (${monoliths.webOver500} >500L)`,
    },
    {
      priority: 'P1',
      domain: 'Error Handling & DB',
      metric: 'hygiene.server_bare_catches',
      liveValue: byName.get('hygiene.server_bare_catches') ?? 0,
      ceiling: byName.get('hygiene.server_bare_catches') ?? 0,
      target: 0,
      note: 'Server swallowed catch blocks',
    },
    {
      priority: 'P1',
      domain: 'Error Handling & DB',
      metric: 'hygiene.web_bare_catches',
      liveValue: byName.get('hygiene.web_bare_catches') ?? 0,
      ceiling: byName.get('hygiene.web_bare_catches') ?? 0,
      target: 0,
      note: 'Web swallowed catch blocks',
    },
    {
      priority: 'P1',
      domain: 'Error Handling & DB',
      metric: 'prisma.unused_models',
      liveValue: byName.get('prisma.unused_models') ?? 0,
      ceiling: byName.get('prisma.unused_models') ?? 0,
      target: 0,
      note: 'Unused Prisma models in schema.prisma',
    },
    ...(organismDna.available
      ? [
          {
            priority: 'P1',
            domain: 'Organism DNA & Testing',
            metric: 'dna.zero_test_server_modules',
            liveValue: organismDna.zeroTestServerModules,
            ceiling: organismDna.maxZeroTestServerModules,
            target: 0,
            note: 'Zero-test NestJS server modules (shrink-only DNA ratchet)',
          },
        ]
      : []),
    {
      priority: 'P2',
      domain: 'Typing & Lint',
      metric: 'lint.server_max_warnings',
      liveValue: byName.get('lint.server_max_warnings') ?? 0,
      ceiling: byName.get('lint.server_max_warnings') ?? 0,
      target: 0,
      note: 'Server prod ESLint warning ceiling (0 errors)',
    },
    {
      priority: 'P2',
      domain: 'Typing & Lint',
      metric: 'lint.web_max_warnings',
      liveValue: byName.get('lint.web_max_warnings') ?? 0,
      ceiling: byName.get('lint.web_max_warnings') ?? 0,
      target: 0,
      note: 'Web prod ESLint warning ceiling (0 errors)',
    },
    {
      priority: 'P2',
      domain: 'Verification Determinism',
      metric: 'ci.playwright_spec_exemptions',
      liveValue: byName.get('ci.playwright_spec_exemptions') ?? 0,
      ceiling: byName.get('ci.playwright_spec_exemptions') ?? 0,
      target: 0,
      note: 'Playwright spec census exemptions',
    },
    {
      priority: 'P2',
      domain: 'Verification Determinism',
      metric: 'journeys.settle_calls',
      liveValue: byName.get('journeys.settle_calls') ?? 0,
      ceiling: byName.get('journeys.settle_calls') ?? 0,
      target: 0,
      note: 'Fixed settle() sleeps in apps/web/e2e/journeys',
    },
    {
      priority: 'P2',
      domain: 'Verification Determinism',
      metric: 'journeys.wait_for_timeout_calls',
      liveValue: byName.get('journeys.wait_for_timeout_calls') ?? 0,
      ceiling: byName.get('journeys.wait_for_timeout_calls') ?? 0,
      target: 0,
      note: 'Fixed waitForTimeout() sleeps in apps/web/e2e/journeys',
    },
  ];

  const nextActions = [
    'Merge green CLEAN PRs waiting on human approval (D-239/D-240), starting with Self-Governing Code Engines (SE-01..SE-09), Executable Constitution (#960), and Ultimate Harness (UH-01..UH-09).',
    `Seal un-ratcheted DAG & lint slack immediately (live SCC=${dag.maxSccSize} vs ceiling ${byName.get('arch.scc_max_size') ?? dag.maxSccSize}; live forwardRefs=${dag.forwardRefCount} vs ceiling ${byName.get('arch.forward_ref_count') ?? dag.forwardRefCount}).`,
    `Burn down P1 trpc.broken_ctx_business (${byName.get('trpc.broken_ctx_business') ?? 0} -> 0) and routes.parity_absent (${byName.get('routes.parity_absent') ?? 0} -> 0).`,
    `Execute MFAS surgical cycle-cut wave to shrink NestJS SCC (${dag.maxSccSize} -> <= 29) and apply LCOM4 blueprints to top >1,000L monoliths (${monoliths.serverOver1000} server / ${monoliths.webOver1000} web).`,
    `Replace fixed E2E waitForTimeout (${byName.get('journeys.wait_for_timeout_calls') ?? 0}) & settle (${byName.get('journeys.settle_calls') ?? 0}) calls using deterministic-wait helpers.`,
  ];

  const payload = {
    schema: BURNDOWN_SCHEMA,
    version: '1.0.0',
    generator: 'scripts/ci/compile-burndown-ledger.mjs',
    missionPillars: [
      'Executable Constitution & Universal AI Governance (563 clauses across software + all 6 AI platforms)',
      'Ultimate Everyday-Apps Harness & Progressive SaaS Replacement (UH-01..UH-09)',
      'Four Interlocking Self-Governing Code Engines: Live Map, Issue/Risk Intelligence, Anti-Monolith/DAG, Talk-to-Code Verification (SE-01..SE-09)',
    ],
    constitutionSnapshot: {
      totalClauses: c.totalClauses,
      wiredRuntimeAppOrPkg: c.wiredRuntimeAppOrPkg,
      ciOrScriptEnforced: c.ciOrScriptEnforced,
      paperGreenViolations:
        c.jsonOnlyPaperGreen.length +
        c.unwiredRuntimeFiles.length +
        c.testOrFixtureOnlyProductionFiles.length,
      tenantScopedModels: byName.get('tenant.business_id_models') ?? 0,
      ccaEnginesProven: byName.get('cca.capabilities') ?? 0,
    },
    v1Programme: v1,
    organismDnaSnapshot: organismDna,
    zeroDebtLocks,
    burndownItems,
    nextActions,
  };

  const contentHash = sha256(JSON.stringify(payload));
  return { ...payload, contentSha256: contentHash };
}

export function renderBurndownMarkdown(ledger) {
  const c = ledger.constitutionSnapshot;
  const lines = [
    `<!-- AUTO-GENERATED BY scripts/ci/compile-burndown-ledger.mjs — DO NOT EDIT BY HAND -->`,
    `<!-- Content SHA-256: ${ledger.contentSha256} -->`,
    ``,
    `# KEYFLOWOS — Universal Live Burn-Down List & Ever-Evolving Ledger`,
    ``,
    `> **READ THIS FIRST IN EVERY CHAT OPENED ANYWHERE** (Antigravity, Claude Code, Claude Web, ChatGPT, Codex, KEY, Mobile).`,
    `> **Regenerate after any burn-down PR:** \`node scripts/ci/compile-burndown-ledger.mjs --write\``,
    `> **Verify zero drift:** \`node scripts/ci/compile-burndown-ledger.mjs --check\``,
    `> **Raw GitHub URL (for web/mobile chats):** \`https://raw.githubusercontent.com/KEYFLOWOS/KEYFLOWOS/main/architecture/LIVE-BURNDOWN-AND-LEDGER.md\``,
    ``,
    `---`,
    ``,
    `## 1. Mission (3 Pillars)`,
    ``,
    ...ledger.missionPillars.map((p, i) => `${i + 1}. **${p}**`),
    ``,
    `## 2. Constitutional & Safety Ground Truth (Zero Fake Greens)`,
    ``,
    `- **Living Constitution:** \`${c.totalClauses}\` total clauses · \`${c.wiredRuntimeAppOrPkg}\` wired runtime · \`${c.ciOrScriptEnforced}\` CI-gated · **\`${c.paperGreenViolations}\` paper-green violations**`,
    `- **Tenant Isolation & Deterministic Core:** \`${c.tenantScopedModels}\` tenant-scoped Prisma models · \`${c.ccaEnginesProven}\` CCA deterministic engines proven`,
    ...(ledger.organismDnaSnapshot?.available
      ? [
          `- **Organism DNA & Culture Immune:** \`v${ledger.organismDnaSnapshot.version}\` (\`${ledger.organismDnaSnapshot.totalGenes}\` canonical genes · \`${ledger.organismDnaSnapshot.serverModulesTotal - ledger.organismDnaSnapshot.unmappedServerModules}/${ledger.organismDnaSnapshot.serverModulesTotal}\` server modules mapped) · \`${ledger.organismDnaSnapshot.cultureEnforcedGuards}/${ledger.organismDnaSnapshot.cultureLessonsTotal}\` Culture-As-Code guards enforced`,
        ]
      : []),
    `- **Zero-Debt Safety Locks Holding at \`0\`:** ${ledger.zeroDebtLocks.filter((z) => z.value === 0).length} / ${ledger.zeroDebtLocks.length}`,
    ``,
    `## 3. Master Live Burn-Down List (Current vs Ceiling vs Target)`,
    ``,
    `| Priority | Domain | Metric | Live Value | CI Ceiling | Target | Notes |`,
    `| :---: | :--- | :--- | ---: | ---: | ---: | :--- |`,
    ...ledger.burndownItems.map(
      (b) =>
        `| **${b.priority}** | ${b.domain} | \`${b.metric}\` | \`${b.liveValue}\` | \`${b.ceiling}\` | \`${b.target}\` | ${b.note} |`,
    ),
    ``,
    `## 4. Top 5 Highest-ROI Next Actions`,
    ``,
    ...ledger.nextActions.map((a, i) => `${i + 1}. ${a}`),
    ``,
    `## 5. Non-Negotiable Operational Rules (Every Session, Everywhere)`,
    ``,
    `- **D-239 / D-240:** Production deploys (\`deploy-production.yml\`), production VPS ops, and PR merges are strictly human-only.`,
    `- **D-388:** Global reusable platform — never hardcode tenant/pilot business names.`,
    `- **D-403:** Zero unapproved npm dependencies.`,
    `- **LC-D40a / LC-NO-FALSE-GREEN:** Deterministic-first math/routing/policy; never weaken ratchets, ceilings, or tests.`,
    ``,
  ];
  return lines.join('\n');
}

export function writeBurndownLedger(rootDir = REPO_ROOT) {
  const ledger = compileBurndownLedger(rootDir);
  const jsonText = `${JSON.stringify(ledger, null, 2)}\n`;
  const mdText = renderBurndownMarkdown(ledger);

  fs.writeFileSync(path.join(rootDir, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.json'), jsonText, 'utf8');
  fs.writeFileSync(path.join(rootDir, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.md'), mdText, 'utf8');
  return ledger;
}

export function checkBurndownLedgerDrift(rootDir = REPO_ROOT) {
  const ledger = compileBurndownLedger(rootDir);
  const expectedJson = `${JSON.stringify(ledger, null, 2)}\n`;
  const expectedMd = renderBurndownMarkdown(ledger);
  const drifts = [];

  const jsonPath = path.join(rootDir, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.json');
  const mdPath = path.join(rootDir, 'architecture', 'LIVE-BURNDOWN-AND-LEDGER.md');

  if (!fs.existsSync(jsonPath) || fs.readFileSync(jsonPath, 'utf8') !== expectedJson) {
    drifts.push('architecture/LIVE-BURNDOWN-AND-LEDGER.json drifted from live codebase');
  }
  if (!fs.existsSync(mdPath) || fs.readFileSync(mdPath, 'utf8') !== expectedMd) {
    drifts.push('architecture/LIVE-BURNDOWN-AND-LEDGER.md drifted from live codebase');
  }

  return { ok: drifts.length === 0, drifts, ledger };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--write')) {
    const l = writeBurndownLedger(REPO_ROOT);
    process.stdout.write(
      `BURNDOWN_LEDGER_WRITTEN sha=${l.contentSha256.slice(0, 16)} items=${l.burndownItems.length} zeroDebt=${l.zeroDebtLocks.filter((z) => z.value === 0).length}/${l.zeroDebtLocks.length}\n`,
    );
  } else if (args.has('--check')) {
    const res = checkBurndownLedgerDrift(REPO_ROOT);
    if (!res.ok) {
      process.stdout.write(`BURNDOWN_LEDGER_DRIFT:\n${res.drifts.map((d) => `  - ${d}`).join('\n')}\n`);
      process.exit(1);
    }
    process.stdout.write(`BURNDOWN_LEDGER_OK sha=${res.ledger.contentSha256.slice(0, 16)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(compileBurndownLedger(REPO_ROOT), null, 2)}\n`);
  }
}
