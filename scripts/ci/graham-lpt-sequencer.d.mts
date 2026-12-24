export interface GrahamLptSequencerOptions {
  repoRoot?: string;
  timingsPath?: string;
}

export function normalizeSpecRelPath(moduleId: string, repoRoot?: string): string;
export function loadTimingsMap(timingsPath?: string): Record<string, number>;
export function partitionSpecsGrahamLpt<T>(
  specs: T[],
  options: {
    shardIndex: number;
    shardCount: number;
    timingsMap?: Record<string, number>;
    repoRoot?: string;
    getModuleId?: (spec: T) => string;
    getFileSizeBytes?: (moduleId: string) => number;
  },
): T[];

export function createGrahamLptSequencer<TBase extends new (...args: never[]) => object>(
  BaseSequencerClass: TBase,
  options?: GrahamLptSequencerOptions,
): TBase;
