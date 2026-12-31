import { describe, it, expect } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  compileForgeBlueprint,
  listStarterForgeTemplates,
  validateForgeBlueprint,
  type ForgeBlueprint,
} from '@keyflow/shared';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import {
  ForgeService,
  signForgePromotionReceipt,
  verifyForgePromotionReceipt,
} from './forge.service';

function makeForgePrisma(archetype: string, complianceMode: 'STANDARD' | 'NON_PHI_PRACTICE') {
  let complianceData: Record<string, unknown> = {
    archetypePackId: archetype,
    complianceMode,
  };
  return {
    client: {
      business: {
        findUnique: async () => ({ archetype, complianceData }),
        update: async (args: { data: { complianceData?: Record<string, unknown> } }) => {
          complianceData = args.data.complianceData ?? complianceData;
          return { archetype, complianceData };
        },
      },
    },
  };
}

describe('LC-D59 KEYFLOWOS Forge — Blueprint Compiler, Constitutional Validator & Service', () => {
  it('validates and compiles all starter Forge templates into E10-compatible specs & guarded controllers', () => {
    const templates = listStarterForgeTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(2);
    for (const tpl of templates) {
      const check = validateForgeBlueprint(tpl);
      expect(check.valid, JSON.stringify(check.violations)).toBe(true);

      const compiled = compileForgeBlueprint(tpl);
      expect(compiled.e10ModuleSpec.moduleName).toBe(tpl.moduleName);
      expect(compiled.e10ModuleSpec.policy.defaultDecision).toBe('deny');
      expect(compiled.promotionPolicy.mergeGate).toBe('LC-D42');
      expect(compiled.promotionPolicy.productionDeployApproval).toBe('HUMAN_ONLY_D239_D240');
      expect(compiled.previews.some((p) => p.role === 'E10_SPEC')).toBe(true);
      expect(compiled.previews.some((p) => p.role === 'CONTROLLER')).toBe(true);
      expect(compiled.previews.some((p) => p.role === 'NEGATIVE_CONTROL_TEST')).toBe(true);
    }
  });

  it('NEGATIVE CONTROLS: rejects float money (EG-018), open policy (E03), terminal transitions (E01), missing budget cap (L4-P3), unapproved deps (D-403), and missing negative tests', () => {
    const base = listStarterForgeTemplates()[0];
    const broken: ForgeBlueprint = {
      ...base,
      fields: [{ name: 'priceAmount', type: 'float', required: true }],
      lifecycle: {
        ...base.lifecycle,
        transitions: [
          ...base.lifecycle.transitions,
          { from: 'COMPLETED', event: 'REOPEN', to: 'ACTIVE' },
        ],
      },
      policy: { id: 'bad.policy', defaultDecision: 'allow' },
      budgetCeiling: { maxRepairIterations: 99, maxLlmTokens: 0, maxSpendUsdCents: 0 },
      acceptanceCriteria: { positiveCases: ['works'], negativeControlCases: [] },
      externalDependencies: ['random-unvetted-pkg'],
    };

    const res = validateForgeBlueprint(broken);
    expect(res.valid).toBe(false);
    const rules = new Set(res.violations.map((v) => v.rule));
    expect(rules.has('EG-018')).toBe(true);
    expect(rules.has('E01-TERMINAL-LOCK')).toBe(true);
    expect(rules.has('E03-FAIL-CLOSED')).toBe(true);
    expect(rules.has('L4-P3-BUDGET-CAP')).toBe(true);
    expect(rules.has('D-403')).toBe(true);
    expect(rules.has('LC-D59b-ZERO-FALSE-GREEN')).toBe(true);
  });

  it('NEGATIVE CONTROL (LC-D57c): refuses blueprints declaring clinical/PHI fields on a NON_PHI_PRACTICE workspace even if caller claims STANDARD', async () => {
    const prisma = makeForgePrisma('audiology_practice_non_phi', 'NON_PHI_PRACTICE');
    const svc = new ForgeService(prisma as never, new NonPhiBoundaryService());
    const base = listStarterForgeTemplates()[1];

    const phiAttempt: ForgeBlueprint = {
      ...base,
      complianceMode: 'STANDARD', // Caller tries to downgrade! Service enforces workspace NON_PHI_PRACTICE
      fields: [
        { name: 'clientName', type: 'string', required: true },
        { name: 'diagnosis', type: 'string', required: true },
        { name: 'audiogram', type: 'json', required: false },
      ],
    };

    await expect(svc.compile('biz-aud-1', phiAttempt)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('persists SHA-256 fingerprinted validated blueprints per workspace', async () => {
    const prisma = makeForgePrisma('hvac_field_service', 'STANDARD');
    const svc = new ForgeService(prisma as never, new NonPhiBoundaryService());
    const tpl = listStarterForgeTemplates()[0];

    const saved = await svc.saveBlueprint('biz-hvac-1', tpl);
    expect(saved.record.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.record.moduleName).toBe(tpl.moduleName);

    const list = await svc.listSavedBlueprints('biz-hvac-1');
    expect(list.length).toBe(1);
    expect(list[0].blueprintId).toBe(saved.record.blueprintId);
  });

  it('Phase 2: admits promotion receipt ONLY when all 7 mandatory gates pass and negative controls execute; fails closed on missing gate or L4-P3 budget exhaustion', async () => {
    const prisma = makeForgePrisma('hvac_field_service', 'STANDARD');
    const svc = new ForgeService(prisma as never, new NonPhiBoundaryService());
    const tpl = listStarterForgeTemplates()[0];

    const allPassing = [
      'TSC_STRICT',
      'UNIT_AND_NEGATIVE_CONTROLS',
      'ARCH_DAG_02_CYCLES',
      'D388_TENANT_HARDCODE_CENSUS',
      'NO_FABRICATED_SCREENS',
      'NON_PHI_CHECK',
      'SECRET_SCAN',
    ].map((gateId) => ({ gateId, passed: true, exitCode: 0, durationMs: 120 }));

    // 1. Full green run emits verifiable LC-D42 + HUMAN_ONLY_D239_D240 promotion receipt
    const ok = await svc.evaluateGates(
      'biz-hvac-1',
      tpl,
      allPassing,
      2,
      { iterationsUsed: 1, tokensUsed: 5000, spendUsdCentsUsed: 25 },
      'abc1234',
    );
    expect(ok.verdict.admitted).toBe(true);
    expect(ok.promotionReceipt?.mergeGateAuthority).toBe('LC-D42');
    expect(ok.promotionReceipt?.productionDeployApproval).toBe('HUMAN_ONLY_D239_D240');

    // 2. Negative control: omitting D388_TENANT_HARDCODE_CENSUS fails closed with NO receipt
    const missingGate = await svc.evaluateGates(
      'biz-hvac-1',
      tpl,
      allPassing.filter((g) => g.gateId !== 'D388_TENANT_HARDCODE_CENSUS'),
      2,
      { iterationsUsed: 1, tokensUsed: 5000, spendUsdCentsUsed: 25 },
      'abc1234',
    );
    expect(missingGate.verdict.admitted).toBe(false);
    expect(missingGate.verdict.status).toBe('REJECTED_MISSING_GATE');
    expect(missingGate.promotionReceipt).toBeNull();

    // 3. Negative control: 0 negative controls executed fails closed as vacuous
    const vacuous = await svc.evaluateGates(
      'biz-hvac-1',
      tpl,
      allPassing,
      0,
      { iterationsUsed: 1, tokensUsed: 5000, spendUsdCentsUsed: 25 },
      'abc1234',
    );
    expect(vacuous.verdict.admitted).toBe(false);
    expect(vacuous.verdict.status).toBe('REJECTED_VACUOUS_NEGATIVE_CONTROLS');
    expect(vacuous.promotionReceipt).toBeNull();

    // 4. Negative control: L4-P3 spend/iteration ceiling halts runaway repair loop
    const halted = await svc.evaluateGates(
      'biz-hvac-1',
      tpl,
      allPassing.map((g, i) => (i === 0 ? { ...g, passed: false, exitCode: 1 } : g)),
      1,
      { iterationsUsed: 3, tokensUsed: 45_000, spendUsdCentsUsed: 200 },
    );
    expect(halted.verdict.admitted).toBe(false);
    expect(halted.repairBudget.decision).toBe('HALT_BUDGET_EXCEEDED');
    expect(halted.repairBudget.code).toBe('FORGE_BUDGET_EXCEEDED');
  });

  it('signs admitted Forge promotion receipts with HMAC-SHA256 and rejects tampered receipts or wrong secrets', async () => {
    const prevSecret = process.env.FORGE_RECEIPT_HMAC_SECRET;
    process.env.FORGE_RECEIPT_HMAC_SECRET = 'forge-attestation-test-secret-32chars!';
    try {
      const prisma = makeForgePrisma('GENERAL', 'STANDARD');
      const nonPhi = new NonPhiBoundaryService();
      const service = new ForgeService(prisma as never, nonPhi);
      const bp = listStarterForgeTemplates()[0];
      const gateIds = [
        'TSC_STRICT',
        'UNIT_AND_NEGATIVE_CONTROLS',
        'ARCH_DAG_02_CYCLES',
        'D388_TENANT_HARDCODE_CENSUS',
        'NO_FABRICATED_SCREENS',
        'NON_PHI_CHECK',
        'SECRET_SCAN',
      ] as const;
      const result = await service.evaluateGates(
        'biz_1',
        bp,
        gateIds.map((gateId) => ({ gateId, passed: true, exitCode: 0, durationMs: 12 })),
        2,
        { iterationsUsed: 1, tokensUsed: 1000, spendUsdCentsUsed: 5 },
        'abcdef123456',
      );
      expect(result.promotionReceipt).not.toBeNull();
      expect(result.attestationSignature).toMatch(/^[0-9a-f]{64}$/);
      expect(
        verifyForgePromotionReceipt(
          result.promotionReceipt!,
          result.attestationSignature!,
          process.env.FORGE_RECEIPT_HMAC_SECRET,
        ),
      ).toBe(true);
      // Negative controls: tampered commitSha or wrong secret must fail closed
      expect(
        verifyForgePromotionReceipt(
          { ...result.promotionReceipt!, commitSha: 'deadbeef1234' },
          result.attestationSignature!,
          process.env.FORGE_RECEIPT_HMAC_SECRET,
        ),
      ).toBe(false);
      expect(
        verifyForgePromotionReceipt(
          result.promotionReceipt!,
          result.attestationSignature!,
          'wrong-secret',
        ),
      ).toBe(false);
      expect(
        signForgePromotionReceipt(result.promotionReceipt!, process.env.FORGE_RECEIPT_HMAC_SECRET),
      ).toBe(result.attestationSignature);
    } finally {
      if (prevSecret === undefined) delete process.env.FORGE_RECEIPT_HMAC_SECRET;
      else process.env.FORGE_RECEIPT_HMAC_SECRET = prevSecret;
    }
  });
});
