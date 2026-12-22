/**
 * RND-F-PIPELINE Packet 7b (FU-L-047 / RENAME-AND-ENV-FOLLOWERS):
 *
 * Every `process.env.NEXT_PUBLIC_*` read in non-test web source files MUST be
 * declared in BOTH:
 *   1. `turbo.json` (`tasks["web#build"].env` or `globalEnv`) so Turborepo's
 *      build cache never serves a stale bundle built without the variable, AND
 *   2. `.env.example` so operators and deployment configs document it.
 *
 * Uses the TypeScript AST (`ts.createSourceFile`) so comments and JSDoc
 * examples (e.g. `NEXT_PUBLIC_FF_FOO`) never trigger false positives while
 * every real `process.env.NEXT_PUBLIC_*` and `process.env["NEXT_PUBLIC_*"]`
 * expression is caught.
 */
import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../../..");
const WEB_SRC_DIR = path.join(REPO_ROOT, "apps/web/src");
const TURBO_JSON_PATH = path.join(REPO_ROOT, "turbo.json");
const ENV_EXAMPLE_PATH = path.join(REPO_ROOT, ".env.example");

const SOURCE_EXT_RE = /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/;
const TEST_OR_DECL_RE = /\.(?:test|spec)\.(?:[cm]?ts|tsx|[cm]?js|jsx)$|\.d\.[cm]?ts$/;

function walkWebSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      out.push(...walkWebSourceFiles(full));
    } else if (
      entry.isFile() &&
      SOURCE_EXT_RE.test(entry.name) &&
      !TEST_OR_DECL_RE.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out.sort();
}

function isProcessEnv(expr: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "process" &&
    expr.name.text === "env"
  );
}

export function extractNextPublicEnvReads(source: string, fileName: string): string[] {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ false,
    fileName.endsWith(".tsx") || fileName.endsWith(".jsx")
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS,
  );

  const vars = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node) && isProcessEnv(node.expression)) {
      if (node.name.text.startsWith("NEXT_PUBLIC_")) {
        vars.add(node.name.text);
      }
    } else if (
      ts.isElementAccessExpression(node) &&
      isProcessEnv(node.expression) &&
      node.argumentExpression &&
      ts.isStringLiteralLike(node.argumentExpression)
    ) {
      const key = node.argumentExpression.text;
      if (key.startsWith("NEXT_PUBLIC_")) {
        vars.add(key);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return [...vars].sort();
}

function readTurboWebBuildEnv(): Set<string> {
  const turbo = JSON.parse(fs.readFileSync(TURBO_JSON_PATH, "utf8")) as {
    globalEnv?: string[];
    tasks?: Record<string, { env?: string[] }>;
  };
  const globalEnv = turbo.globalEnv ?? [];
  const webBuildEnv = turbo.tasks?.["web#build"]?.env ?? [];
  return new Set([...globalEnv, ...webBuildEnv]);
}

function readEnvExampleNextPublicKeys(): Set<string> {
  const raw = fs.readFileSync(ENV_EXAMPLE_PATH, "utf8");
  const keys = new Set<string>();
  for (const match of raw.matchAll(/^(?:#\s*)?(NEXT_PUBLIC_[A-Z0-9_]+)\s*=/gm)) {
    keys.add(match[1]);
  }
  return keys;
}

describe("FU-L-047 (next-public-env-census): NEXT_PUBLIC_* parity with turbo.json and .env.example", () => {
  it("negative control: catches unregistered process.env.NEXT_PUBLIC_* reads while ignoring comments", () => {
    const fixture = `
      // Comment example: process.env.NEXT_PUBLIC_COMMENT_ONLY_EXAMPLE
      export const a = process.env.NEXT_PUBLIC_UNREGISTERED_FLAG;
      export const b = process.env["NEXT_PUBLIC_UNREGISTERED_BRACKET"];
    `;
    const reads = extractNextPublicEnvReads(fixture, "synthetic/env-fixture.ts");
    expect(reads).toEqual([
      "NEXT_PUBLIC_UNREGISTERED_BRACKET",
      "NEXT_PUBLIC_UNREGISTERED_FLAG",
    ]);

    const turboEnv = readTurboWebBuildEnv();
    const missingFromTurbo = reads.filter((k) => !turboEnv.has(k));
    expect(missingFromTurbo).toEqual([
      "NEXT_PUBLIC_UNREGISTERED_BRACKET",
      "NEXT_PUBLIC_UNREGISTERED_FLAG",
    ]);
  });

  it("every process.env.NEXT_PUBLIC_* read in apps/web/src is listed in turbo.json web#build.env and .env.example", () => {
    const files = walkWebSourceFiles(WEB_SRC_DIR);
    expect(files.length).toBeGreaterThanOrEqual(100);

    const used = new Map<string, string[]>();
    for (const fullPath of files) {
      const src = fs.readFileSync(fullPath, "utf8");
      if (!src.includes("NEXT_PUBLIC_")) continue;
      const rel = path.relative(REPO_ROOT, fullPath).split(path.sep).join("/");
      for (const key of extractNextPublicEnvReads(src, rel)) {
        const list = used.get(key) ?? [];
        list.push(rel);
        used.set(key, list);
      }
    }

    expect(used.size).toBeGreaterThanOrEqual(20);

    const turboEnv = readTurboWebBuildEnv();
    const envExampleKeys = readEnvExampleNextPublicKeys();

    const missingTurbo: string[] = [];
    const missingExample: string[] = [];

    for (const [key, refs] of [...used.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      if (!turboEnv.has(key)) {
        missingTurbo.push(`${key} (read in ${refs.join(", ")})`);
      }
      if (!envExampleKeys.has(key)) {
        missingExample.push(`${key} (read in ${refs.join(", ")})`);
      }
    }

    expect(missingTurbo, "NEXT_PUBLIC_* vars missing from turbo.json tasks['web#build'].env").toEqual([]);
    expect(missingExample, "NEXT_PUBLIC_* vars missing from .env.example").toEqual([]);
  });

  it("FU-TURBO-DB-GENERATE-CACHE: turbo.json tasks['db:generate'] disables caching so fresh worktrees never replay an empty cache hit", () => {
    const turbo = JSON.parse(fs.readFileSync(TURBO_JSON_PATH, "utf8")) as {
      tasks?: Record<string, { cache?: boolean }>;
    };
    expect(turbo.tasks?.["db:generate"]?.cache).toBe(false);
  });
});
