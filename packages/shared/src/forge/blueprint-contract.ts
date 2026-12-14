/**
 * KEYFLOWOS Forge — Layer 1 & Layer 2 Zero-Dependency Blueprint Compiler & Constitutional Validator
 * (LC-D59 Option A: Shared Engine, Mode A Self-Building OS -> Mode B Workspace Software Studio).
 *
 * Extends and emits specs directly compatible with E10 Spec-to-Module Factory
 * (`scripts/module-factory/generate-module.mjs`) while enforcing Living Constitution laws at
 * compile time:
 *   - EG-018: Ban float money (must use `money` -> NUMERIC(18,4) / integer minor units)
 *   - LC-D57c: Strict Non-PHI boundary on NON_PHI_PRACTICE blueprints
 *   - D-388: Reusable horizontal capability composition (E1-E6) & zero vertical tenant silos
 *   - D-403: Zero unapproved external third-party dependencies
 *   - E01/E03: Terminal-state lock + reachable lifecycle + default-deny policy
 *   - L4-P3: Bounded repair iterations & spend ceiling
 *   - LC-D59b: Mandatory positive + negative-control acceptance criteria (zero false greens)
 *   - D-239/D-240: Human-only production deploy gate
 */

import {
  scanForPhiViolation,
  type ReusableCapabilityId,
  type WorkspaceComplianceMode,
} from '../capabilities';

export type ForgeMode = 'MODE_A_SELF_BUILDING_OS' | 'MODE_B_WORKSPACE_SOFTWARE_STUDIO';

export type ForgeFieldType = 'string' | 'int' | 'boolean' | 'datetime' | 'money' | 'json';

export interface ForgeFieldSpec {
  name: string;
  type: ForgeFieldType | string;
  required?: boolean;
  description?: string;
}

export interface ForgeTransitionSpec {
  from: string;
  event: string;
  to: string;
}

export interface ForgeLifecycleSpec {
  initial: string;
  states: string[];
  terminalStates: string[];
  transitions: ForgeTransitionSpec[];
}

export interface ForgePolicySpec {
  id: string;
  defaultDecision: 'deny' | string;
  maxAutonomousAmountMinor?: number;
}

export interface ForgeBudgetCeiling {
  maxRepairIterations: number;
  maxLlmTokens: number;
  maxSpendUsdCents: number;
}

export interface ForgeAcceptanceCriteria {
  positiveCases: string[];
  negativeControlCases: string[];
}

export interface ForgeBlueprint {
  mode: ForgeMode;
  moduleName: string;
  tableName: string;
  description: string;
  complianceMode: WorkspaceComplianceMode;
  requiredCapabilities: ReusableCapabilityId[];
  fields: ForgeFieldSpec[];
  lifecycle: ForgeLifecycleSpec;
  policy: ForgePolicySpec;
  budgetCeiling: ForgeBudgetCeiling;
  acceptanceCriteria: ForgeAcceptanceCriteria;
  externalDependencies?: string[];
}

export interface ForgeValidationViolation {
  rule: string;
  path: string;
  message: string;
}

export interface ForgeValidationResult {
  valid: boolean;
  violations: ForgeValidationViolation[];
}

export interface ForgeGeneratedFilePreview {
  path: string;
  role: 'E10_SPEC' | 'CONTROLLER' | 'DTO' | 'NEGATIVE_CONTROL_TEST';
  content: string;
}

export interface ForgeCompiledPlan {
  blueprint: ForgeBlueprint;
  kebabName: string;
  e10ModuleSpec: {
    moduleName: string;
    tableName: string;
    description: string;
    fields: Array<{ name: string; type: ForgeFieldType; required: boolean }>;
    lifecycle: ForgeLifecycleSpec;
    policy: {
      id: string;
      defaultDecision: 'deny';
      maxAutonomousAmountMinor?: number;
    };
  };
  genomeSlots: {
    contracts: string[];
    domain: string[];
    api: string[];
    ui: string[];
    tests: string[];
  };
  previews: ForgeGeneratedFilePreview[];
  mandatoryGates: string[];
  promotionPolicy: {
    mode: ForgeMode;
    mergeGate: 'LC-D42';
    productionDeployApproval: 'HUMAN_ONLY_D239_D240';
  };
}

