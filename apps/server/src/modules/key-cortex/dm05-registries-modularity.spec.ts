import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { KeyCortexCapabilityRegistryService } from './key-cortex-capability-registry.service';
import { ProviderRegistryService } from '../key-connector/providers/provider-registry.service';
import {
  MEMORY_EVAL_FIXTURE_TENANTS,
  MEMORY_TASK_SUITE_QUESTIONS,
  computeMemoryTaskSuiteDefinitionHash,
} from './memory-eval-suite';

/**
 * DM-05 Characterization & Bounded-Context Modularity Proof
 *
 * Research grounding:
 * - Parnas (1972): decompose static registries along bounded-context change boundaries.
 * - Baldwin & Clark (2000): preserve visible design rules while splitting hidden module internals.
 * - Feathers (2004): SHA-256 characterization proofs verify bit-for-bit runtime parity.
 */
describe('DM-05 Registry & Eval Suite Modularity Characterization', () => {
  const PRE_SPLIT_CAPABILITIES_SHA256 =
    '7f57d884be7d23841c488ca3fe03d19de5b9d1c7f4fb7ecea14a189d9a5eb4de';
  const PRE_SPLIT_PROVIDERS_SHA256 =
    '0e323149da0b2b12a68bd6c07c2eb2921ed7f773360b3daea3f7d1cb08d43a5f';
  const PRE_SPLIT_EVAL_DEF_HASH =
    '25a423ba357c0a2b296d3a95fb0527441278c6b3d728d6ca98fb0afd8e345cea';
  const PRE_SPLIT_EVAL_FULL_SHA256 =
    'c62ec9712229452d66c08d5a26e28875f1c9dea693ad1e517e0eb9dcff4decf9';

  it('preserves bit-for-bit identical KeyCortexCapabilityRegistryService output (18 modules)', () => {
    const svc = new KeyCortexCapabilityRegistryService();
    const all = svc.getAllCapabilities();
    expect(all.length).toBe(18);
    const hash = createHash('sha256').update(JSON.stringify(all)).digest('hex');
    expect(hash).toBe(PRE_SPLIT_CAPABILITIES_SHA256);
  });

  it('preserves bit-for-bit identical ProviderRegistryService catalog (35 providers)', () => {
    const svc = new ProviderRegistryService();
    const all = svc.getAllProviders();
    expect(all.length).toBe(35);
    const hash = createHash('sha256').update(JSON.stringify(all)).digest('hex');
    expect(hash).toBe(PRE_SPLIT_PROVIDERS_SHA256);
  });

  it('preserves bit-for-bit identical memory-eval-suite fixtures, questions, and definition hash', () => {
    expect(MEMORY_EVAL_FIXTURE_TENANTS.length).toBe(2);
    expect(MEMORY_TASK_SUITE_QUESTIONS.length).toBe(50);
    expect(computeMemoryTaskSuiteDefinitionHash()).toBe(PRE_SPLIT_EVAL_DEF_HASH);
    const fullHash = createHash('sha256')
      .update(
        JSON.stringify({
          tenants: MEMORY_EVAL_FIXTURE_TENANTS,
          questions: MEMORY_TASK_SUITE_QUESTIONS,
        }),
      )
      .digest('hex');
    expect(fullHash).toBe(PRE_SPLIT_EVAL_FULL_SHA256);
  });

  it('keeps all three decomposed facades and every extracted submodule under 900 lines', () => {
    const serverSrc = path.resolve(__dirname, '../..');
    const checkedFiles = [
      'modules/key-cortex/key-cortex-capability-registry.service.ts',
      'modules/key-cortex/capabilities/index.ts',
      'modules/key-cortex/capabilities/revenue-and-crm.capabilities.ts',
      'modules/key-cortex/capabilities/content-and-comms.capabilities.ts',
      'modules/key-cortex/capabilities/automation-and-flow.capabilities.ts',
      'modules/key-cortex/capabilities/intelligence-and-genome.capabilities.ts',
      'modules/key-cortex/capabilities/operations-and-delivery.capabilities.ts',
      'modules/key-cortex/capabilities/finance-and-platform.capabilities.ts',
      'modules/key-connector/providers/provider-registry.service.ts',
      'modules/key-connector/providers/catalog/external-providers.catalog.ts',
      'modules/key-connector/providers/catalog/internal-providers.catalog.ts',
      'modules/key-cortex/memory-eval-suite.ts',
      'modules/key-cortex/memory-eval-types.ts',
      'modules/key-cortex/memory-eval-fixtures.ts',
      'modules/key-cortex/memory-eval-questions.ts',
    ];
    for (const rel of checkedFiles) {
      const lines = fs.readFileSync(path.join(serverSrc, rel), 'utf8').split('\n').length;
      expect(lines, `${rel} exceeded 900-line ceiling`).toBeLessThan(900);
    }
  });
});
