export declare const DEFAULT_TIMINGS_PATH: string;
export declare const DEFAULT_FILE_MS: number;

export interface LptItem<T> {
  key: string;
  value: T;
}

export interface LptTimingsMap {
  defaultMs: number;
  files: Record<string, number>;
}

export interface LptPartitionOptions {
  shardCount: number;
  timings?: Record<string, number>;
  defaultMs?: number;
  shardBiasMs?: number[];
}

export interface LptSelectOptions extends LptPartitionOptions {
  shardIndex: number;
}

export declare function normalizePosixRel(filePath: string, repoRoot?: string): string;
export declare function loadTimingsMap(timingsPath?: string): LptTimingsMap;
export declare function partitionLpt<T>(items: LptItem<T>[], opts?: LptPartitionOptions): { bins: T[][]; loads: number[] };
export declare function selectLptShard<T>(items: LptItem<T>[], opts?: LptSelectOptions): T[];
