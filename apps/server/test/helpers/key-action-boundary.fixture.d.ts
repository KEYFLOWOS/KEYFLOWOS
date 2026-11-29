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
  tickets: (businessId?: string) => Promise<Array<Record<string, unknown>>>;
  claims: (businessId?: string) => Promise<Array<Record<string, unknown>>>;
  actions: (businessId?: string) => Promise<Array<Record<string, unknown>>>;
  action: (id: string) => Promise<Record<string, unknown> | undefined>;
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
): Promise<{ ok: T; err?: undefined } | { ok?: undefined; err: unknown }>;
