/**
 * Hexagonal Architecture Port for the FLOW_TOOLS Catalog (Wave 11 ARCH-DAG-02).
 *
 * Breaks `capabilities -> ai` and `structure -> ai` (`ai <-> structure` bidirectional pair)
 * while keeping `apps/server/src/modules/ai/flow-tool-registry.ts` untouched in place for
 * static AST/policy gates (`action-boundary-adoption.spec.mjs`, `honest-capability-registry.spec.mjs`).
 * Zero imports from `apps/server/src/modules/`.
 */

export const FLOW_TOOL_CATALOG_PORT = Symbol.for('KEYFLOWOS.PORT.FLOW_TOOL_CATALOG');

export interface FlowToolSummary {
  name: string;
  description: string;
  family?: string;
  effectClass?: string;
  idempotency?: string;
  reversibility?: string;
  contractVersion?: number;
  riskLevel: 'low' | 'medium' | 'high';
  riskTier: 1 | 2 | 3 | 4;
  manualEquivalentRoute?: string;
  changedEntities?: string[];
  parameters: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FlowToolCatalogPort {
  readonly tools: readonly FlowToolSummary[];
  getToolByName(name: string): FlowToolSummary | undefined;
}

let registeredCatalog: readonly FlowToolSummary[] = [];

export function registerFlowToolCatalog(tools: readonly FlowToolSummary[]): void {
  registeredCatalog = tools;
}

export function getRegisteredFlowTools(): readonly FlowToolSummary[] {
  return registeredCatalog;
}
