/**
 * P297 (false-green audit, FG-WEB-TESTS): a test fails on any console.error it did not declare. Tests had silenced
 * console.error (vi.spyOn(console, "error").mockImplementation(() => {})) and never looked at what was said, so an
 * error the code logged on the path under test passed unseen.
 *
 * vitest.setup.ts records every console.error a test makes. After the test, each one must match a pattern the test
 * declared with allowConsoleError, or the test fails; and each declared pattern must have matched at least once (an
 * allowance that matches nothing is stale, and fails too). Nothing is allowed globally.
 *
 * The recorder is a plain function installed once, not a vi spy, so vi.restoreAllMocks() in a test does not remove
 * it. Tests do not spy on console.error themselves (src/test/__tests__/console-errors.test.ts checks every test file).
 */
import { format } from "node:util";

type Allowance = { pattern: RegExp; seen: number };
type State = { said: string[]; allowed: Allowance[]; installed: boolean };

const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const g = globalThis as unknown as Record<symbol, State | undefined>;
const state: State = (g[KEY] ??= { said: [], allowed: [], installed: false });

/** Installs the recorder (once per worker). The real console.error still prints anything not allowed. */
export function installConsoleErrorRecorder(): void {
  if (state.installed) return;
  state.installed = true;
  const real = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const said = format(...args);
    state.said.push(said);
    if (!state.allowed.some((a) => a.pattern.test(said))) real(...args);
  };
}

/** Declares console.error output this test expects (each pattern must match at least one call). */
export function allowConsoleError(...patterns: RegExp[]): void {
  for (const pattern of patterns) state.allowed.push({ pattern, seen: 0 });
}

/** Every console.error this test has made so far, formatted as printed. */
export function consoleErrors(): readonly string[] {
  return state.said;
}

export function resetConsoleErrors(): void {
  state.said = [];
  state.allowed = [];
}

/** The undeclared calls and the allowances that matched nothing (empty both when the test is clean). */
export function consoleErrorProblems(): { undeclared: string[]; unused: string[] } {
  const undeclared: string[] = [];
  for (const said of state.said) {
    const match = state.allowed.find((a) => a.pattern.test(said));
    if (match) match.seen += 1;
    else undeclared.push(said);
  }
  return { undeclared, unused: state.allowed.filter((a) => a.seen === 0).map((a) => String(a.pattern)) };
}
