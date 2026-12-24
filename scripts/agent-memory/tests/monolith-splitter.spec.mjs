/**
 * SE-06 (Engine 3 — P1): LCOM4 Monolith Splitter & Acyclic Module Factory Gate.
 *
 * Auto-executed pre-install by `.github/workflows/ci-cd.yml` via
 * `scripts/agent-memory/tests/*.spec.mjs` (zero third-party deps, LLM_DISABLED=1).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SPLITTER_SCHEMA,
  computeLcom4SplitPlan,
} from '../../ci/monolith-splitter.mjs';
import { generateAcyclicModuleScaffold } from '../../module-factory/generate-module.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('SE-06 (Engine 3 — P1): LCOM4 Method-Cohesion Splitter & Acyclic Module Factory', () => {
  it('validates persisted MONOLITH-DECOMPOSITION-BLUEPRINTS.json covers top 10 server monoliths with zero back-edges', () => {
    const bpPath = path.join(ROOT, 'architecture', 'MONOLITH-DECOMPOSITION-BLUEPRINTS.json');
    assert.equal(fs.existsSync(bpPath), true, 'architecture/MONOLITH-DECOMPOSITION-BLUEPRINTS.json must exist');
    const report = JSON.parse(fs.readFileSync(bpPath, 'utf8'));
    assert.equal(report.schema, SPLITTER_SCHEMA);
    assert.equal(report.blueprintCount, 10);
    for (const bp of report.blueprints) {
      assert.ok(bp.totalLines > 1000, `${bp.file} must be > 1000 lines`);
      assert.ok(bp.recommendedDelegateCount >= 1, `${bp.file} must recommend >= 1 delegate`);
      for (const del of bp.delegates) {
        assert.equal(del.hasBackEdgesToFacade, false, 'extracted delegates must have zero back-edges');
      }
    }
  });

  it('NC-DAG-05: LCOM4 accurately separates two disjoint business responsibilities inside a synthetic god class', () => {
    const godClass = `
export class MegaService {
  createInvoice(id: string) {
    return this.invoiceHelper(id) + this.stripeClient.charge(id);
  }
  invoiceHelper(id: string) {
    return this.taxEngine.calc(id);
  }
  sendCampaign(campaignId: string) {
    return this.mailer.send(campaignId) + this.formatTemplate(campaignId);
  }
  formatTemplate(campaignId: string) {
    return this.templateStore.load(campaignId);
  }
}
`;
    const plan = computeLcom4SplitPlan('apps/server/src/modules/mega/mega.service.ts', godClass);
    assert.equal(plan.className, 'MegaService');
    assert.equal(plan.methodCount, 4);
    assert.equal(plan.lcom4, 2, 'must detect exactly 2 disjoint cohesive components');
    assert.equal(plan.cohesionVerdict, 'MULTI_RESPONSIBILITY_SPLITTABLE');
    assert.equal(plan.recommendedDelegateCount, 2);
  });

  it('NC-DAG-06: generateAcyclicModuleScaffold emits <=250 LOC files, zero forwardRef, module-agnostic port, and AuthGuard+BusinessGuard', () => {
    const spec = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, 'scripts/module-factory/examples/equipment-rental.spec.json'),
        'utf8',
      ),
    );
    const files = generateAcyclicModuleScaffold(spec);
    assert.ok(Object.keys(files).length === 9, `expected 9 scaffold files, got ${Object.keys(files).length}`);
    for (const [name, content] of Object.entries(files)) {
      const lineCount = content.split(/\r?\n/).length;
      assert.ok(lineCount <= 250, `${name} exceeded 250 LOC (${lineCount})`);
      assert.equal(content.includes('forwardRef'), false, `${name} must never emit forwardRef`);
    }
    const portKey = Object.keys(files).find((k) => k.endsWith('.port.ts'));
    const ctrlKey = Object.keys(files).find((k) => k.endsWith('.controller.ts'));
    assert.ok(portKey && ctrlKey);
    assert.equal(files[portKey].includes('/modules/'), false, 'port.ts must remain module-agnostic');
    assert.match(files[ctrlKey], /@Controller\([^)]+\)\s*\n@UseGuards\(AuthGuard,\s*BusinessGuard\)/);
  });
});
