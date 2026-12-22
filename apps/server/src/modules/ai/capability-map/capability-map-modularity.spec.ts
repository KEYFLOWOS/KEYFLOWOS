import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CAPABILITY_MAP_SEED } from './capability-map.seed';
import { CAPABILITY_DOMAINS } from './domains';

/**
 * DM-01 Characterization & Modularity Proof
 *
 * Research grounding:
 * - Parnas (1972), "On the Criteria To Be Used in Decomposing Systems into Modules":
 *   decompose along domain change boundaries (12 bounded capability contexts).
 * - Baldwin & Clark (2000), "Design Rules: The Power of Modularity":
 *   splitting operator isolates domain evolution without altering the visible design rule (`CapabilityModel`).
 * - Feathers (2004), "Working Effectively with Legacy Code":
 *   SHA-256 characterization test guarantees bit-for-bit behavioral parity after decomposition.
 */
describe('CAPABILITY_MAP_SEED bounded-context modularity (DM-01)', () => {
  const PRE_DECOMPOSITION_SHA256 =
    'fe45f881c3d2dd558ee4c02d3f8e4c8e123e209cd0b0d8ce2ae61bc6c595a6a7';

  it('preserves bit-for-bit identical CAPABILITY_MAP_SEED JSON payload (Feathers 2004 characterization)', () => {
    const actualHash = createHash('sha256')
      .update(JSON.stringify(CAPABILITY_MAP_SEED))
      .digest('hex');
    expect(actualHash).toBe(PRE_DECOMPOSITION_SHA256);
  });

  it('keeps the top-level capability-map.seed.ts facade under 100 lines (Parnas 1972)', () => {
    const seedPath = path.join(__dirname, 'capability-map.seed.ts');
    const lines = fs.readFileSync(seedPath, 'utf8').split('\n').length;
    expect(lines).toBeLessThan(100);
  });

  it('isolates each of the 12 bounded contexts into its own module under 800 lines', () => {
    const domainsDir = path.join(__dirname, 'domains');
    const domainFiles = fs
      .readdirSync(domainsDir)
      .filter((name) => name.endsWith('.domain.ts'))
      .sort();

    expect(domainFiles.length).toBe(CAPABILITY_DOMAINS.length);
    expect(CAPABILITY_DOMAINS.length).toBe(CAPABILITY_MAP_SEED.summary.domains);

    for (const fileName of domainFiles) {
      const lines = fs.readFileSync(path.join(domainsDir, fileName), 'utf8').split('\n').length;
      expect(lines).toBeLessThan(800);
    }
  });

  it('maintains summary count invariants across all composed domains', () => {
    const totalTools = CAPABILITY_MAP_SEED.domains.reduce((sum, d) => sum + d.toolCount, 0);
    const totalCaps = CAPABILITY_MAP_SEED.domains.reduce((sum, d) => sum + d.capCount, 0);
    const totalTargets = CAPABILITY_MAP_SEED.domains.reduce((sum, d) => sum + d.targetsTotal, 0);

    expect(totalTools).toBe(CAPABILITY_MAP_SEED.summary.flowTools);
    expect(totalCaps).toBe(CAPABILITY_MAP_SEED.summary.cortexCapabilities);
    expect(totalTargets).toBe(CAPABILITY_MAP_SEED.summary.targetsTotal);
  });
});
