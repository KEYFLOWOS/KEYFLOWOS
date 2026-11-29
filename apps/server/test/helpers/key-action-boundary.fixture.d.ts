import type { db } from '@keyflow/db';
import type { PrismaService } from '../../src/core/prisma/prisma.service';
import type { HelpdeskService } from '../../src/modules/helpdesk/helpdesk.service';
import type { AiOversightService } from '../../src/modules/ai/ai-oversight.service';
import type { AiExecutionLogService } from '../../src/modules/ai/ai-execution-log.service';
import type { CapabilityContractService } from '../../src/modules/capabilities/capability-contract.service';
import type { TemporalFlowService } from '../../src/modules/temporal-flow/temporal-flow.service';
import type {
  KeyActionBoundaryService,
  ActionNotClearedError,
} from '../../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { KeyActionProposalService } from '../../src/modules/key-autonomy/key-action-proposal.service';

export interface BoundaryFixture {
  db: typeof db;
  prisma: PrismaService;
  boundary: KeyActionBoundaryService;
  oversight: AiOversightService;
  helpdesk: HelpdeskService;
  capabilities: CapabilityContractService;
  events: { emitted: Array<{ name: string; payload: unknown }> };
  temporal: TemporalFlowService;
  executionLog: AiExecutionLogService;
  proposals: KeyActionProposalService;
  autonomyOrchestrator: Record<string, unknown>;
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
  tickets: (businessId?: string) => Promise<Array<Record<string, unknown>>>;
  claims: (actionId: string) => Promise<Array<Record<string, unknown>>>;
  actions: (businessId?: string) => Promise<Array<Record<string, unknown>>>;
  action: (actionId: string) => Promise<Record<string, unknown> | null>;
  setAutonomy: (businessId: string, level: string) => Promise<void>;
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
): Promise<{ ok: T; err?: undefined } | { ok?: undefined; err: unknown }>;
