/**
 * P308b R2 (FU-OVERLAY-STACK-APP-WIDE): hardened app-wide overlay-stack census.
 *
 * Closes all R1 security/anti-bypass review findings:
 *  1. Detects JSX `aria-modal="true"` / `aria-modal={true}`, dynamic JSX `role={...}`
 *     containing `"dialog"` / `"alertdialog"`, and native `<dialog` elements.
 *  2. Requires importing AND calling `useOverlayLayer` or `useTopmostEscape` (never
 *     accepting query-only helpers like `hasOpenLayers` or `isTopmostLayer` as registration;
 *     only exact-path pinned `hooks/use-keyboard-shortcuts.ts` may use `closeTopmostLayer`).
 *  3. Shrink-only allowlist of files that combine `overlay-stack` with a global
 *     `keydown`/`keyup`/`onkeydown` Escape check (`keyCode === 27`, `which === 27`,
 *     `"Escape"`, `"Esc"`), preventing same-file regressions in migrated overlays.
 *  4. Regex-literal-aware comment stripper so `/[']/` never confuses string tracking.
 */
import fs from "node:fs";
import path from "node:path";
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

/** Only file permitted to satisfy the census via `closeTopmostLayer` instead of registering a layer. */
const CLOSE_TOPMOST_ONLY_ALLOWLIST: ReadonlySet<string> = new Set([
  "hooks/use-keyboard-shortcuts.ts",
]);

/**
 * Shrink-only allowlist of files that legitimately combine `overlay-stack` with a
 * global `keydown` listener referencing `"Escape"` (e.g. composing/defaultPrevented
 * checks or global keyboard shortcuts). Must never grow.
 */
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
 * Strips JS/TS comments while preserving strings, template literals, and regex literals
 * so neither comments nor regexes containing quotes (`/[']/`) corrupt state tracking.
 */
export function stripCommentsHardened(src: string): string {
  let out = "";
  let i = 0;
  let state: "code" | "single" | "double" | "template" | "regex" | "line" | "block" = "code";
  let regexCharClass = false;
  let lastNonWs = "";

  const canStartRegex = (prev: string): boolean =>
    prev === "" || /[(,=:[!&|?{};\n~^+\-*%<>]/.test(prev);

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "block";
        i += 2;
        continue;
      }
      if (ch === "'") {
        state = "single";
        out += ch;
        lastNonWs = ch;
        i++;
        continue;
      }
      if (ch === '"') {
        state = "double";
        out += ch;
        lastNonWs = ch;
        i++;
        continue;
      }
      if (ch === "`") {
        state = "template";
        out += ch;
        lastNonWs = ch;
        i++;
        continue;
      }
      if (ch === "/" && canStartRegex(lastNonWs)) {
        state = "regex";
        regexCharClass = false;
        out += ch;
        lastNonWs = ch;
        i++;
        continue;
      }
      out += ch;
      if (!/\s/.test(ch)) lastNonWs = ch;
      i++;
      continue;
    }

    if (state === "line") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      }
      i++;
      continue;
    }

    if (state === "block") {
      if (ch === "*" && next === "/") {
        state = "code";
        i += 2;
        continue;
      }
      if (ch === "\n") out += "\n";
      i++;
      continue;
    }

    if (state === "regex") {
      out += ch;
      if (ch === "\\") {
        if (i + 1 < src.length) out += src[i + 1];
        i += 2;
        continue;
      }
      if (ch === "[") regexCharClass = true;
      else if (ch === "]") regexCharClass = false;
      else if (ch === "/" && !regexCharClass) {
        state = "code";
        lastNonWs = "/";
      }
      i++;
      continue;
    }

    // String / template literal
    out += ch;
    if (ch === "\\") {
      if (i + 1 < src.length) out += src[i + 1];
      i += 2;
      continue;
    }
    if (
      (state === "single" && ch === "'") ||
      (state === "double" && ch === '"') ||
      (state === "template" && ch === "`")
    ) {
      state = "code";
      lastNonWs = ch;
    }
    i++;
  }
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

export interface HardenedAuditResult {
  unregisteredOverlays: string[];
  unexpectedGlobalEscapeWithStack: string[];
  staleAllowlistEntries: string[];
}

