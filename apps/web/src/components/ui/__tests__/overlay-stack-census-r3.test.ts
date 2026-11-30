/**
 * P308b R3 (FU-OVERLAY-STACK-APP-WIDE): TypeScript AST-backed app-wide overlay-stack census.
 *
 * Uses TypeScript's real parser (`ts.createSourceFile` + `ts.getLeadingCommentRanges` /
 * `ts.getTrailingCommentRanges`) to strip comments with exact TSX/TS lexical accuracy,
 * eliminating all hand-rolled lexer pitfalls (JSX closing tags `</span>`, `accept="image/*"`,
 * `"https://..."`, regex literals `/[']/`, template expressions).
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

const WEB_SRC_ROOT = path.resolve(__dirname, "../../..");

const OVERLAY_STACK_EXEMPT: ReadonlyMap<string, string> = new Map([
  [
    "components/ui/overlay-stack.ts",
    "The central overlay-stack module itself; owns the single document/window Escape listener.",
  ],
  [
    "components/key/chat/key-chat-command-bar.tsx",
    "Global listener handles Shift+K input focus only; Escape is an element-scoped textarea onKeyDown with preventDefault.",
  ],
]);

const CLOSE_TOPMOST_ONLY_ALLOWLIST: ReadonlySet<string> = new Set([
  "hooks/use-keyboard-shortcuts.ts",
]);

const GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST: ReadonlyMap<string, string> = new Map([
  [
    "app/app/expenses/components/bill-pay-dialog.tsx",
    "Non-Escape key handling / focus trap alongside useOverlayLayer.",
  ],
  [
    "components/key/key-agent.tsx",
    "Global Ctrl+K shortcut + overlay-stack coordination.",
  ],
  [
    "components/whatsapp/whatsapp-document-share.tsx",
    "Dialog Tab focus trap alongside useOverlayLayer.",
  ],
  [
    "hooks/use-keyboard-shortcuts.ts",
    "App-level global Escape shortcut delegating to closeTopmostLayer().",
  ],
]);

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === ".next") {
        continue;
      }
      walkTsFiles(full, out);
    } else if (entry.isFile()) {
      if (!/\.(?:ts|tsx)$/.test(entry.name)) continue;
      if (/\.(?:test|spec|stories)\.(?:ts|tsx)$/.test(entry.name)) continue;
      if (entry.name.endsWith(".d.ts")) continue;
      out.push(full);
    }
  }
  return out;
}

/**
 * Strips ONLY genuine TS/TSX comments using TypeScript's real AST comment ranges,
 * replacing comment characters with spaces (preserving newlines and never stripping
 * executable code, JSX tags, strings, URLs, or regex literals).
 */
export function stripCommentsAst(fileName: string, src: string): string {
  if (!src.includes("//") && !src.includes("/*")) return src;
  const scriptKind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, false, scriptKind);
  const ranges: Array<{ pos: number; end: number }> = [];
  const seen = new Set<number>();

  const collect = (list: ts.CommentRange[] | undefined) => {
    if (!list) return;
    for (const r of list) {
      if (!seen.has(r.pos)) {
        seen.add(r.pos);
        ranges.push({ pos: r.pos, end: r.end });
      }
    }
  };

  const visit = (node: ts.Node) => {
    if (node.pos < node.end) {
      collect(ts.getLeadingCommentRanges(src, node.pos));
      collect(ts.getTrailingCommentRanges(src, node.end));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  collect(ts.getLeadingCommentRanges(src, sf.endOfFileToken.pos));

  if (ranges.length === 0) return src;
  ranges.sort((a, b) => a.pos - b.pos);

  let out = "";
  let cursor = 0;
  for (const { pos, end } of ranges) {
    if (pos < cursor) continue;
    out += src.slice(cursor, pos);
    out += src.slice(pos, end).replace(/[^\n]/g, " ");
    cursor = end;
  }
  out += src.slice(cursor);
  return out;
}

const REGISTER_IMPORT_RE =
  /import\s*\{[^}]*\b(?:useOverlayLayer|useTopmostEscape)\b[^}]*\}\s*from\s*["'][^"']*overlay-stack["']/;
const REGISTER_CALL_RE = /\b(?:useOverlayLayer|useTopmostEscape)\s*\(/;
const CLOSE_TOPMOST_IMPORT_RE =
  /import\s*\{[^}]*\bcloseTopmostLayer\b[^}]*\}\s*from\s*["'][^"']*overlay-stack["']/;