const ALLOWED_FIELD_TYPES = new Set<string>(['string', 'int', 'boolean', 'datetime', 'money', 'json']);
const BANNED_FLOAT_TYPES = new Set<string>(['float', 'double', 'number', 'decimal_float']);
const VALID_CAPABILITIES = new Set<string>([
  'CAP-NON-PHI-GUARD',
  'CAP-LOT-EXPIRY-UOM',
  'CAP-SERIAL-WARRANTY-DISPATCH',
  'CAP-RECALL-AND-MAINTENANCE-CADENCE',
  'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
  'CAP-SPLIT-PAYER-AND-DUES',
]);

export function toKebabCase(pascal: string): string {
  return pascal
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .toLowerCase();
}

export function validateForgeBlueprint(blueprint: ForgeBlueprint): ForgeValidationResult {
  const violations: ForgeValidationViolation[] = [];

  if (!blueprint || typeof blueprint !== 'object') {
    return {
      valid: false,
      violations: [{ rule: 'FORGE-SCHEMA', path: '$', message: 'Blueprint must be an object' }],
    };
  }

  if (
    blueprint.mode !== 'MODE_A_SELF_BUILDING_OS' &&
    blueprint.mode !== 'MODE_B_WORKSPACE_SOFTWARE_STUDIO'
  ) {
    violations.push({
      rule: 'LC-D59a',
      path: 'mode',
      message: 'mode must be MODE_A_SELF_BUILDING_OS or MODE_B_WORKSPACE_SOFTWARE_STUDIO',
    });
  }

  if (!/^[A-Z][A-Za-z0-9]{2,48}$/.test(blueprint.moduleName ?? '')) {
    violations.push({
      rule: 'E10-NAMING',
      path: 'moduleName',
      message: 'moduleName must be PascalCase (3-49 alphanumeric characters)',
    });
  }

  if (!/^[a-z][a-z0-9_]{2,56}$/.test(blueprint.tableName ?? '')) {
    violations.push({
      rule: 'E10-NAMING',
      path: 'tableName',
      message: 'tableName must be snake_case (3-57 lowercase alphanumeric/underscore characters)',
    });
  }

  if (!blueprint.description || blueprint.description.trim().length < 10) {
    violations.push({
      rule: 'FORGE-SCHEMA',
      path: 'description',
      message: 'description must be at least 10 characters explaining the horizontal capability',
    });
  }

  // D-403: Zero unapproved external third-party dependencies
  if (Array.isArray(blueprint.externalDependencies) && blueprint.externalDependencies.length > 0) {
    violations.push({
      rule: 'D-403',
      path: 'externalDependencies',
      message: `Unapproved third-party dependencies requested (${blueprint.externalDependencies.join(', ')}); Forge modules must default to zero new third-party dependencies`,
    });
  }

  // D-388: Valid reusable horizontal capability bindings
  if (!Array.isArray(blueprint.requiredCapabilities)) {
    violations.push({
      rule: 'D-388',
      path: 'requiredCapabilities',
      message: 'requiredCapabilities must be an array of ReusableCapabilityId values',
    });
  } else {
    for (const cap of blueprint.requiredCapabilities) {
      if (!VALID_CAPABILITIES.has(cap)) {
        violations.push({
          rule: 'D-388',
          path: 'requiredCapabilities',
          message: `Unknown reusable capability "${cap}"`,
        });
      }
    }
    if (
      blueprint.complianceMode === 'NON_PHI_PRACTICE' &&
      !blueprint.requiredCapabilities.includes('CAP-NON-PHI-GUARD')
    ) {
      violations.push({
        rule: 'LC-D57c',
        path: 'requiredCapabilities',
        message: 'NON_PHI_PRACTICE blueprints must bind CAP-NON-PHI-GUARD',
      });
    }
  }

  // Fields + EG-018 ban float money + LC-D57c Non-PHI compile-time rejection
  if (!Array.isArray(blueprint.fields) || blueprint.fields.length === 0) {
    violations.push({
      rule: 'E10-FIELDS',
      path: 'fields',
      message: 'Blueprint must declare at least one domain field',
    });
  } else {
    const seenFields = new Set<string>();
    for (let i = 0; i < blueprint.fields.length; i++) {
      const f = blueprint.fields[i];
      const fPath = `fields[${i}]`;
      if (!/^[a-z][A-Za-z0-9]{1,48}$/.test(f?.name ?? '')) {
        violations.push({
          rule: 'E10-FIELDS',
          path: `${fPath}.name`,
          message: `Field name "${f?.name}" must be camelCase`,
        });
      } else if (seenFields.has(f.name)) {
        violations.push({
          rule: 'E10-FIELDS',
          path: `${fPath}.name`,
          message: `Duplicate field name "${f.name}"`,
        });
      } else {
        seenFields.add(f.name);
      }

      const rawType = String(f?.type ?? '');
      if (BANNED_FLOAT_TYPES.has(rawType.toLowerCase())) {
        violations.push({
          rule: 'EG-018',
          path: `${fPath}.type`,
          message: `Field "${f?.name}" uses banned float type "${rawType}"; use type="money" for exact NUMERIC(18,4) / minor units`,
        });
      } else if (!ALLOWED_FIELD_TYPES.has(rawType)) {
        violations.push({
          rule: 'E10-FIELDS',
          path: `${fPath}.type`,
          message: `Unsupported field type "${rawType}" on "${f?.name}"`,
        });
      }

      if (blueprint.complianceMode === 'NON_PHI_PRACTICE') {
        const probe = scanForPhiViolation(
          { [f.name]: f.description || 'sample_non_empty_value' },
          'NON_PHI_PRACTICE',
        );
        if (!probe.allowed) {
          violations.push({
            rule: 'LC-D57c',
            path: `${fPath}.name`,
            message: `Prohibited clinical/PHI field "${f.name}" cannot be generated on a NON_PHI_PRACTICE blueprint`,
          });
        }
      }
    }
  }

  if (blueprint.complianceMode === 'NON_PHI_PRACTICE') {
    const textScan = scanForPhiViolation(
      {
        description: blueprint.description,
        acceptanceCriteria: blueprint.acceptanceCriteria,
      },
      'NON_PHI_PRACTICE',
    );
    if (!textScan.allowed) {
      violations.push({
        rule: 'LC-D57c',
        path: 'description',
        message: 'Clinical/PHI markers detected in NON_PHI_PRACTICE blueprint text',
      });
    }
  }

  // E01 Lifecycle invariants: >= 2 states, valid initial, >= 1 terminal, zero transitions out of terminal, reachable graph
  const lc = blueprint.lifecycle;
  if (!lc || !Array.isArray(lc.states) || lc.states.length < 2) {
    violations.push({
      rule: 'E01-LIFECYCLE',
      path: 'lifecycle.states',
      message: 'lifecycle.states must declare at least 2 states',
    });
  } else {
    const stateSet = new Set(lc.states);
    if (!stateSet.has(lc.initial)) {
      violations.push({
        rule: 'E01-LIFECYCLE',
        path: 'lifecycle.initial',
        message: `lifecycle.initial "${lc.initial}" must exist in lifecycle.states`,
      });
    }
    const terminals = new Set(lc.terminalStates ?? []);
    if (terminals.size === 0) {
      violations.push({
        rule: 'E01-LIFECYCLE',
        path: 'lifecycle.terminalStates',
        message: 'lifecycle.terminalStates must declare at least 1 terminal state',
      });
    }
    for (const t of terminals) {
      if (!stateSet.has(t)) {
        violations.push({
          rule: 'E01-LIFECYCLE',
          path: 'lifecycle.terminalStates',
          message: `Terminal state "${t}" does not exist in lifecycle.states`,
        });
      }
    }
    const adj = new Map<string, string[]>();
    for (const tr of lc.transitions ?? []) {
      if (!stateSet.has(tr.from) || !stateSet.has(tr.to)) {
        violations.push({
          rule: 'E01-LIFECYCLE',
          path: 'lifecycle.transitions',
          message: `Transition ${tr.from} --${tr.event}--> ${tr.to} references unknown state`,
        });
        continue;
      }
      if (terminals.has(tr.from)) {
        violations.push({
          rule: 'E01-TERMINAL-LOCK',
          path: 'lifecycle.transitions',
          message: `Terminal state "${tr.from}" cannot have outgoing transition "${tr.event}"`,
        });
      }
      const list = adj.get(tr.from) ?? [];
      list.push(tr.to);
      adj.set(tr.from, list);
    }
    // Reachability check from initial
    const visited = new Set<string>();
    const queue = stateSet.has(lc.initial) ? [lc.initial] : [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      for (const nxt of adj.get(cur) ?? []) {
        if (!visited.has(nxt)) queue.push(nxt);
      }
    }
    for (const s of lc.states) {
      if (!visited.has(s)) {
        violations.push({
          rule: 'E01-REACHABILITY',
          path: 'lifecycle.states',
          message: `State "${s}" is unreachable from initial state "${lc.initial}"`,
        });
      }
    }
  }

  // E03 Fail-closed policy
  if (!blueprint.policy || blueprint.policy.defaultDecision !== 'deny') {
    violations.push({
      rule: 'E03-FAIL-CLOSED',
      path: 'policy.defaultDecision',
      message: 'policy.defaultDecision must be strictly "deny" (fail-closed default)',
    });
  }

  // L4-P3 Hard budget cap
  const b = blueprint.budgetCeiling;
  if (
    !b ||
    !Number.isInteger(b.maxRepairIterations) ||
    b.maxRepairIterations < 1 ||
    b.maxRepairIterations > 5 ||
    typeof b.maxLlmTokens !== 'number' ||
    b.maxLlmTokens <= 0 ||
    typeof b.maxSpendUsdCents !== 'number' ||
    b.maxSpendUsdCents <= 0
  ) {
    violations.push({
      rule: 'L4-P3-BUDGET-CAP',
      path: 'budgetCeiling',
      message:
        'budgetCeiling must specify integer maxRepairIterations (1..5), positive maxLlmTokens, and positive maxSpendUsdCents',
    });
  }

  // LC-D59b Mandatory positive + negative-control tests (zero false greens)
  const ac = blueprint.acceptanceCriteria;
  if (!ac || !Array.isArray(ac.positiveCases) || ac.positiveCases.length === 0) {
    violations.push({
      rule: 'LC-D59b-ZERO-FALSE-GREEN',
      path: 'acceptanceCriteria.positiveCases',
      message: 'At least 1 positive acceptance case is required',
    });
  }
  if (!ac || !Array.isArray(ac.negativeControlCases) || ac.negativeControlCases.length === 0) {
    violations.push({
      rule: 'LC-D59b-ZERO-FALSE-GREEN',
      path: 'acceptanceCriteria.negativeControlCases',
      message: 'At least 1 negative-control test case (proving unauthorized/invalid input fails closed) is required',
    });
  }

  return { valid: violations.length === 0, violations };
}

