import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runForgeSandbox } from './run-forge-sandbox.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDistUrl = pathToFileURL(
  path.resolve(__dirname, '..', '..', 'packages', 'shared', 'dist', 'src', 'index.js'),
).href;

describe('KEYFLOWOS Forge Executable Sandbox Runner (LC-D59)', () => {
  it('materializes starter Forge blueprints in an isolated temp sandbox, passes all 7 gates, and emits an LC-D42 promotion receipt', async () => {
    const { listStarterForgeTemplates } = await import(sharedDistUrl);
    for (const tpl of listStarterForgeTemplates()) {
      const res = await runForgeSandbox({ blueprint: tpl, commitSha: 'deadbee' });
      assert.equal(res.ok, true, `Expected starter template ${tpl.moduleName} to pass sandbox`);
      assert.equal(res.stage, 'ADMITTED');
      assert.equal(res.writtenFilesCount, 3);
      assert.equal(res.promotionReceipt.mergeGateAuthority, 'LC-D42');
      assert.equal(res.promotionReceipt.productionDeployApproval, 'HUMAN_ONLY_D239_D240');
      assert.equal(res.verdict.admitted, true);
    }
  });

  it('NEGATIVE CONTROL: refuses a float-money / PHI-leaking blueprint before writing ANY sandbox files', async () => {
    const { listStarterForgeTemplates } = await import(sharedDistUrl);
    const bad = {
      ...listStarterForgeTemplates()[1],
      fields: [
        { name: 'diagnosis', type: 'string', required: true },
        { name: 'fee', type: 'float', required: true },
      ],
    };
    const res = await runForgeSandbox({ blueprint: bad, commitSha: 'deadbee' });
    assert.equal(res.ok, false);
    assert.equal(res.stage, 'CONSTITUTIONAL_VALIDATION');
    assert.equal(res.promotionReceipt, null);
    assert.ok(res.validation.violations.some((v) => v.rule === 'EG-018'));
    assert.ok(res.validation.violations.some((v) => v.rule === 'LC-D57c'));
  });
});
