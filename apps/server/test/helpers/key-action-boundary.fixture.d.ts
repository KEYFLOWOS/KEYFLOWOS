import type { Mock } from 'vitest';
import type { db } from '@keyflow/db';
import type { PrismaService } from '../../src/core/prisma/prisma.service';
import type { HelpdeskService } from '../../src/modules/helpdesk/helpdesk.service';
import type { AiOversightService } from '../../src/modules/ai/ai-oversight.service';
import type { CapabilityContractService } from '../../src/modules/capabilities/capability-contract.service';
import type {
  KeyActionBoundaryService,
  ActionNotClearedError,
} from '../../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { KeyActionProposalService } from '../../src/modules/key-autonomy/key-action-proposal.service';

export interface BoundaryActionEnvelope {
  material: Record<string, unknown>;
  [key: string]: unknown;
}

export interface BoundaryOutcomeEvidence {
  status?: string;
  clearance?: string;
  entity?: { id?: string; [key: string]: unknown } | null;
  fingerprint?: string | null;
  principalChain: {
    requestedBy?: string | null;
    proposedBy?: string | null;
    approvedBy?: string | null;
    executedFor?: string | null;
    executedBy?: string | null;
  };
  [key: string]: unknown;
}

export interface BoundaryControlRequirement {
  kind?: string;
  minApprovalTier?: number;
  shadow: Record<string, unknown>;
  [key: string]: unknown;
}

export interface BoundaryControlEvidence {
  kind?: string;
  assumptions: { basis?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface BoundaryActionRow {
  id: string;
  business_id: string;
  status: string;
  action_type: string;
  capability_name: string | null;
  capability_version: number | null;
  execution_surface: string | null;
  action_fingerprint: string | null;
  requires_approval: boolean;
  requested_by: string | null;
  proposed_by: string | null;
  approved_by: string | null;
  plan_step_id: string | null;
  source_id: string | null;
  expires_at: Date | string | null;
  evidence_expires_at: Date | string;
  executed_at: Date | string | null;
  created_at: Date | string;
  action_envelope: BoundaryActionEnvelope;
  outcome_evidence: BoundaryOutcomeEvidence;
  control_requirement: BoundaryControlRequirement;
  control_evidence: BoundaryControlEvidence;
  execution_result: { id?: string; title?: string; status?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface BoundaryTicketRow {
  id: string;
  business_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  contact_id: string | null;
  [key: string]: unknown;
}

export interface BoundaryClaimRow {
  id: string;
  business_id: string;
  idempotency_key: string;
  status: string;
  request_hash: string | null;
  response: { supportTicketId?: string; [key: string]: unknown } | null;
  [key: string]: unknown;
}

export interface BoundarySettledError extends Error {
  code?: string;
  retryable?: boolean;
  disposition?: string;
  actionId?: string | null;
  requirement?: { kind: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface BoundaryFixture {
  db: typeof db;
  prisma: PrismaService;
  boundary: KeyActionBoundaryService;
  oversight: AiOversightService;
  helpdesk: HelpdeskService;
  capabilities: CapabilityContractService;
  events: { emitted: Array<{ name: string; payload: unknown }> };
  temporal: { emit: Mock };
  executionLog: { logToolExecution: Mock };
  proposals: KeyActionProposalService;
  autonomyOrchestrator: { evaluateAction: Mock };
  provide: (token: unknown, instance: unknown) => void;
  moduleRef: { get: (token: unknown) => unknown };
  tokens: {
    HelpdeskService: typeof HelpdeskService;
    AiOversightService: typeof AiOversightService;
    KeyActionBoundaryService: typeof KeyActionBoundaryService;
  };
  errors: {
    ActionNotClearedError: typeof ActionNotClearedError;
  };
  ID: Record<string, string>;
  P: string;
  seed: () => Promise<void>;
  reset: () => Promise<void>;
  cleanup: () => Promise<void>;
  tickets: (businessId?: string) => Promise<BoundaryTicketRow[]>;
  claims: (businessId?: string) => Promise<BoundaryClaimRow[]>;
  actions: (businessId?: string) => Promise<BoundaryActionRow[]>;
  action: (id: string) => Promise<BoundaryActionRow>;
  setAutonomy: (
    level: number | null,
    opts?: { blockedTools?: string[]; approvedTools?: string[] },
  ) => Promise<void>;
  assertNoUnknownState: () => Promise<void>;
}

export declare function buildBoundaryFixture(P: string): Promise<BoundaryFixture>;

export declare function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
};

export declare const sleep: (ms: number) => Promise<void>;

export declare function settle<T>(
  p: Promise<T>,
): Promise<{ ok: T; err?: undefined } | { ok?: undefined; err: BoundarySettledError }>;
