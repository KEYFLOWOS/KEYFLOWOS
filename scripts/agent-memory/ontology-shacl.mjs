#!/usr/bin/env node
/**
 * ONTO-SHACL-01: Closed-World W3C SHACL-Style Ontology-to-Code Validator.
 *
 * Pure Node 22 ESM (zero third-party dependencies, D-403).
 * Grounded in Gruber (1993), Guarino (1998), and W3C SHACL (2017):
 * validates packages/shared/constitution/ONTOLOGY.json against live Prisma schema,
 * NestJS modules, and TypeScript domain declarations so the Ontology cannot drift
 * into disconnected documentation.
 *
 * Shapes enforced:
 *   - SH-GRAPH-INTEGRITY: 8 layers, unique node IDs, 0 dangling from/to edges, summary parity.
 *   - SH-KERNEL-JOURNEY-CLOSURE: every kernel.linkedJourneys points to a live KF-JOURNEY-* node.
 *   - SH-ENTITY-CLUSTER-CODE-BINDING: all 16 entityClusters map to real Prisma models & server modules.
 *   - SH-PROHIBITED-SYNONYMS: zero Prisma models or TS class/interface/type declarations using any
 *     prohibited synonym outside the ban-list declaration itself.
 *   - SH-CONSTITUTION-SYNC: packages/shared/src/constitution.ts stays 100% synced with ONTOLOGY.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ONTOLOGY_REL = 'packages/shared/constitution/ONTOLOGY.json';
const PRISMA_REL = 'packages/db/prisma/schema.prisma';
const CONSTITUTION_TS_REL = 'packages/shared/src/constitution.ts';

/** Canonical mapping from ONTOLOGY.json 16 entity clusters to real Prisma models & server module dirs. */
export const CLUSTER_BINDINGS = Object.freeze({
  'CLUSTER:01': { models: ['User', 'Business', 'Membership'], modules: ['identity', 'auth'] },
  'CLUSTER:02': { models: ['BusinessBlueprint'], modules: ['business-genome'] },
  'CLUSTER:03': { models: ['Contact'], modules: ['crm'] },
  'CLUSTER:04': { models: ['Invoice', 'Product'], modules: ['commerce'] },
  'CLUSTER:05': { models: ['Booking', 'Service'], modules: ['bookings', 'calendar'] },
  'CLUSTER:06': { models: ['Project'], modules: ['projects'] },
  'CLUSTER:07': { models: ['Expense'], modules: ['expenses', 'finance'] },
  'CLUSTER:08': { models: ['MarketplaceOrder'], modules: ['marketplace', 'inventory'] },
  'CLUSTER:09': { models: ['Message'], modules: ['communications'] },
  'CLUSTER:10': { models: ['EmailCampaign'], modules: ['marketing', 'email-marketing'] },
  'CLUSTER:11': { models: ['AiMemory', 'AutopilotSettings'], modules: ['ai', 'key-cortex', 'key-autonomy'] },
  'CLUSTER:12': { models: ['BusinessBlueprint'], modules: ['business-genome'] },
  'CLUSTER:13': { models: ['AuthAuditLog', 'ComplianceGuidanceProfile', 'ApprovalRequest'], modules: ['governance'] },
  'CLUSTER:14': { models: ['SocialConnection', 'ConnectorAuditLog'], modules: ['integration-hub', 'key-connector', 'connect'] },
  'CLUSTER:15': { models: ['Business'], modules: ['actions', 'automation'] },
  'CLUSTER:16': { models: ['CommunityPost'], modules: ['community'] },
});

export function extractPrismaModels(prismaText) {
  const models = new Set();
  const re = /^\s*model\s+([A-Za-z0-9_]+)\s*\{/gm;
  let m;
  while ((m = re.exec(prismaText)) !== null) {
    models.add(m[1]);
  }
  return models;
}

export function listServerModules(rootDir = ROOT) {
  const dir = path.join(rootDir, 'apps/server/src/modules');
  if (!fs.existsSync(dir)) return new Set();
  return new Set(
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name),
  );
}

function collectRuntimeCodeFiles(rootDir) {
  const files = [];
  for (const base of ['apps', 'packages']) {
    const start = path.join(rootDir, base);
    if (!fs.existsSync(start)) continue;
    const stack = [start];
    while (stack.length > 0) {
      const cur = stack.pop();
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        if (
          entry.isDirectory() &&
          ['node_modules', 'dist', '.next', '.turbo', 'coverage', '__tests__', 'test', 'tests', 'e2e'].includes(
            entry.name,
          )
        ) {
          continue;
        }
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (/\.(ts|tsx|prisma)$/.test(entry.name) && !/(\.spec\.|\.test\.|\.d\.ts$)/.test(entry.name)) {
          const rel = path.relative(rootDir, full).replace(/\\/g, '/');
          if (rel === CONSTITUTION_TS_REL || rel.startsWith('packages/shared/constitution/')) continue;
          files.push({ rel, text: fs.readFileSync(full, 'utf8') });
        }
      }
    }
  }
  return files;
}

/**
 * Validates ONTOLOGY.json against all 5 closed-world SHACL shapes.
 */
