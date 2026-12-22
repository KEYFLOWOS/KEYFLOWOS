export const UNIT_NETWORK_REFUSED: string;
export function isLoopbackHost(host: string): boolean;
export class UnitNetworkRefusedError extends Error {
  code: string;
  constructor(message: string);
}
export function stripProxyEnv(env: Record<string, string | undefined>): void;
export function unitNetworkGuardProxyEndpoints(): string[];
export function installUnitNetworkGuard(by?: string): void;
export function takeUnitNetworkViolations(): Array<Record<string, unknown>>;
export function assertNoUnitNetworkViolations(): void;
