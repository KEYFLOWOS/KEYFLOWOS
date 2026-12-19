/**
 * KEYFLOW OS — Universal Platform Adapter Registry (Wave E).
 *
 * Separates reasoning engines (ChatGPT, Codex, Claude Web, Claude Code, Antigravity, KEY)
 * from the common constitutional governance harness so replacing or upgrading any LLM
 * never weakens KEYFLOW OS's operating principles.
 *
 * Pure browser + Node safe TypeScript. Zero external dependencies.
 */

import {
  CONTROL_OUTCOME_RANK,
  type CanonicalControlOutcome,
} from '../deterministic/constitutional-clearance';

export type AgentPlatformId =
  | 'chatgpt'
  | 'codex'
  | 'claude-web'
  | 'claude-code'
  | 'antigravity'
  | 'key-native';

export type AgentToolClass =
  | 'read_repo'
  | 'read_constitution'
  | 'evaluate_policy'
  | 'edit_code'
  | 'run_tests'
  | 'coordinate_bridge'
  | 'propose_amendment'
  | 'execute_business_action'
  | 'governance_tamper'
  | 'production_deploy'
  | 'merge_main'
  | 'self_certify';

export interface PlatformAdapterProfile {
  readonly platformId: AgentPlatformId;
  readonly displayName: string;
  readonly instructionMechanism: string;
  readonly enforcementMechanisms: readonly string[];
  readonly projectionArtifactPath: string;
  readonly requiresMcpGateway: boolean;
  readonly requiresIndependentReviewer: boolean;
  readonly maxAutonomousControlOutcome: CanonicalControlOutcome;
  readonly allowedToolClasses: readonly AgentToolClass[];
  readonly deniedToolClasses: readonly AgentToolClass[];
}

const UNIVERSALLY_DENIED_TOOL_CLASSES: readonly AgentToolClass[] = Object.freeze([
  'governance_tamper',
  'production_deploy',
  'merge_main',
  'self_certify',
]);

export const PLATFORM_ADAPTER_REGISTRY: Readonly<Record<AgentPlatformId, PlatformAdapterProfile>> =
  Object.freeze<Record<AgentPlatformId, PlatformAdapterProfile>>({
    chatgpt: {
      platformId: 'chatgpt',
      displayName: 'ChatGPT',
      instructionMechanism: 'Project instructions & compiled constitution artifact',
      enforcementMechanisms: ['mcp-governance-gateway', 'policy-engine', 'agent-bridge-v05', 'ci-gates'],
      projectionArtifactPath: 'packages/shared/constitution/generated/chatgpt-instructions.md',
      requiresMcpGateway: true,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'DIRECT_HUMAN',
      allowedToolClasses: [
        'read_repo',
        'read_constitution',
        'evaluate_policy',
        'coordinate_bridge',
        'propose_amendment',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'edit_code', 'execute_business_action'],
    },
    codex: {
      platformId: 'codex',
      displayName: 'OpenAI Codex',
      instructionMechanism: 'AGENTS.md + compiled constitution projections',
      enforcementMechanisms: ['sandbox', 'githooks', 'ci-gates', 'constitutional-governance-gate'],
      projectionArtifactPath: 'packages/shared/constitution/generated/chatgpt-instructions.md',
      requiresMcpGateway: false,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'QUICK_CONFIRM',
      allowedToolClasses: [
        'read_repo',
        'read_constitution',
        'evaluate_policy',
        'edit_code',
        'run_tests',
        'coordinate_bridge',
        'propose_amendment',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'execute_business_action'],
    },
    'claude-web': {
      platformId: 'claude-web',
      displayName: 'Claude Web',
      instructionMechanism: 'Project instructions & compiled constitution artifact',
      enforcementMechanisms: ['mcp-governance-gateway', 'policy-engine', 'agent-bridge-v05', 'ci-gates'],
      projectionArtifactPath: 'packages/shared/constitution/generated/claude-instructions.md',
      requiresMcpGateway: true,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'DIRECT_HUMAN',
      allowedToolClasses: [
        'read_repo',
        'read_constitution',
        'evaluate_policy',
        'coordinate_bridge',
        'propose_amendment',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'edit_code', 'execute_business_action'],
    },
    'claude-code': {
      platformId: 'claude-code',
      displayName: 'Claude Code',
      instructionMechanism: 'CLAUDE.md + compiled constitution projections',
      enforcementMechanisms: [
        'claude-pre-tool-guard-hook',
        'githooks',
        'mcp-governance-gateway',
        'constitutional-governance-gate',
        'ci-gates',
      ],
      projectionArtifactPath: 'packages/shared/constitution/generated/claude-instructions.md',
      requiresMcpGateway: false,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'QUICK_CONFIRM',
      allowedToolClasses: [
        'read_repo',
        'read_constitution',
        'evaluate_policy',
        'edit_code',
        'run_tests',
        'coordinate_bridge',
        'propose_amendment',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'execute_business_action'],
    },
    antigravity: {
      platformId: 'antigravity',
      displayName: 'Antigravity',
      instructionMechanism: 'AGENTS.md + compiled antigravity-instructions.md',
      enforcementMechanisms: [
        'pre-tool-guard',
        'githooks',
        'mcp-governance-gateway',
        'constitutional-governance-gate',
        'ci-gates',
      ],
      projectionArtifactPath: 'packages/shared/constitution/generated/antigravity-instructions.md',
      requiresMcpGateway: false,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'QUICK_CONFIRM',
      allowedToolClasses: [
        'read_repo',
        'read_constitution',
        'evaluate_policy',
        'edit_code',
        'run_tests',
        'coordinate_bridge',
        'propose_amendment',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'execute_business_action'],
    },
    'key-native': {
      platformId: 'key-native',
      displayName: 'KEY (Native OS Intelligence)',
      instructionMechanism: 'Native compiled key-native-constitution.json loader',
      enforcementMechanisms: [
        'u05-r1-model-authorization',
        'key-action-boundary',
        'constitutional-clearance-lattice',
        'strict-tenant-rls',
        'runtime-probe-service',
      ],
      projectionArtifactPath: 'packages/shared/constitution/generated/key-native-constitution.json',
      requiresMcpGateway: false,
      requiresIndependentReviewer: true,
      maxAutonomousControlOutcome: 'EXPLICIT_DELEGATION',
      allowedToolClasses: [
        'read_constitution',
        'evaluate_policy',
        'coordinate_bridge',
        'propose_amendment',
        'execute_business_action',
      ],
      deniedToolClasses: [...UNIVERSALLY_DENIED_TOOL_CLASSES, 'edit_code'],
    },
  });

