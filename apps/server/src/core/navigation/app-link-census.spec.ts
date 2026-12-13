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

/** Empty allow-list (NAV-B-LINKS-KEY completed). */
const ALLOW_LIST: ReadonlySet<string> = new Set();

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
    const unmapped: string[] = [];
    for (const mod of V1_HIDDEN_MODULES) {
      for (const route of [...mod.routes, ...(mod.pages ?? [])]) {
        const target = resolveV1AppLink(route);
        if (target === route || isHiddenV1AppLink(target)) {
          unmapped.push(`${mod.key}: ${route} -> ${target}`);
        }
      }
    }
    expect(unmapped).toEqual([]);
  });

  it("emits ZERO /app/... links targeting hidden v1+ routes across all server source files (empty allow-list)", () => {
    expect(ALLOW_LIST.size).toBe(0);

    const violations: string[] = [];
    const files = walkTs(SERVER_SRC);
    const re = /["'`](\/app(?:\/[a-zA-Z0-9_\-/[\]:$?=&{}.]*)?)["'`]/g;

    for (const file of files) {
      const rel = path.relative(SERVER_SRC, file).split(path.sep).join("/");
      if (ALLOW_LIST.has(rel)) continue;
      const src = fs.readFileSync(file, "utf8");
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const literal = m[1];
        if (isHiddenV1AppLink(literal)) {
          const line = src.slice(0, m.index).split("\n").length;
          violations.push(`${rel}:${line} -> ${literal} (suggested: ${resolveV1AppLink(literal)})`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
