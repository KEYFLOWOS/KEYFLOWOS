#!/usr/bin/env node
/**
 * KEYFLOWOS Deterministic Codebase Relationship Map Compiler.
 *
 * Zero external dependencies. Compiles a single machine-readable relationship
 * graph (`architecture/RELATIONSHIP-MAP.json`) linking:
 *   - Subsystems & inter-subsystem runtime import edges
 *   - Prisma models -> semantic owners -> runtime writers/readers
 *   - Event bus events -> emitters & listeners (wired vs orphan)
 *   - Deterministic Kernels (E01-E10 / CCA-001..015) -> live domain callers
 *   - Living Constitution clauses -> mechanisms -> production & proof files
 *   - Ontology Kernels (12), Journeys (25), Engines (12), Benchmark-001 (13)
 *
 * Usage:
 *   node scripts/ci/build-relationship-map.mjs --write
 *   node scripts/ci/build-relationship-map.mjs --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runEnforcementTruthAudit } from './audit-enforcement-truth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_PATH = path.join(ROOT, 'architecture', 'RELATIONSHIP-MAP.json');
const TEST_RE = /(\.spec\.|\.test\.|__tests__|\/test\/|\/tests\/|\/e2e\/)/;
const IMPORT_RE =
  /(?:import\s+(?:type\s+)?[\s\S]*?\s+from\s+|export\s+[\s\S]*?\s+from\s+|require\s*\(\s*|import\s*\(\s*)['"]([^'"]+)['"]/g;
const EVENT_LISTEN_RE = /@OnEvent\s*\(\s*['"]([^'"]+)['"]/g;
const EVENT_EMIT_RE = /\.emit\s*\(\s*['"]([^'"]+)['"]/g;
const PRISMA_ACCESS_RE =
  /\b(?:prisma|client|tx|db|prismaService)\s*\.\s*([a-z][A-Za-z0-9_]*)\s*\.\s*(create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany|findUnique|findUniqueOrThrow|findFirst|findFirstOrThrow|findMany|count|aggregate|groupBy)\b/g;
const WRITE_OPS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);

function classifySubsystem(rel) {
  const parts = rel.split('/');
  if (rel.startsWith('apps/server/src/modules/') && parts[4]) return `server:module:${parts[4]}`;
  if (rel.startsWith('apps/server/src/core/') && parts[4]) return `server:core:${parts[4]}`;
  if (rel.startsWith('apps/web/src/app/') && parts[4]) return `web:app:${parts[4]}`;
  if (rel.startsWith('apps/web/src/components/') && parts[4]) return `web:components:${parts[4]}`;
  if (rel.startsWith('apps/')) return `app:${parts[1]}`;
  if (rel.startsWith('packages/')) return `pkg:${parts[1]}`;
  if (rel.startsWith('scripts/')) return `scripts:${parts[1] || 'root'}`;
  if (rel.startsWith('architecture/')) return `arch:${parts[1] || 'root'}`;
  if (rel.startsWith('docs/')) return `docs:${parts[1] || 'root'}`;
  return parts[0];
}

function resolveImport(srcRel, spec, fileSet) {
  if (spec.startsWith('.')) {
    const norm = path.posix.normalize(path.posix.join(path.posix.dirname(srcRel), spec));
    const candidates = [
      norm,
      `${norm}.ts`,
      `${norm}.tsx`,
      `${norm}.js`,
      `${norm}.mjs`,
      `${norm}/index.ts`,
      `${norm}/index.tsx`,
      `${norm}/index.js`,
    ];
    if (/\.(js|mjs)$/.test(norm)) {
      const noExt = norm.replace(/\.(js|mjs)$/, '');
      candidates.push(`${noExt}.ts`, `${noExt}.tsx`);
    }
    return candidates.find((c) => fileSet.has(c)) || null;
  }
  if (spec.startsWith('@/')) {
    const prefix = srcRel.startsWith('apps/web/') ? 'apps/web/src/' : 'apps/server/src/';
    const base = `${prefix}${spec.slice(2)}`;
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((c) =>
      fileSet.has(c),
    ) || null;
  }
  if (spec.startsWith('@keyflow/')) {
    const parts = spec.split('/');
    const pkg = parts[1];
    const sub = parts.slice(2).join('/');
    if (sub) {
      const base = `packages/${pkg}/src/${sub}`;
      return [base, `${base}.ts`, `${base}/index.ts`].find((c) => fileSet.has(c)) || null;
    }
    const entry = `packages/${pkg}/src/index.ts`;
    return fileSet.has(entry) ? entry : null;
  }
  return null;
}

export function buildRelationshipMap(rootDir = ROOT) {
  const tracked = execFileSync('git', ['ls-files'], { cwd: rootDir, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  const fileSet = new Set(tracked);

  const schemaText = fs.readFileSync(path.join(rootDir, 'packages/db/prisma/schema.prisma'), 'utf8');
  const semOwnership = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'architecture/semantic-data-ownership.json'), 'utf8'),
  ).owners || {};

  const prismaModels = [];
  const camelToModel = new Map();
  for (const m of schemaText.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const name = m[1];
    const body = m[2];
    const camel = name[0].toLowerCase() + name.slice(1);
    camelToModel.set(camel, name);
    prismaModels.push({
      model: name,
      semanticOwner: semOwnership[name] || 'UNASSIGNED',
      hasBusinessId: /\bbusinessId\b/.test(body),
      writers: new Set(),
      readers: new Set(),
    });
  }
  const modelByName = new Map(prismaModels.map((m) => [m.model, m]));

  const subsystemNodes = new Map();
  const subsystemEdgeWeights = new Map();
  const eventEmitters = new Map();
  const eventListeners = new Map();

  for (const rel of tracked) {
    const sub = classifySubsystem(rel);
    if (!subsystemNodes.has(sub)) {
      subsystemNodes.set(sub, { subsystem: sub, files: 0, runtimeFiles: 0, testFiles: 0 });
    }
    const node = subsystemNodes.get(sub);
    node.files += 1;

    const isCode = /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(rel);
    if (!isCode) continue;
    const isTest = TEST_RE.test(rel);
    if (isTest) {
      node.testFiles += 1;
      continue;
    }
    node.runtimeFiles += 1;

    if (!rel.startsWith('apps/') && !rel.startsWith('packages/')) continue;
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');

    for (const im of text.matchAll(IMPORT_RE)) {
      const target = resolveImport(rel, im[1], fileSet);
      if (!target) continue;
      const tSub = classifySubsystem(target);
      if (tSub !== sub) {
        const key = `${sub}=>${tSub}`;
        subsystemEdgeWeights.set(key, (subsystemEdgeWeights.get(key) || 0) + 1);
      }
    }

    for (const em of text.matchAll(EVENT_EMIT_RE)) {
      const ev = em[1];
      if (!eventEmitters.has(ev)) eventEmitters.set(ev, new Set());
      eventEmitters.get(ev).add(sub);
    }
    for (const li of text.matchAll(EVENT_LISTEN_RE)) {
      const ev = li[1];
      if (!eventListeners.has(ev)) eventListeners.set(ev, new Set());
      eventListeners.get(ev).add(sub);
    }

    for (const pa of text.matchAll(PRISMA_ACCESS_RE)) {
      const modelName = camelToModel.get(pa[1]);
      if (!modelName) continue;
      const entry = modelByName.get(modelName);
      if (WRITE_OPS.has(pa[2])) entry.writers.add(sub);
      else entry.readers.add(sub);
    }
  }

  const allEvents = Array.from(new Set([...eventEmitters.keys(), ...eventListeners.keys()])).sort();
  const events = allEvents.map((ev) => {
    const emitters = Array.from(eventEmitters.get(ev) || []).sort();
    const listeners = Array.from(eventListeners.get(ev) || []).sort();
    return {
      event: ev,
      status:
        emitters.length > 0 && listeners.length > 0
          ? 'WIRED'
          : emitters.length > 0
            ? 'EMITTED_NO_LISTENER'
            : 'LISTENER_NO_EMITTER',
      emitters,
      listeners,
    };
  });

  const truth = runEnforcementTruthAudit(rootDir);
  const ontology = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'packages/shared/constitution/ONTOLOGY.json'), 'utf8'),
  );
  const cca = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'architecture/cca/CCA-REGISTRY.json'), 'utf8'),
  );
  const benchmark = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'architecture/benchmark-001/BENCHMARK-001.json'), 'utf8'),
  );

  const subsystemEdges = Array.from(subsystemEdgeWeights.entries())
    .map(([k, weight]) => {
      const [source, target] = k.split('=>');
      return { source, target, weight };
    })
    .sort((a, b) => b.weight - a.weight || a.source.localeCompare(b.source));

  const prismaOwnershipGraph = prismaModels.map((m) => ({
    model: m.model,
    semanticOwner: m.semanticOwner,
    hasBusinessId: m.hasBusinessId,
    writerSubsystems: Array.from(m.writers).sort(),
    readerSubsystems: Array.from(m.readers).sort(),
  }));

  const payload = {
    schema: 'keyflowos.architecture.relationship-map.v1',
    generator: 'scripts/ci/build-relationship-map.mjs',
    summary: {
      trackedFiles: tracked.length,
      subsystems: subsystemNodes.size,
      subsystemEdges: subsystemEdges.length,
      prismaModels: prismaModels.length,
      prismaUnreferencedInRuntime: prismaOwnershipGraph.filter(
        (m) => m.writerSubsystems.length === 0 && m.readerSubsystems.length === 0,
      ).length,
      eventsTotal: events.length,
      eventsWired: events.filter((e) => e.status === 'WIRED').length,
      eventsEmittedNoListener: events.filter((e) => e.status === 'EMITTED_NO_LISTENER').length,
      eventsListenerNoEmitter: events.filter((e) => e.status === 'LISTENER_NO_EMITTER').length,
      deterministicKernelsTotal: truth.deterministicKernels.length,
      deterministicKernelsDomainWired: truth.deterministicKernels.filter(
        (k) => k.tier === 'T4_DOMAIN_WIRED',
      ).length,
      constitutionMainClauses: truth.constitutionAudit.totalClauses,
      constitutionWiredRuntime: truth.constitutionAudit.wiredRuntimeAppOrPkg,
      ontologyKernels: ontology.summary.kernels,
      ontologyJourneys: ontology.summary.journeys,
      ccaEngines: cca.engines.length,
      ccaPrimitives: cca.capabilities.length,
      benchmark001Workflows: benchmark.workflows.length,
    },
    subsystems: Array.from(subsystemNodes.values()).sort((a, b) =>
      a.subsystem.localeCompare(b.subsystem),
    ),
    subsystemEdges,
    deterministicKernels: truth.deterministicKernels,
    events,
    prismaOwnershipGraph,
    constitutionalAnchors: {
      kernels: (ontology.layers?.businessAndSystem?.kernels || []).map((k) => ({
        id: k.id,
        name: k.name,
      })),
      journeys: (ontology.layers?.businessAndSystem?.journeys || []).map((j) => ({
        id: j.id,
        name: j.name,
      })),
      ccaCapabilities: cca.capabilities.map((c) => ({
        ccaId: c.ccaId,
        engineId: c.engineId,
        mechanism: c.mechanism,
        name: c.name,
        codePaths: c.codePaths,
      })),
      benchmark001Workflows: benchmark.workflows.map((w) => ({
        id: w.id,
        name: w.name || w.title,
      })),
    },
  };

  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return { ...payload, deterministicSha256: hash };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = buildRelationshipMap(ROOT);
  if (process.argv.includes('--write')) {
    fs.writeFileSync(OUT_PATH, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
    console.log(
      `Wrote ${path.relative(ROOT, OUT_PATH)} (subsystems=${map.summary.subsystems}, edges=${map.summary.subsystemEdges}, models=${map.summary.prismaModels}, events=${map.summary.eventsTotal}, sha256=${map.deterministicSha256.slice(0, 12)})`,
    );
  } else {
    console.log(JSON.stringify(map.summary, null, 2));
  }
}
