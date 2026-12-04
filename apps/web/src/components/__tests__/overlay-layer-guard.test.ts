/**
 * FU-OVERLAY-LAYER-TABLE (v1 step 3, web; journeys A and F; follow-up of
 * SWP-LAYERS, D-221, pre-flight D-274 A3): page-level overlays join the shell's
 * layer table.
 *
 * WHY. SWP-LAYERS put the shell's layers (the bottom bar, the header and its
 * menus, sheets, dialogs, KEY's drawer, toasts) on one table in
 * app/globals.css, but pages kept z-index literals of their own: a page's
 * floating button at z-50 painted over the header's menus (z 40), and the
 * table had to bend round the literals (review LAY-CR-2). This guard is the
 * static half of the fix: an element that is `position: fixed` takes its layer
 * from the table (z-[var(--kf-z-…)] or style zIndex "var(--kf-z-…)"), never
 * from a literal of 30 or more. Local stacking (z-0 to z-20, which only orders
 * siblings inside one overlay or one card) is exempt, and so are elements that
 * are not fixed (absolute and sticky stacking within a page). The browser half
 * is e2e/sweep-overlays.spec.ts; who paints over whom in the real shell is
 * overlay-stacking.test.tsx.
 *
 * HOW IT READS THE SOURCE. Every .ts/.tsx file under src/ (tests excepted) is
 * parsed with the TypeScript compiler. A "class unit" is the text of all the
 * string literals inside one JSX className attribute, inside one cn/clsx/cva/
 * twMerge call, or one lone string literal; a unit is fixed when one of its
 * class tokens is `fixed` (with or without a variant such as `md:`). A style
 * object (JSX style or any object literal) is fixed when it sets
 * position: "fixed". Stylesheets (.css) are read rule by rule.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const SRC = path.resolve(__dirname, "../..");
const GLOBALS_CSS = path.join(SRC, "app/globals.css");
const TABLE = new Map(
  [...readFileSync(GLOBALS_CSS, "utf8").matchAll(/(--kf-z-[a-z0-9-]+)\s*:\s*(-?\d+)\s*;/g)].map((m) => [m[1], Number(m[2])]),
);

/** The highest literal a fixed element may set: local stacking only. */
const LOCAL_MAX = 20;

export type Finding = { file: string; line: number; literal: string; why: string };

const CLASS_CALLS = new Set(["cn", "clsx", "cva", "twMerge", "classNames", "cx"]);
const Z_TOKEN = /^(?:[^\s:]+:)*!?-?z-(\d+|\[[^\]\s]+\])$/;
const FIXED_TOKEN = /^(?:[^\s:]+:)*!?fixed$/;

/** A z value as a number; null for a table token (checked separately), NaN for anything else. */
function zValue(raw: string): number | null {
  const v = raw.replace(/^\[|\]$/g, "").trim();
  if (/^var\(--kf-z-[a-z0-9-]+\)$/.test(v)) return null;
  return /^-?\d+$/.test(v) ? Number(v) : Number.NaN;
}

function tableTokenOf(raw: string): string | null {
  const m = /var\((--kf-z-[a-z0-9-]+)\)/.exec(raw);
  return m ? m[1] : null;
}

function stringsIn(node: ts.Node, out: Array<{ text: string; node: ts.Node }>) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push({ text: node.text, node });
  else if (ts.isTemplateExpression(node)) {
    out.push({ text: node.head.text, node: node.head });
    for (const s of node.templateSpans) {
      stringsIn(s.expression, out);
      out.push({ text: s.literal.text, node: s.literal });
    }
    return;
  }
  ts.forEachChild(node, (c) => stringsIn(c, out));
}

function propName(p: ts.ObjectLiteralElementLike): string | null {
  if (!ts.isPropertyAssignment(p)) return null;
  const n = p.name;
  return ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : null;
}

export function scanSource(file: string, source: string): Finding[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const findings: Finding[] = [];
  const covered = new Set<ts.Node>();
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  const unit = (root: ts.Node) => {
    const parts: Array<{ text: string; node: ts.Node }> = [];
    stringsIn(root, parts);
    for (const p of parts) covered.add(p.node);
    const tokens = parts.flatMap((p) => p.text.split(/\s+/).filter(Boolean).map((t) => ({ t, node: p.node })));
    const fixed = tokens.some(({ t }) => FIXED_TOKEN.test(t));
    for (const { t, node } of tokens) {
      const m = Z_TOKEN.exec(t);
      if (!m) continue;
      const token = tableTokenOf(m[1]);
      if (token && !TABLE.has(token)) findings.push({ file, line: lineOf(node), literal: t, why: `${token} is not on the layer table` });
      if (!fixed) continue;
      const z = zValue(m[1]);
      if (z === null) continue;
      if (Number.isNaN(z) || z > LOCAL_MAX) findings.push({ file, line: lineOf(node), literal: t, why: "a fixed element's z-index literal" });
    }
  };

  const styleObject = (obj: ts.ObjectLiteralExpression) => {
    let fixed = false;
    let z: ts.Expression | null = null;
    for (const p of obj.properties) {
      const name = propName(p);
      if (!name || !ts.isPropertyAssignment(p)) continue;
      const init = p.initializer;
      if (name === "position" && (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) && init.text === "fixed") fixed = true;
      if (name === "zIndex") z = init;
    }
    if (!z) return;
    const text = ts.isStringLiteral(z) || ts.isNoSubstitutionTemplateLiteral(z) ? z.text : z.getText(sf);
    const token = tableTokenOf(text);
    if (token && !TABLE.has(token)) findings.push({ file, line: lineOf(z), literal: `zIndex: ${text}`, why: `${token} is not on the layer table` });
    if (!fixed || token) return;
    // A number, a numeric string or an expression of numbers (isOpen ? 50 : 10): every number in it counts.
    const nums = [...text.matchAll(/-?\d+/g)].map((m) => Number(m[0]));
    if (nums.some((n) => n > LOCAL_MAX)) findings.push({ file, line: lineOf(z), literal: `zIndex: ${text}`, why: "a fixed element's z-index literal" });
  };

  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(sf);
      if (/^(className|class)$|ClassName$/.test(name)) {
        unit(node.initializer);
        return;
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && CLASS_CALLS.has(node.expression.text)) {
      unit(node);
      return;
    }
    if (ts.isObjectLiteralExpression(node)) styleObject(node);
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !covered.has(node)) unit(node);
    if (ts.isTemplateExpression(node)) {
      unit(node);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return findings;
}

