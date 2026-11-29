export interface AsyncWriteTracker {
  drain(): Promise<void>;
  inFlight(): number;
  restore(): void;
}

export declare function trackAsyncWrites(targets: Array<[object, string]>): AsyncWriteTracker;
