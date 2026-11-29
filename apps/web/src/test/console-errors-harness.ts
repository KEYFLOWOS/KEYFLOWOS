/**
 * P297: the real console.error recorder and the three checks vitest.setup.ts runs on it (a test's start, a test's end,
 * a file's end). Only vitest.setup.ts imports this module (src/test/__tests__/console-errors.test.ts pins it).
 * R3 (review A): the recorder lives here, in module scope (each test file runs in its own process, so this module is
 * evaluated once per file); globalThis holds only its frozen facade (allow, said), fixed in place, so a test cannot
 * reach it to begin, end or patch a test; and globalThis.console is the recorder's watched console, so any replacement
 * of console.error is seen as it happens. The checks themselves are console-errors.ts's checkTestStart, checkTestEnd and
 * checkFileEnd (tested there).
 */
import { join } from "node:path";
import { createConsoleErrorRecorder, checkTestStart, checkTestEnd, checkFileEnd, isListed } from "./console-errors";

const SRC = join(__dirname, "..");
const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const rec = createConsoleErrorRecorder(console as unknown as { error: (...args: unknown[]) => void });
if (Object.getOwnPropertyDescriptor(globalThis, KEY)) throw new Error("the console.error recorder is installed twice in one file");
Object.defineProperty(globalThis, KEY, { value: rec.facade, writable: false, configurable: false, enumerable: false });

export const installConsoleErrorRecorder = (): void => {
  rec.install();
  globalThis.console = rec.console as unknown as Console;
};
export const startTest = (testPath: string | undefined): void => checkTestStart(rec, { listed: isListed(testPath, SRC) });
export const endTestCheck = (testPath: string | undefined): void => checkTestEnd(rec, { listed: isListed(testPath, SRC), holder: globalThis });
export const endFileCheck = (testPath: string | undefined): void => checkFileEnd(rec, { listed: isListed(testPath, SRC), holder: globalThis });
