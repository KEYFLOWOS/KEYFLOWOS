/**
 * P297 round 2: the real console.error recorder's install, per-test start and end, file end, and runtime check. Only
 * vitest.setup.ts imports this module (src/test/__tests__/console-errors.test.ts pins it): a test cannot clear or check
 * the real recorder, only declare what it expects (allowConsoleError, in console-errors.ts).
 */
import { createConsoleErrorRecorder, type ConsoleErrorRecorder } from "./console-errors";

const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const g = globalThis as unknown as Record<symbol, ConsoleErrorRecorder | undefined>;
const recorder = () =>
  (g[KEY] ??= createConsoleErrorRecorder(console as unknown as { error: (...args: unknown[]) => void }));

export const installConsoleErrorRecorder = (): void => recorder().install();
export const beginTest = (): string[] => recorder().beginTest();
export const endTest = (): { undeclared: string[]; unused: string[] } => recorder().endTest();
export const endFile = (): string[] => recorder().endFile();
export const recorderInPlace = (): boolean => recorder().isInstalled();
export const restoreRecorder = (): void => recorder().restore();
