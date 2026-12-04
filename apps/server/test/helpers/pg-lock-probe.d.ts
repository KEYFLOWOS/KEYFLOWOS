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
  /** The relation whose row the backend is at (a tuple lock held or waited on it), or null for none. */
  rowLockOn: string | null;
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
export interface WaitOptions { known?: number[]; pid?: number; timeoutMs?: number; intervalMs?: number; what?: string }
export declare function waitForLockWaiters(
  run: SqlRunner,
  holderPid: number,
  specs: LockModeSpec | LockModeSpec[],
  n: number,
  opts?: WaitOptions,
): Promise<LockWaiter[]>;
export declare function waitForLockWaiter(
  run: SqlRunner,
  holderPid: number,
  specs: LockModeSpec | LockModeSpec[],
  opts?: WaitOptions,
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