export function scanCss(file: string, css: string): Finding[] {
  const findings: Finding[] = [];
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  for (const m of noComments.matchAll(/\{([^{}]*)\}/g)) {
    const body = m[1];
    if (!/position\s*:\s*fixed/.test(body)) continue;
    const z = /z-index\s*:\s*(-?\d+)/.exec(body);
    if (z && Number(z[1]) > LOCAL_MAX) {
      const line = noComments.slice(0, m.index! + 1 + z.index).split("\n").length;
      findings.push({ file, line, literal: z[0], why: "a fixed rule's z-index literal" });
    }
  }
  return findings;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__" && name !== "node_modules") sourceFiles(p, out);
    } else if (/\.(tsx?|css)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

function scanTree(): { files: number; findings: Finding[] } {
  const files = sourceFiles(SRC);
  const findings = files.flatMap((f) => {
    const src = readFileSync(f, "utf8");
    const rel = path.relative(SRC, f);
    return f.endsWith(".css") ? scanCss(rel, src) : scanSource(rel, src);
  });
  return { files: files.length, findings };
}

describe("FU-OVERLAY-LAYER-TABLE: the guard reads what it claims to read", () => {
  it("finds a fixed z-index literal in a className, a cn() call, a template, a constant, a style object and a stylesheet", () => {
    const cases: Array<[string, string]> = [
      ["a.tsx", `export const A = () => <div className="fixed bottom-6 right-6 z-50" />;`],
      ["b.tsx", `export const B = ({ o }: { o: boolean }) => <div className={cn("fixed inset-0", o && "z-[90]")} />;`],
      ["c.tsx", "export const C = ({ o }: { o: boolean }) => <div className={`fixed inset-0 ${o ? 'z-40' : ''}`} />;"],
      ["d.ts", `export const overlay = "md:fixed inset-0 z-[60] bg-black/50";`],
      ["e.tsx", `export const E = () => <div style={{ position: "fixed", zIndex: 9999 }} />;`],
      ["f.tsx", `export const F = () => <Sheet contentClassName="fixed z-30" />;`],
    ];
    for (const [file, src] of cases) expect(scanSource(file, src).length, file).toBe(1);
    expect(scanCss("g.css", ".x { position: fixed; z-index: 1000; }").length, "g.css").toBe(1);
  });

  it("passes a table token, local stacking, and a literal on an element that is not fixed; flags a token the table lacks", () => {
    const ok: Array<[string, string]> = [
      ["a.tsx", `export const A = () => <div className="fixed inset-0 z-[var(--kf-z-modal)]" />;`],
      ["b.tsx", `export const B = () => <div className="fixed inset-0 z-10"><span className="relative z-20" /></div>;`],
      ["c.tsx", `export const C = () => <div className="absolute right-0 top-full z-50" />;`],
      ["d.tsx", `export const D = () => <div className="sticky top-0 z-30" />;`],
      ["e.tsx", `export const E = () => <div style={{ position: "fixed", zIndex: "var(--kf-z-fab)" }} />;`],
    ];
    for (const [file, src] of ok) expect(scanSource(file, src), file).toEqual([]);
    expect(scanSource("x.tsx", `export const X = () => <div className="fixed z-[var(--kf-z-nope)]" />;`)).toHaveLength(1);
    expect(scanCss("y.css", ".y { position: fixed; z-index: 10; } .z { position: absolute; z-index: 99; }")).toEqual([]);
  });
});

describe("FU-OVERLAY-LAYER-TABLE: fixed elements take their layer from the table", () => {
  it("no position:fixed z-index literal of 30 or more in apps/web/src outside the layer table", () => {
    const { files, findings } = scanTree();
    expect(files, "the guard read the source tree").toBeGreaterThan(500);
    const report = findings.map((f) => `${f.file}:${f.line} ${f.literal} (${f.why})`);
    expect(report, `${findings.length} fixed z-index literals off the layer table`).toEqual([]);
    // It parses every source file with the TypeScript compiler: seconds on a CI runner, past vitest's 5 s default.
  }, 60_000);
});
