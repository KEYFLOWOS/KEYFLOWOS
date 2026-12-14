import { describe, it, expect } from 'vitest';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  compileForgeBlueprint,
  listStarterForgeTemplates,
  validateForgeBlueprint,
  type ForgeBlueprint,
} from '@keyflow/shared';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';
import { ForgeService } from './forge.service';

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
});
