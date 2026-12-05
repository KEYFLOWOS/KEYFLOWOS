/**
 * The rule a leak-control figure pattern uses to match a figure and never a clock (V1-FU-GENOME-TS-FIGURES, moved
 * here by FU-SERVER-TEST-TS-FIGURES-SWEEP). Used by genome-leak-figures.js and books-read-figures.js; pinned by
 * test/genome-leak-figures.test.ts and test/books-read-figures.test.ts.
 *
 * A figure, with any trailing zeros (`42.50`, `33.30%`), is matched only where it is not part of a longer number and
 * does not stand right after a clock's `HH:MM:`: (?<![0-9])(?<![0-9]{2}:[0-9]{2}:)…0*(?![0-9]). So the seconds of a
 * time never match (ISO `T17:51:54.338Z`, Postgres text `14:15:33.3+00`), while a leaked figure in JSON
 * (`"total":54.33,`) or text (`TTD 54.33`) always does. A bound of (?<![0-9:]) would also skip every figure after
 * `:`, which is where JSON puts a value.
 *
 * JavaScript on purpose, like sql-like.js: apps/server/tsconfig.json pins rootDir to ./src and includes test/**,
 * relying on every TypeScript file under test/ being a *.test.ts or *.spec.ts.
 */

/** @param {string} source a figure as a regular-expression source, e.g. '31\\.7' */
export const alone = (source) => `(?<![0-9])(?<![0-9]{2}:[0-9]{2}:)${source}0*(?![0-9])`;