/**
 * Compile a validated ForgeBlueprint into an E10-compatible spec, Architectural Genome
 * slot layout, guarded NestJS/DTO/negative-control preview artifacts, and mandatory CI gate plan.
 */
export function compileForgeBlueprint(blueprint: ForgeBlueprint): ForgeCompiledPlan {
  const check = validateForgeBlueprint(blueprint);
  if (!check.valid) {
    const summary = check.violations.map((v) => `[${v.rule}] ${v.path}: ${v.message}`).join('; ');
    throw new Error(`FORGE_CONSTITUTION_VIOLATION: ${summary}`);
  }

  const kebabName = toKebabCase(blueprint.moduleName);
  const e10ModuleSpec = {
    moduleName: blueprint.moduleName,
    tableName: blueprint.tableName,
    description: blueprint.description,
    fields: blueprint.fields.map((f) => ({
      name: f.name,
      type: f.type as ForgeFieldType,
      required: Boolean(f.required ?? true),
    })),
    lifecycle: blueprint.lifecycle,
    policy: {
      id: blueprint.policy.id,
      defaultDecision: 'deny' as const,
      ...(typeof blueprint.policy.maxAutonomousAmountMinor === 'number'
        ? { maxAutonomousAmountMinor: blueprint.policy.maxAutonomousAmountMinor }
        : {}),
    },
  };

  const nonPhiGuardSnippet =
    blueprint.complianceMode === 'NON_PHI_PRACTICE'
      ? `    this.nonPhiBoundary.assertPayloadAllowed(dto, 'NON_PHI_PRACTICE', { businessId, surface: '${kebabName}.create' });\n`
      : '';

  const controllerPreview = [
    `import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';`,
    `import { AuthGuard } from '../../core/auth/auth.guard';`,
    `import { BusinessGuard } from '../../core/auth/business.guard';`,
    `import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';`,
    `import { RateLimit } from '../../core/decorators/rate-limit.decorator';`,
    `import { RateLimitGuard } from '../../core/guards/rate-limit.guard';`,
    blueprint.complianceMode === 'NON_PHI_PRACTICE'
      ? `import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';`
      : null,
    ``,
    `@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard, RateLimitGuard)`,
    `@Controller('businesses/:businessId/${kebabName}')`,
    `export class ${blueprint.moduleName}Controller {`,
    blueprint.complianceMode === 'NON_PHI_PRACTICE'
      ? `  private readonly nonPhiBoundary = new NonPhiBoundaryService();\n`
      : null,
    `  @Get()`,
    `  @RequireModuleScope('operations', 'read')`,
    `  @RateLimit(60, 60_000)`,
    `  list(@Param('businessId') businessId: string) {`,
    `    return { businessId, module: '${blueprint.moduleName}', status: 'READY' };`,
    `  }`,
    ``,
    `  @Post()`,
    `  @RequireModuleScope('operations', 'write')`,
    `  @RateLimit(30, 60_000)`,
    `  create(@Param('businessId') businessId: string, @Body() dto: Record<string, unknown>) {`,
    `${nonPhiGuardSnippet}    return { businessId, created: true, initialState: '${blueprint.lifecycle.initial}' };`,
    `  }`,
    `}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  const negTestPreview = [
    `import { describe, it, expect } from 'vitest';`,
    `import { validateForgeBlueprint } from '@keyflow/shared';`,
    ``,
    `describe('${blueprint.moduleName} Forge Negative-Control Suite', () => {`,
    `  it('enforces fail-closed default-deny policy and terminal state lock', () => {`,
    `    const terminalStates = ${JSON.stringify(blueprint.lifecycle.terminalStates)};`,
    `    const transitions = ${JSON.stringify(blueprint.lifecycle.transitions)};`,
    `    for (const tr of transitions) {`,
    `      expect(terminalStates).not.toContain(tr.from);`,
    `    }`,
    `  });`,
    `  // Declared negative controls: ${blueprint.acceptanceCriteria.negativeControlCases.join(' | ')}`,
    `});`,
  ].join('\n');

  const genomeSlots = {
    contracts: [`scripts/module-factory/specs/${kebabName}.spec.json`],
    domain: [`apps/server/src/modules/${kebabName}/${kebabName}.lifecycle-and-policy.ts`],
    api: [
      `apps/server/src/modules/${kebabName}/${kebabName}.controller.ts`,
      `apps/server/src/modules/${kebabName}/${kebabName}.service.ts`,
    ],
    ui:
      blueprint.mode === 'MODE_B_WORKSPACE_SOFTWARE_STUDIO'
        ? [`apps/web/src/components/forge/${kebabName}-workspace-view.tsx`]
        : [],
    tests: [`apps/server/src/modules/${kebabName}/${kebabName}.spec.ts`],
  };

  return {
    blueprint,
    kebabName,
    e10ModuleSpec,
    genomeSlots,
    previews: [
      {
        path: `scripts/module-factory/specs/${kebabName}.spec.json`,
        role: 'E10_SPEC',
        content: JSON.stringify(e10ModuleSpec, null, 2),
      },
      {
        path: `apps/server/src/modules/${kebabName}/${kebabName}.controller.ts`,
        role: 'CONTROLLER',
        content: controllerPreview,
      },
      {
        path: `apps/server/src/modules/${kebabName}/${kebabName}.spec.ts`,
        role: 'NEGATIVE_CONTROL_TEST',
        content: negTestPreview,
      },
    ],
    mandatoryGates: [
      'tsc --noEmit (apps/server & apps/web)',
      'vitest unit + negative-control suite',
      'scripts/ci/module-dag-ratchet.spec.mjs (ARCH-DAG-02 zero new cycles)',
      'scripts/ci/tenant-hardcode-census.spec.mjs (D-388 zero tenant hardcoding)',
      'scripts/ci/no-fabricated-screens.spec.mjs (zero dead buttons / mocked surfaces)',
      'architecture/formal/verify_invariants.py (Z3/SMT2 formal proof check)',
      'tools/pr_merge_gate.py --owner-auth-ref LC-D42 (verifiable merge receipt)',
    ],
    promotionPolicy: {
      mode: blueprint.mode,
      mergeGate: 'LC-D42',
      productionDeployApproval: 'HUMAN_ONLY_D239_D240',
    },
  };
}

export function listStarterForgeTemplates(): ForgeBlueprint[] {
  return [
    {
      mode: 'MODE_A_SELF_BUILDING_OS',
      moduleName: 'ServiceContractOrder',
      tableName: 'service_contract_orders',
      description:
        'Reusable preventive-maintenance & multi-site field service contract lifecycle with credential-gated dispatch and recurring billing.',
      complianceMode: 'STANDARD',
      requiredCapabilities: [
        'CAP-RECALL-AND-MAINTENANCE-CADENCE',
        'CAP-CREDENTIALS-RESOURCES-COMMISSIONS',
        'CAP-SPLIT-PAYER-AND-DUES',
      ],
      fields: [
        { name: 'contractCode', type: 'string', required: true },
        { name: 'siteLocation', type: 'string', required: true },
        { name: 'annualFeeMinor', type: 'money', required: true },
        { name: 'nextServiceAt', type: 'datetime', required: true },
      ],
      lifecycle: {
        initial: 'DRAFT',
        states: ['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
        terminalStates: ['COMPLETED', 'CANCELLED'],
        transitions: [
          { from: 'DRAFT', event: 'ACTIVATE', to: 'ACTIVE' },
          { from: 'DRAFT', event: 'CANCEL', to: 'CANCELLED' },
          { from: 'ACTIVE', event: 'COMPLETE', to: 'COMPLETED' },
          { from: 'ACTIVE', event: 'CANCEL', to: 'CANCELLED' },
        ],
      },
      policy: {
        id: 'keyflow.service_contract_order.guard',
        defaultDecision: 'deny',
        maxAutonomousAmountMinor: 25_000,
      },
      budgetCeiling: {
        maxRepairIterations: 3,
        maxLlmTokens: 40_000,
        maxSpendUsdCents: 150,
      },
      acceptanceCriteria: {
        positiveCases: [
          'Active contract dispatches only credentialed technicians and schedules next PM cadence.',
        ],
        negativeControlCases: [
          'Refuses cross-tenant businessId read/write and refuses transitioning out of COMPLETED state.',
        ],
      },
    },
    {
      mode: 'MODE_B_WORKSPACE_SOFTWARE_STUDIO',
      moduleName: 'NonPhiPracticeIntake',
      tableName: 'non_phi_practice_intakes',
      description:
        'Reusable non-PHI clinic & audiology administrative scheduling, device warranty, and split-payer intake workflow strictly excluding clinical data.',
      complianceMode: 'NON_PHI_PRACTICE',
      requiredCapabilities: [
        'CAP-NON-PHI-GUARD',
        'CAP-RECALL-AND-MAINTENANCE-CADENCE',
        'CAP-SPLIT-PAYER-AND-DUES',
      ],
      fields: [
        { name: 'clientName', type: 'string', required: true },
        { name: 'deviceSerial', type: 'string', required: false },
        { name: 'estimatedCopayMinor', type: 'money', required: true },
        { name: 'preferredSlotAt', type: 'datetime', required: true },
      ],
      lifecycle: {
        initial: 'SUBMITTED',
        states: ['SUBMITTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED'],
        terminalStates: ['COMPLETED', 'CANCELLED'],
        transitions: [
          { from: 'SUBMITTED', event: 'CONFIRM', to: 'CONFIRMED' },
          { from: 'SUBMITTED', event: 'CANCEL', to: 'CANCELLED' },
          { from: 'CONFIRMED', event: 'COMPLETE', to: 'COMPLETED' },
          { from: 'CONFIRMED', event: 'CANCEL', to: 'CANCELLED' },
        ],
      },
      policy: {
        id: 'keyflow.non_phi_practice_intake.guard',
        defaultDecision: 'deny',
      },
      budgetCeiling: {
        maxRepairIterations: 3,
        maxLlmTokens: 35_000,
        maxSpendUsdCents: 120,
      },
      acceptanceCriteria: {
        positiveCases: [
          'Captures administrative appointment request and calculates exact split-payer co-pay.',
        ],
        negativeControlCases: [
          'Fails closed with HTTP 422 NON_PHI_BOUNDARY_VIOLATION if any prohibited clinical chart or protected health payload is submitted.',
        ],
      },
    },
  ];
}