export function validateOntologyShacl(ontology, context) {
  const violations = [];
  const requiredLayers = [
    'epistemic',
    'conceptsAndTaxonomy',
    'workforceAction',
    'businessAndSystem',
    'keyCognition',
    'computationalMechanisms',
    'architecturalGenome',
    'contextEngineering',
  ];

  // Shape 1: SH-GRAPH-INTEGRITY
  for (const layer of requiredLayers) {
    if (!ontology?.layers?.[layer]) {
      violations.push(`SH-GRAPH-INTEGRITY: missing required layer "${layer}"`);
    }
  }
  const nodes = Array.isArray(ontology?.graph?.nodes) ? ontology.graph.nodes : [];
  const edges = Array.isArray(ontology?.graph?.edges) ? ontology.graph.edges : [];
  const nodeIds = new Set();
  for (const n of nodes) {
    if (!n?.id || typeof n.id !== 'string') {
      violations.push('SH-GRAPH-INTEGRITY: node missing string id');
      continue;
    }
    if (nodeIds.has(n.id)) {
      violations.push(`SH-GRAPH-INTEGRITY: duplicate node id "${n.id}"`);
    }
    nodeIds.add(n.id);
  }
  if (ontology?.summary?.nodeCount !== nodes.length) {
    violations.push(
      `SH-GRAPH-INTEGRITY: summary.nodeCount (${ontology?.summary?.nodeCount}) != graph.nodes.length (${nodes.length})`,
    );
  }
  if (ontology?.summary?.edgeCount !== edges.length) {
    violations.push(
      `SH-GRAPH-INTEGRITY: summary.edgeCount (${ontology?.summary?.edgeCount}) != graph.edges.length (${edges.length})`,
    );
  }
  for (const e of edges) {
    if (!nodeIds.has(e.from)) {
      violations.push(`SH-GRAPH-INTEGRITY: dangling edge source "${e.from}" (rel=${e.rel}, to=${e.to})`);
    }
    if (!nodeIds.has(e.to)) {
      violations.push(`SH-GRAPH-INTEGRITY: dangling edge target "${e.to}" (from=${e.from}, rel=${e.rel})`);
    }
  }

  // Shape 2: SH-KERNEL-JOURNEY-CLOSURE
  const kernels = ontology?.layers?.businessAndSystem?.kernels ?? [];
  for (const k of kernels) {
    for (const jId of k.linkedJourneys ?? []) {
      if (!nodeIds.has(jId)) {
        violations.push(`SH-KERNEL-JOURNEY-CLOSURE: kernel ${k.id} links to unknown journey "${jId}"`);
      }
    }
  }

  // Shape 3: SH-ENTITY-CLUSTER-CODE-BINDING
  const clusters = ontology?.layers?.businessAndSystem?.entityClusters ?? [];
  for (const c of clusters) {
    const binding = CLUSTER_BINDINGS[c.id];
    if (!binding) {
      violations.push(`SH-ENTITY-CLUSTER-CODE-BINDING: unmapped entity cluster "${c.id}" (${c.name})`);
      continue;
    }
    const matchedModel = binding.models.some((m) => context.prismaModels.has(m));
    if (!matchedModel) {
      violations.push(
        `SH-ENTITY-CLUSTER-CODE-BINDING: cluster ${c.id} (${c.name}) has no live Prisma model among [${binding.models.join(', ')}]`,
      );
    }
    const matchedMod = binding.modules.some((m) => context.serverModules.has(m));
    if (!matchedMod) {
      violations.push(
        `SH-ENTITY-CLUSTER-CODE-BINDING: cluster ${c.id} (${c.name}) has no live NestJS module among [${binding.modules.join(', ')}]`,
      );
    }
  }

  // Shape 4: SH-PROHIBITED-SYNONYMS
  const prohibited = (ontology?.layers?.conceptsAndTaxonomy?.prohibitedSynonyms ?? [])
    .map((s) => s.term)
    .filter(Boolean);
  if (prohibited.length > 0) {
    const declRe = new RegExp(
      `\\b(?:model|interface|class|type|enum)\\s+(${prohibited.join('|')})\\b`,
      'g',
    );
    for (const f of context.codeFiles) {
      declRe.lastIndex = 0;
      let m;
      while ((m = declRe.exec(f.text)) !== null) {
        violations.push(
          `SH-PROHIBITED-SYNONYMS: prohibited ontology synonym "${m[1]}" declared in ${f.rel}`,
        );
      }
    }
  }

  // Shape 5: SH-CONSTITUTION-SYNC
  for (const term of prohibited) {
    if (!context.constitutionTsText.includes(`"${term}"`) && !context.constitutionTsText.includes(`'${term}'`)) {
      violations.push(
        `SH-CONSTITUTION-SYNC: prohibited synonym "${term}" in ONTOLOGY.json is missing from ${CONSTITUTION_TS_REL}`,
      );
    }
  }

  return {
    ok: violations.length === 0,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      clusterCount: clusters.length,
      kernelCount: kernels.length,
      prohibitedSynonymCount: prohibited.length,
      scannedCodeFiles: context.codeFiles.length,
      prismaModelCount: context.prismaModels.size,
      serverModuleCount: context.serverModules.size,
    },
    violations,
  };
}

export function runOntologyShaclAudit(rootDir = ROOT) {
  const ontology = JSON.parse(fs.readFileSync(path.join(rootDir, ONTOLOGY_REL), 'utf8'));
  const prismaText = fs.readFileSync(path.join(rootDir, PRISMA_REL), 'utf8');
  const constitutionTsText = fs.readFileSync(path.join(rootDir, CONSTITUTION_TS_REL), 'utf8');
  const context = {
    prismaModels: extractPrismaModels(prismaText),
    serverModules: listServerModules(rootDir),
    codeFiles: collectRuntimeCodeFiles(rootDir),
    constitutionTsText,
  };
  return validateOntologyShacl(ontology, context);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = runOntologyShaclAudit(ROOT);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
