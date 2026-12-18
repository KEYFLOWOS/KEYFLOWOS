import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import {
  REPO_ROOT,
  compileLivingMemoryGraph,
  verifyBaselineAgainstSnapshot,
} from '../compile-living-memory-graph.mjs';

const BASELINE_PATH = path.join(REPO_ROOT, 'architecture', 'LIVING-MEMORY-BASELINE.json');
const GRAPH_PATH = path.join(REPO_ROOT, 'architecture', 'LIVING-MEMORY-GRAPH.json');

describe('Living Memory-to-Code Enforcement Gate (Permanent Growing Memory)', () => {
  let baseline;
  let liveSnapshot;

  before(() => {
    baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    liveSnapshot = compileLivingMemoryGraph(REPO_ROOT);
  });

  it('compiles the live repository and satisfies all monotonic anti-amnesia & anti-paper-green laws', () => {
    const verdict = verifyBaselineAgainstSnapshot(baseline, liveSnapshot);
    assert.equal(
      verdict.ok,
      true,
      `Living Memory invariants violated:\n${verdict.violations.join('\n')}`,
    );
    assert.ok(liveSnapshot.totals.bySourceClass.CONSTITUTION_CLAUSE >= 529);
    assert.ok(liveSnapshot.totals.bySourceClass.RD_ARTEFACT >= 130);
    assert.ok(liveSnapshot.totals.bySourceClass.MARKDOWN_DOCUMENT >= 900);
    assert.ok(liveSnapshot.totals.enforcedE3Plus >= baseline.minEnforcedE3Plus);
  });

  it('persisted architecture/LIVING-MEMORY-GRAPH.json has valid cryptographic hash and satisfies baseline', () => {
    assert.equal(fs.existsSync(GRAPH_PATH), true, 'architecture/LIVING-MEMORY-GRAPH.json must exist');
    const persisted = JSON.parse(fs.readFileSync(GRAPH_PATH, 'utf8'));
    const verdict = verifyBaselineAgainstSnapshot(baseline, persisted);
    assert.equal(
      verdict.ok,
      true,
      `Persisted LIVING-MEMORY-GRAPH.json failed verification:\n${verdict.violations.join('\n')}`,
    );
  });

  it('negative control: rejects cognitive amnesia (dropping memory artifacts)', () => {
    const mutated = {
      ...liveSnapshot,
      totals: {
        ...liveSnapshot.totals,
        totalArtifacts: baseline.minTotalArtifacts - 1,
      },
    };
    const verdict = verifyBaselineAgainstSnapshot(baseline, mutated);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.violations.some((v) => v.includes('AMNESIA_TOTAL_ARTIFACTS_SHRUNK')));
  });

  it('negative control: rejects Constitution shrinkage and live E3+ enforcement regression', () => {
    const mutated = {
      ...liveSnapshot,
      totals: {
        ...liveSnapshot.totals,
        bySourceClass: {
          ...liveSnapshot.totals.bySourceClass,
          CONSTITUTION_CLAUSE: baseline.minConstitutionClauses - 1,
        },
        enforcedE3Plus: baseline.minEnforcedE3Plus - 1,
      },
    };
    const verdict = verifyBaselineAgainstSnapshot(baseline, mutated);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.violations.some((v) => v.includes('AMNESIA_CONSTITUTION_SHRUNK')));
    assert.ok(verdict.violations.some((v) => v.includes('ENFORCEMENT_REGRESSION_E3_SHRUNK')));
  });

  it('negative control: rejects new paper-green claims (ENFORCED without E3+ live callers) and hash tampering', () => {
    const mutated = {
      ...liveSnapshot,
      graphHash: '0'.repeat(64),
      totals: {
        ...liveSnapshot.totals,
        paperGreenViolations: baseline.maxPaperGreenViolations + 1,
      },
    };
    const verdict = verifyBaselineAgainstSnapshot(baseline, mutated);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.violations.some((v) => v.includes('INVALID_GRAPH_HASH')));
    assert.ok(verdict.violations.some((v) => v.includes('PAPER_GREEN_VIOLATION_INCREASED')));
  });
});