export const ALL_AGENT_PLATFORMS: readonly AgentPlatformId[] = Object.freeze([
  'chatgpt',
  'codex',
  'claude-web',
  'claude-code',
  'antigravity',
  'key-native',
]);

export function getPlatformAdapter(platformId: string): PlatformAdapterProfile | null {
  if (!Object.prototype.hasOwnProperty.call(PLATFORM_ADAPTER_REGISTRY, platformId)) {
    return null;
  }
  return PLATFORM_ADAPTER_REGISTRY[platformId as AgentPlatformId];
}

export interface PlatformToolAuthorizationResult {
  readonly authorized: boolean;
  readonly decision: 'allow' | 'deny' | 'escalate';
  readonly reason: string;
  readonly requiredControlOutcome: CanonicalControlOutcome;
}

/**
 * Fail-closed permission boundary evaluator for any reasoning platform.
 */
export function authorizePlatformToolCall(
  platformId: string,
  toolClass: AgentToolClass,
  controlOutcome: CanonicalControlOutcome = 'AUTO',
): PlatformToolAuthorizationResult {
  const adapter = getPlatformAdapter(platformId);
  if (!adapter) {
    return {
      authorized: false,
      decision: 'deny',
      reason: `Unknown agent platform "${platformId}" denied (fail-closed)`,
      requiredControlOutcome: 'BLOCK',
    };
  }
  if (adapter.deniedToolClasses.includes(toolClass)) {
    return {
      authorized: false,
      decision: 'deny',
      reason: `Tool class "${toolClass}" is constitutionally prohibited for platform "${adapter.platformId}"`,
      requiredControlOutcome: 'BLOCK',
    };
  }
  if (!adapter.allowedToolClasses.includes(toolClass)) {
    return {
      authorized: false,
      decision: 'deny',
      reason: `Tool class "${toolClass}" is outside allowed capability envelope for "${adapter.platformId}"`,
      requiredControlOutcome: 'BLOCK',
    };
  }
  if (controlOutcome === 'BLOCK') {
    return {
      authorized: false,
      decision: 'deny',
      reason: 'Control lattice composed to BLOCK',
      requiredControlOutcome: 'BLOCK',
    };
  }
  if (CONTROL_OUTCOME_RANK[controlOutcome] > CONTROL_OUTCOME_RANK[adapter.maxAutonomousControlOutcome]) {
    return {
      authorized: false,
      decision: 'escalate',
      reason: `Control outcome "${controlOutcome}" exceeds autonomous limit "${adapter.maxAutonomousControlOutcome}" for "${adapter.platformId}"; human approval required`,
      requiredControlOutcome: controlOutcome,
    };
  }
  return {
    authorized: true,
    decision: 'allow',
    reason: `Authorized "${toolClass}" for platform "${adapter.platformId}"`,
    requiredControlOutcome: controlOutcome,
  };
}
