// ICM-CONTEXT-01 / BG-1 (LC-D56): Promoted deterministic ICM ContextBundle compiler
// for live worker context assembly (reuses zero-dependency research contract and
// enriches optional target modules with live NestJS blast-radius telemetry).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AUTHORITY_CLASSES,
  FRESHNESS,
  HEALTH,
  compileContext,
  compileText,
} from '../research/compile-context.mjs';
import { parseYaml, stringifyYaml } from './yaml.mjs';
import { computeBlastRadius, scanNestModulesGraph } from '../../ci/module-dag-lib.mjs';

export { AUTHORITY_CLASSES, FRESHNESS, HEALTH, compileContext, compileText };

export const DEFAULT_PROOF_PROFILES_PATH =
  'docs/intelligence/research/contracts/PROOF-PROFILES.yaml';

/**
 * Compile a deterministic worker ICM ContextBundle from a task fixture and the
 * canonical PROOF-PROFILES registry, optionally attaching live module blast-radius
 * context without writing any files to disk.
 */
export function compileWorkerContext({
  fixture,
  repoRoot,
  proofRegistryPath = DEFAULT_PROOF_PROFILES_PATH,
  targetModules = [],
  generatorVersion = 'icm-worker-1',
}) {
  const proofRegistryText = readFileSync(resolve(repoRoot, proofRegistryPath), 'utf8');
  const proofRegistry = parseYaml(proofRegistryText);
  const bundle = compileContext({ fixture, proofRegistry, generatorVersion });

  const uniqueModules = [...new Set(targetModules.filter(Boolean).map(String))].sort();
  if (uniqueModules.length === 0) {
    return bundle;
  }

  const graph = scanNestModulesGraph(repoRoot);
  const blastRadii = uniqueModules.map((mod) => computeBlastRadius(graph, mod));
  return {
    ...bundle,
    architecture_context: {
      schema: graph.schema,
      max_scc_size: graph.maxSccSize,
      bidirectional_pairs: graph.bidirectionalPairCount,
      forward_ref_count: graph.forwardRefCount,
      target_blast_radius: blastRadii,
    },
  };
}

export function formatWorkerContext(bundle, format = 'yaml') {
  if (format === 'json') return `${JSON.stringify(bundle, null, 2)}\n`;
  return stringifyYaml(bundle);
}
