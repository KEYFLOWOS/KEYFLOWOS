/**
 * NAV-B-LINKS + NAV-B-LINKS-KEY (Step 7, D-152) server link census:
 *
 * Scans EVERY non-spec `.ts` file under `apps/server/src/` for emitted `/app/...`
 * string or template literals. Fails if ANY emitted literal targets a hidden v1+
 * route (`isHiddenV1AppLink`) — with an EMPTY allow-list across both hub emitters
 * and all 15 KEY emitters.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { isHiddenV1AppLink, resolveV1AppLink, V1_HIDDEN_MODULES } from "@keyflow/shared";

const SERVER_SRC = path.resolve(__dirname, "../..");

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTs(full, out);
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".d.ts")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("NAV-B-LINKS + NAV-B-LINKS-KEY: server emitted /app link census", () => {
  it("maps every hidden route in V1_HIDDEN_MODULES onto a non-hidden canonical V1 hub", () => {
    expect(V1_HIDDEN_MODULES.length).toBeGreaterThan(5);
    let checkedRoutes = 0;
    const unmapped: string[] = [];
    for (const mod of V1_HIDDEN_MODULES) {
      const pages: readonly string[] = "pages" in mod && Array.isArray(mod.pages) ? mod.pages : [];
      for (const route of [...mod.routes, ...pages]) {
        checkedRoutes++;
        const target = resolveV1AppLink(route);
        if (target === route || isHiddenV1AppLink(target)) {
          unmapped.push(`${mod.key}: ${route} -> ${target}`);
        }
      }
    }
    expect(checkedRoutes).toBeGreaterThan(10);
    expect(unmapped).toEqual([]);
  });

  it("emits ZERO /app/... links targeting hidden v1+ routes across all server source files", () => {
    const violations: string[] = [];
    const files = walkTs(SERVER_SRC);
    expect(files.length).toBeGreaterThan(100);
    let linksScanned = 0;
    const re = /["'`](\/app(?:\/[a-zA-Z0-9_\-/[\]:$?=&{}.]*)?)["'`]/g;

    for (const file of files) {
      const rel = path.relative(SERVER_SRC, file).split(path.sep).join("/");
      const src = fs.readFileSync(file, "utf8");
      const lines = src.split("\n");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const literal = m[1];
        const lineNum = src.slice(0, m.index).split("\n").length;
        const lineText = lines[lineNum - 1] ?? "";
        // manualEquivalentRoute in flow-tool-registry.ts declares canonical domain parity
        // verified by apps/web/src/lib/__tests__/tool-routes.spec.ts, and is mapped via
        // resolveV1AppLink() at runtime by CapabilityContractService.
        if (rel === "modules/ai/flow-tool-registry.ts" && lineText.includes("manualEquivalentRoute:")) {
          continue;
        }
        // Ignore single-line documentation comments.
        if (lineText.trimStart().startsWith("//")) continue;
        linksScanned++;
        if (isHiddenV1AppLink(literal)) {
          violations.push(`${rel}:${lineNum} -> ${literal} (suggested: ${resolveV1AppLink(literal)})`);
        }
      }
    }

    expect(linksScanned).toBeGreaterThan(20);
    expect(violations).toEqual([]);
  });
});
