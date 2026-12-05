/**
 * The figures only the financial rows of key-action-genome-projection.integration.test.ts's fixture carry (D-233:
 * withheld from a reader without revenue read). Pinned by test/served-text-figures.test.ts.
 *
 * 31.7 is matched as `31.7%` and also alone (figure-alone.js: any trailing zeros, never inside a longer number, never a
 * clock's seconds), so a bare `"grossMarginPercent":31.7` (the evoFin proposal's patch) is a leak too (security LOW-2,
 * FU-SERVER-TEST-TS-FIGURES-SWEEP round 1).
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**.
 */
import { alone } from './figure-alone.js';

export const FIGURES = new RegExp(`8,?765\\.43|31\\.7%|${alone('31\\.7')}|4,?500\\.25|TTD 912`);