export function auditSingleSource(rel: string, rawSource: string): {
  needsRegistration: boolean;
  hasValidRegistration: boolean;
  hasGlobalEscape: boolean;
  reasons: string[];
} {
  const code = stripCommentsHardened(rawSource);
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

describe("P308b R2: hardened overlay-stack anti-bypass census", () => {
  it("scans every production TS/TSX file with strict registration and shrink-only global-Escape allowlist", () => {
    const files = walkTsFiles(WEB_SRC_ROOT);
    expect(files.length).toBeGreaterThan(500);

    const unregistered: string[] = [];
    const unexpectedGlobalEscape: string[] = [];
    const seenGlobalEscapeWithStack = new Set<string>();

    for (const abs of files) {
      const rel = path.relative(WEB_SRC_ROOT, abs).replace(/\\/g, "/");
      if (OVERLAY_STACK_EXEMPT.has(rel)) continue;

      const res = auditSingleSource(rel, fs.readFileSync(abs, "utf8"));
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

    // Shrink-only check: every allowlisted global-Escape file must still exist and need the entry.
    for (const rel of GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST.keys()) {
      expect(seenGlobalEscapeWithStack.has(rel), `Stale GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST entry: ${rel}`).toBe(true);
    }
  });

  it("negative controls: catches aria-modal, dynamic role, <dialog>, query-only helper bypass, keyCode 27, and regex-quote tricks", () => {
    // 1. aria-modal="true" without role="dialog"
    const ariaModalOnly = auditSingleSource(
      "app/fake-modal.tsx",
      `export function M() { return <div aria-modal="true">hi</div>; }`,
    );
    expect(ariaModalOnly.needsRegistration).toBe(true);
    expect(ariaModalOnly.hasValidRegistration).toBe(false);

    // 2. Dynamic JSX role={isAlert ? "alertdialog" : "dialog"}
    const dynRole = auditSingleSource(
      "app/fake-dyn.tsx",
      `export function M({ a }: { a: boolean }) { return <div role={a ? "alertdialog" : "dialog"} />; }`,
    );
    expect(dynRole.needsRegistration).toBe(true);
    expect(dynRole.hasValidRegistration).toBe(false);

    // 3. Native <dialog>
    const nativeDialog = auditSingleSource(
      "app/fake-native.tsx",
      `export function M() { return <dialog open>hi</dialog>; }`,
    );
    expect(nativeDialog.needsRegistration).toBe(true);
    expect(nativeDialog.hasValidRegistration).toBe(false);

    // 4. Query-only helper (`hasOpenLayers`) must NOT satisfy registration!
    const queryOnlyBypass = auditSingleSource(
      "app/fake-bypass.tsx",
      `import { hasOpenLayers } from "@/components/ui/overlay-stack";
       export function M() { hasOpenLayers(); return <div role="dialog" aria-modal="true" />; }`,
    );
    expect(queryOnlyBypass.needsRegistration).toBe(true);
    expect(queryOnlyBypass.hasValidRegistration).toBe(false);

    // 5. Legacy keyCode === 27 on keyup or window.onkeydown
    const legacyKeyCode = auditSingleSource(
      "app/fake-legacy.tsx",
      `export function f() { window.addEventListener("keyup", (e) => { if (e.keyCode === 27) close(); }); }`,
    );
    expect(legacyKeyCode.needsRegistration).toBe(true);
    expect(legacyKeyCode.hasGlobalEscape).toBe(true);

    // 6. Regex literal with single quote `/[']/` before role="dialog" must NOT hide the dialog
    const regexQuote = auditSingleSource(
      "app/fake-regex.tsx",
      `const re = /[']/; export function M() { return <div role="dialog">{re.source}</div>; }`,
    );
    expect(regexQuote.needsRegistration).toBe(true);
    expect(regexQuote.hasValidRegistration).toBe(false);

    // 7. CSS selector `[aria-modal="true"]` must NOT false-positive as JSX aria-modal
    const cssSelector = auditSingleSource(
      "components/key/space-key-target.ts",
      `export const sel = '[aria-modal="true"]';`,
    );
    expect(cssSelector.needsRegistration).toBe(false);
  });
});
