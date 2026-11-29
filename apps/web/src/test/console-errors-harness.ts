/**
 * P297 round 2: the real console.error recorder's install and the three checks vitest.setup.ts runs on it (a test's
 * start, a test's end, a file's end). Only vitest.setup.ts imports this module (src/test/__tests__/console-errors.test.ts
 * pins it): a test cannot clear or check the real recorder, only declare what it expects (allowConsoleError, in
 * console-errors.ts). Review B: the checks themselves are console-errors.ts's checkTestStart, checkTestEnd and
 * checkFileEnd (tested there); this module only hands them the real recorder, and puts a replaced console object back.
 */
import { join } from "node:path";
import {
  createConsoleErrorRecorder, checkTestStart, checkTestEnd, checkFileEnd, isListed, type ConsoleErrorRecorder,
} from "./console-errors";

const SRC = join(__dirname, "..");
const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const g = globalThis as unknown as Record<symbol, ConsoleErrorRecorder | undefined>;
const installedConsole = globalThis.console;
const recorder = () =>
  (g[KEY] ??= createConsoleErrorRecorder(installedConsole as unknown as { error: (...args: unknown[]) => void }));
/** Puts the console the recorder is installed on back on globalThis (vi.stubGlobal("console", ...)); answers the one found. */
const putConsoleBack = (): unknown => {
  const now = globalThis.console;
  if (now !== recorder().target) globalThis.console = recorder().target as unknown as Console;
  return now;
};

export const installConsoleErrorRecorder = (): void => recorder().install();
export const startTest = (testPath: string | undefined): void => checkTestStart(recorder(), { listed: isListed(testPath, SRC) });
export const endTestCheck = (testPath: string | undefined): void => checkTestEnd(recorder(), { listed: isListed(testPath, SRC), consoleNow: putConsoleBack() });
export const endFileCheck = (testPath: string | undefined): void => checkFileEnd(recorder(), { listed: isListed(testPath, SRC), consoleNow: putConsoleBack() });
