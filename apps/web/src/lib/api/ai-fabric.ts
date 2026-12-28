import { apiGet } from "@/lib/api";

export type AiFabricMode =
  | "FEDERATED_ZERO_DOLLAR"
  | "DIRECT_OLLAMA"
  | "CLOUD_ONLY";

export interface AiFabricNodeSummary {
  id: string;
  engine: string;
  hardwareTier: string;
  transport: string;
  costPer1MTokensUsd: number;
  circuitState: "CLOSED" | "OPEN" | "HALF_OPEN";
  ewmaLatencyMs: number;
  inFlight: number;
  totalRequests: number;
  totalFailures: number;
  lastHealthOkUtc: string | null;
}

export interface AiFabricStatusResponse {
  configured: boolean;
  mode: AiFabricMode;
  activeLocalNodes: number;
  totalNodes: number;
  overflowPolicy: string | null;
  directOllamaConfigured: boolean;
  installedModels?: string[];
  defaultOllamaModel?: string | null;
  preferLocalOllama?: boolean;
  snapshot: {
    overflowPolicy: string;
    dailyCloudBudgetUsd: number;
    dailyCloudSpendUsd: number;
    aggregates: {
      totalLocalSuccess: number;
      totalCloudSuccess: number;
      totalFailovers: number;
      totalPhiBlocks: number;
      activeTenantsCount: number;
    };
    nodes: AiFabricNodeSummary[];
  } | null;
}

export async function fetchAiFabricStatus(businessId: string) {
  return apiGet<AiFabricStatusResponse>(
    `/ai/businesses/${encodeURIComponent(businessId)}/ai/fabric/status`,
  );
}