const CLOSE_TOPMOST_CALL_RE = /\bcloseTopmostLayer\s*\(/;

const GLOBAL_KEY_LISTENER_RE =
  /\b(?:window|document)(?:\?\.|\.)(?:addEventListener\s*\(\s*["'`](?:keydown|keyup)["'`]|on(?:keydown|keyup)\s*=)/;
const ESCAPE_CHECK_RE =
  /["'`](?:Escape|Esc)["'`]|\b(?:keyCode|which)\s*===?\s*27\b|\b27\s*===?\s*[A-Za-z_$][\w$.]*\.(?:keyCode|which)\b/;

const STATIC_DIALOG_ROLE_RE = /\brole\s*=\s*(?:\{\s*)?["'`](?:dialog|alertdialog)["'`]/;
const DYNAMIC_DIALOG_ROLE_RE = /\brole\s*=\s*\{[^}\n]*["'`](?:dialog|alertdialog)["'`][^}\n]*\}/;
const JSX_ARIA_MODAL_RE = /(?<!\[)\baria-modal\s*=\s*(?:\{\s*(?:true|["'`]true["'`])|["'`]true["'`])/;
const NATIVE_DIALOG_TAG_RE = /<dialog(?:\s|>|\/)/;

export function auditSourceAst(rel: string, rawSource: string): {
  needsRegistration: boolean;
  hasValidRegistration: boolean;
  hasGlobalEscape: boolean;
  reasons: string[];
} {
  const code = stripCommentsAst(rel, rawSource);
  const reasons: string[] = [];

  const hasGlobalEscape = GLOBAL_KEY_LISTENER_RE.test(code) && ESCAPE_CHECK_RE.test(code);
  if (hasGlobalEscape) reasons.push("global keydown/keyup Escape listener");
  if (STATIC_DIALOG_ROLE_RE.test(code) || DYNAMIC_DIALOG_ROLE_RE.test(code)) {
    reasons.push("dialog/alertdialog role");
  }
  if (JSX_ARIA_MODAL_RE.test(code)) reasons.push("aria-modal");
  if (NATIVE_DIALOG_TAG_RE.test(code)) reasons.push("<dialog> element");

  const hasLayerRegistration = REGISTER_IMPORT_RE.test(code) && REGISTER_CALL_RE.test(code);
  const hasCloseTopmostOnly =
    CLOSE_TOPMOST_ONLY_ALLOWLIST.has(rel) &&
    CLOSE_TOPMOST_IMPORT_RE.test(code) &&
    CLOSE_TOPMOST_CALL_RE.test(code);

  return {
    needsRegistration: reasons.length > 0,
    hasValidRegistration: hasLayerRegistration || hasCloseTopmostOnly,
    hasGlobalEscape,
    reasons,
  };
}

describe("P308b R3: TypeScript AST-backed overlay-stack anti-bypass census", () => {
  it("scans every production TS/TSX file via real TypeScript AST comment stripping with 0 unregistered overlays", () => {
    const files = walkTsFiles(WEB_SRC_ROOT);
    expect(files.length).toBeGreaterThan(500);

    const unregistered: string[] = [];
    const unexpectedGlobalEscape: string[] = [];
    const seenGlobalEscapeWithStack = new Set<string>();

    for (const abs of files) {
      const rel = path.relative(WEB_SRC_ROOT, abs).replace(/\\/g, "/");
      if (OVERLAY_STACK_EXEMPT.has(rel)) continue;

      const res = auditSourceAst(rel, fs.readFileSync(abs, "utf8"));
      if (res.needsRegistration && !res.hasValidRegistration) {
        unregistered.push(`${rel} (${res.reasons.join(", ")})`);
      }
      if (res.hasValidRegistration && res.hasGlobalEscape) {
        seenGlobalEscapeWithStack.add(rel);
        if (!GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST.has(rel)) {
          unexpectedGlobalEscape.push(rel);
        }
      }
    }

    expect(unregistered).toEqual([]);
    expect(unexpectedGlobalEscape).toEqual([]);

    for (const rel of GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST.keys()) {
      expect(seenGlobalEscapeWithStack.has(rel), `Stale GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST entry: ${rel}`).toBe(true);
    }
  }, 30_000);

  it("negative controls: JSX closing tags + accept='image/*' + 'https://...' + regex /[']/ cannot hide an unregistered dialog", () => {
    // R2 repro bypass: </span> + "https://..." + accept="image/*" before unregistered dialog
    const tsxBypass = auditSourceAst(
      "app/fake-tsx-bypass.tsx",
      `export function Page() {
        const url = "https://example.com/a";
        const url2 = "https://example.com/b";
        return (
          <div>
            <span>{url}{url2}</span>
            <input type="file" accept="image/*,video/*" />
            <div role="dialog" aria-modal="true">Sneaky modal</div>
          </div>
        );
      }`,
    );
    expect(tsxBypass.needsRegistration).toBe(true);
    expect(tsxBypass.hasValidRegistration).toBe(false);

    // Regex literal with quote `/[']/` before dialog
    const regexQuote = auditSourceAst(
      "app/fake-regex.tsx",
      `const re = /[']/; export function M() { return <div role="dialog">{re.source}</div>; }`,
    );
    expect(regexQuote.needsRegistration).toBe(true);
    expect(regexQuote.hasValidRegistration).toBe(false);

    // Commented-out role="dialog" must NOT trigger false positive
    const commentedOnly = auditSourceAst(
      "app/fake-comment.tsx",
      `// <div role="dialog" aria-modal="true" />\n/* <dialog open /> */\nexport const x = 1;`,
    );
    expect(commentedOnly.needsRegistration).toBe(false);

    // Query-only helper (`hasOpenLayers`) must NOT satisfy registration
    const queryOnlyBypass = auditSourceAst(
      "app/fake-bypass.tsx",
      `import { hasOpenLayers } from "@/components/ui/overlay-stack";
       export function M() { hasOpenLayers(); return <div role="dialog" aria-modal="true" />; }`,
    );
    expect(queryOnlyBypass.needsRegistration).toBe(true);
    expect(queryOnlyBypass.hasValidRegistration).toBe(false);

    // CSS selector `[aria-modal="true"]` must NOT false-positive
    const cssSelector = auditSourceAst(
      "components/key/space-key-target.ts",
      `export const sel = '[aria-modal="true"]';`,
    );
    expect(cssSelector.needsRegistration).toBe(false);
  });
});
