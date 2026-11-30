/**
 * P308 (FU-OVERLAY-STACK-APP-WIDE): App-wide gating overlay-stack census.
 *
 * Every file under `apps/web/src/**` that registers a global Escape `keydown`
 * listener (`window`/`document.addEventListener("keydown", ...)`) or renders
 * `role="dialog"` / `role="alertdialog"` must import AND invoke the shared
 * `overlay-stack` (`@/components/ui/overlay-stack`), so pressing Escape always
 * closes ONLY the topmost open layer.
 *
 * Any new Escape handler or dialog role added outside `overlay-stack` fails CI.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const WEB_SRC_ROOT = path.resolve(__dirname, "../../..");

/**
 * Strip JS/TS line & block comments (preserving string/template literals) so a
 * commented-out import or call cannot satisfy the census.
 */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];
    // Single- or double-quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }
    // Template literal
    if (ch === "`") {
      out += ch;
      i += 1;
      while (i < n) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === "`") break;
      }
      continue;
    }
    // Line comment
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < n && source[i] !== "\n") i += 1;
      continue;
    }
    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

const OVERLAY_STACK_IMPORT_RE =
  /import\s+\{[^}]*\b(?:useOverlayLayer|useTopmostEscape|closeTopmostLayer|isTopmostLayer|isTopmostModalLayer|hasOpenLayers)\b[^}]*\}\s+from\s+["'`](?:@\/components\/ui\/overlay-stack|\.\.?\/(?:.*\/)?overlay-stack)["'`]/;

const OVERLAY_STACK_CALL_RE =
  /\b(?:useOverlayLayer|useTopmostEscape|closeTopmostLayer|isTopmostLayer|isTopmostModalLayer|hasOpenLayers)\s*\(/;

const GLOBAL_KEYDOWN_RE = /\baddEventListener\s*\(\s*["'`]keydown["'`]/s;
const ESCAPE_LITERAL_RE = /["'`]Escape["'`]/;
const DIALOG_ROLE_RE = /\brole\s*=\s*(?:\{\s*)?["'`](?:dialog|alertdialog)["'`]/;

/**
 * Files explicitly exempt because their global `addEventListener("keydown")` does
 * NOT handle Escape (Escape is only handled on an inline form control with
 * `e.preventDefault()`, not a global listener or dialog overlay).
 */
const NON_OVERLAY_EXEMPTIONS: Record<string, string> = {
  "components/key/chat/key-chat-command-bar.tsx":
    "Global keydown handles Shift+K focus only; Escape is an inline textarea onKeyDown clearing slash autocomplete with preventDefault().",
};

export function auditOverlaySource(rel: string, rawSource: string): string | null {
  if (rel === "components/ui/overlay-stack.ts") return null;
  const code = stripComments(rawSource);
  const hasGlobalEsc = GLOBAL_KEYDOWN_RE.test(code) && ESCAPE_LITERAL_RE.test(code);
  const hasDialogRole = DIALOG_ROLE_RE.test(code);
  if (!hasGlobalEsc && !hasDialogRole) return null;

  if (Object.prototype.hasOwnProperty.call(NON_OVERLAY_EXEMPTIONS, rel)) {
    if (hasDialogRole) {
      return `${rel}: listed in NON_OVERLAY_EXEMPTIONS but declares role="dialog"/"alertdialog"`;
    }
    return null;
  }

  if (!OVERLAY_STACK_IMPORT_RE.test(code)) {
    return `${rel}: handles Escape or declares role="dialog"/"alertdialog" without importing overlay-stack`;
  }
  if (!OVERLAY_STACK_CALL_RE.test(code)) {
    return `${rel}: imports overlay-stack without calling a stack registration/query helper`;
  }
  return null;
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "__tests__" || ent.name === "node_modules" || ent.name === ".next") continue;
      walkSourceFiles(full, out);
    } else if (/\.(tsx|ts)$/.test(ent.name) && !/\.(test|spec)\.(tsx|ts)$/.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("P308 (FU-OVERLAY-STACK-APP-WIDE): app-wide overlay-stack census", () => {
  it("every file in apps/web/src with a global Escape handler or dialog role registers on overlay-stack", () => {
    const files = walkSourceFiles(WEB_SRC_ROOT);
    const offenders: string[] = [];

    for (const file of files) {
      const rel = path.relative(WEB_SRC_ROOT, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      const err = auditOverlaySource(rel, src);
      if (err) offenders.push(err);
    }

    // Verify no stale exemptions remain
    for (const exemptRel of Object.keys(NON_OVERLAY_EXEMPTIONS)) {
      const full = path.join(WEB_SRC_ROOT, exemptRel);
      expect(fs.existsSync(full), `stale exemption ${exemptRel} no longer exists`).toBe(true);
    }

    expect(offenders).toEqual([]);
  });

  it("negative controls: rejects unregistered Escape listeners, unregistered dialog roles, and comment-only spoofs", () => {
    const rawEsc = `
      export function BadModal({ onClose }: { onClose: () => void }) {
        window.addEventListener("keydown", (e) => { if (e.key === "Escape") onClose(); });
        return <div />;
      }
    `;
    expect(auditOverlaySource("app/bad-modal.tsx", rawEsc)).toContain("without importing overlay-stack");

    const rawDialog = `
      export function BadDialog() {
        return <div role="dialog" aria-modal="true">Hello</div>;
      }
    `;
    expect(auditOverlaySource("app/bad-dialog.tsx", rawDialog)).toContain("without importing overlay-stack");

    const commentSpoof = `
      // import { useOverlayLayer } from "@/components/ui/overlay-stack";
      /* useOverlayLayer(open, ref, onClose); */
      export function SpoofDialog() {
        return <div role="alertdialog">Spoof</div>;
      }
    `;
    expect(auditOverlaySource("app/spoof-dialog.tsx", commentSpoof)).toContain("without importing overlay-stack");

    const unusedImport = `
      import { useOverlayLayer } from "@/components/ui/overlay-stack";
      export function UnusedImportDialog() {
        return <div role="dialog">Unused</div>;
      }
    `;
    expect(auditOverlaySource("app/unused-dialog.tsx", unusedImport)).toContain("without calling a stack");

    const validOverlay = `
      import { useOverlayLayer } from "@/components/ui/overlay-stack";
      export function GoodDialog({ open, ref, onClose }: any) {
        useOverlayLayer(open, ref, onClose);
        return <div ref={ref} role="dialog" aria-modal="true">Good</div>;
      }
    `;
    expect(auditOverlaySource("app/good-dialog.tsx", validOverlay)).toBeNull();
  });
});
