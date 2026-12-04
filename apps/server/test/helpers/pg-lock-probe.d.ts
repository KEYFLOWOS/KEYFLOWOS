export type SqlRow = Record<string, unknown>;
export type SqlRunner = (sql: string, params?: unknown[]) => Promise<SqlRow[]>;

export interface PgLock {
  locktype: string;
  relation: string | null;
  mode: string;
  granted: boolean;
}

export interface LockModeSpec {
  relation: string;
  holds: string;
  waitsOn: string[];
  atRowLock: boolean;
}

export interface LockWaiter {
  pid: number;
  blockedBy: number[];
  locks: PgLock[];
}

export interface HolderRow {
  pid: number;
  xs: string | null;
  state: string;
  query?: string | null;
}

export declare const IDLE_IN_TRANSACTION: readonly string[];
export declare function prismaRunner(db: { $queryRawUnsafe: (sql: string, ...params: unknown[]) => Promise<unknown> }): SqlRunner;
export declare function pgRunner(client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: SqlRow[] }> }): SqlRunner;
export declare function waitersBehind(run: SqlRunner, pid: number): Promise<number>;
export declare function lockWaitersBehind(run: SqlRunner, holderPid: number): Promise<LockWaiter[]>;
export declare function matchesLockMode(locks: PgLock[], spec: LockModeSpec): boolean;
export declare function waitForLockWaiter(
  run: SqlRunner,
  holderPid: number,
  spec: LockModeSpec,
  opts?: { known?: number[]; timeoutMs?: number; intervalMs?: number; what?: string },
): Promise<LockWaiter>;
export declare function createHolderTally(): {
  record(rows: HolderRow[]): void;
  readonly samples: number;
  holders(): string[];
};
export declare function confirmedHolders(samples: HolderRow[][]): string[];
export declare function sampleConfirmedHolders(opts: {
  run: SqlRunner;
  pids: () => number[];
  states?: readonly string[];
  intervalMs?: number;
  close?: () => Promise<unknown> | unknown;
}): { stop(): Promise<{ samples: number; holders: string[] }> };
export declare function raceBudget(opts: { waits: number; barrierMs: number; maxWaitMs?: number; trials?: number; slackMs?: number }): number;
