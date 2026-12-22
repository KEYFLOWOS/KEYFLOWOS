/**
 * NAV-B-HIDE-ALIASES (P1, D-152):
 * Static census ensuring hidden modules stay hidden at every alias address too:
 * 1. Every `page.tsx` under `apps/web/src/app` that re-exports or wraps another
 *    gated route's `page.tsx` must carry the exact same `DormantFeatureGate`
 *    (`flag` + `moduleKey`) in its own layout/page tree.
 * 2. Every `next.config.ts` redirect whose `source` carries a `DormantFeatureGate`
 *    must land on a `destination` carrying the exact same `(flag, moduleKey)` gate.
 * 3. Includes a negative-control self-test proving a missing or mismatched gate
 *    is caught (never vacuous).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const WEB_ROOT = path.resolve(__dirname, "../../..");
const APP_ROOT = path.join(WEB_ROOT, "src/app");
const NEXT_CONFIG_PATH = path.join(WEB_ROOT, "next.config.ts");

interface GateSpec {
  flag: string | null;
  moduleKey: string | null;
  file: string;
}

function walkTsxFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      walkTsxFiles(full, out);
    } else if (entry.name === "layout.tsx" || entry.name === "page.tsx") {
      out.push(full);
    }
  }
  return out;
}

function routeFromFile(appRoot: string, filePath: string): string {
  const relDir = path.relative(appRoot, path.dirname(filePath)).split(path.sep).join("/");
  return relDir ? `/${relDir}` : "/";
}

function extractDormantGate(source: string, file: string): GateSpec | null {
  if (!source.includes("DormantFeatureGate")) return null;
  const tagMatch = source.match(/<DormantFeatureGate\b[^>]*>/s);
  if (!tagMatch) return null;
  const tag = tagMatch[0];
  const flag = tag.match(/\bflag=["']([^"']+)["']/)?.[1] ?? null;
  const moduleKey = tag.match(/\bmoduleKey=["']([^"']+)["']/)?.[1] ?? null;
  return { flag, moduleKey, file };
}

function collectGatedRoutes(appRoot: string): Map<string, GateSpec> {
  const gated = new Map<string, GateSpec>();
  for (const file of walkTsxFiles(appRoot)) {
    const src = fs.readFileSync(file, "utf8");
    const gate = extractDormantGate(src, path.relative(WEB_ROOT, file));
    if (gate) {
      const route = routeFromFile(appRoot, file);
      // Prefer layout.tsx gate if both layout and page exist; otherwise record page gate.
      if (!gated.has(route) || file.endsWith("layout.tsx")) {
        gated.set(route, gate);
      }
    }
  }
  return gated;
}

function effectiveGateForRoute(
  gated: Map<string, GateSpec>,
  route: string,
): { matchedPrefix: string; gate: GateSpec } | null {
  const clean = route.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  const parts = clean.split("/").filter(Boolean);
  for (let i = parts.length; i >= 1; i--) {
    const candidate = `/${parts.slice(0, i).join("/")}`;
    const gate = gated.get(candidate);
    if (gate) return { matchedPrefix: candidate, gate };
  }
  const rootGate = gated.get("/");
  return rootGate ? { matchedPrefix: "/", gate: rootGate } : null;
}

function gatesEqual(a: GateSpec | null, b: GateSpec | null): boolean {
  if (!a || !b) return false;
  return a.flag === b.flag && a.moduleKey === b.moduleKey;
}

function findReexportedPageTargets(appRoot: string, pageFile: string, src: string): string[] {
  const targets: string[] = [];
  const re = /from\s+["']([^"']+\/page(?:\.tsx)?)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const raw = m[1];
    if (raw.startsWith("@/app/")) {
      const targetRoute = `/${raw.slice("@/app/".length).replace(/\/page(?:\.tsx)?$/, "")}`;
      targets.push(targetRoute);
    } else if (raw.startsWith(".")) {
      const absTarget = path.resolve(path.dirname(pageFile), raw);
      const rel = path.relative(appRoot, absTarget).split(path.sep).join("/");
      const targetRoute = `/${rel.replace(/\/page(?:\.tsx)?$/, "")}`;
      targets.push(targetRoute);
    }
  }
  return targets;
}

function parseNextConfigRedirects(configSrc: string): Array<{ source: string; destination: string }> {
  const out: Array<{ source: string; destination: string }> = [];
  const re = /source:\s*["']([^"']+)["']\s*,\s*destination:\s*["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(configSrc)) !== null) {
    out.push({ source: m[1], destination: m[2].split("?")[0] });
  }
  return out;
}

function auditAliasGateInheritance(
  gated: Map<string, GateSpec>,
  reexports: Array<{ aliasRoute: string; targetRoute: string }>,
  redirects: Array<{ source: string; destination: string }>,
): string[] {
  const violations: string[] = [];

  for (const { aliasRoute, targetRoute } of reexports) {
    const targetHit = effectiveGateForRoute(gated, targetRoute);
    if (!targetHit) continue;
    const aliasHit = effectiveGateForRoute(gated, aliasRoute);
    if (!aliasHit || !gatesEqual(aliasHit.gate, targetHit.gate)) {
      violations.push(
        `RE-EXPORT BYPASS: ${aliasRoute} (${aliasHit ? `${aliasHit.gate.flag}/${aliasHit.gate.moduleKey}` : "UNGATED"}) -> ${targetRoute} (${targetHit.gate.flag}/${targetHit.gate.moduleKey})`,
      );
    }
  }

  for (const { source, destination } of redirects) {
    if (source.includes(":") || destination.includes(":")) continue;
    const sourceHit = effectiveGateForRoute(gated, source);
    if (!sourceHit) continue;
    const destHit = effectiveGateForRoute(gated, destination);
    if (!destHit || !gatesEqual(destHit.gate, sourceHit.gate)) {
      violations.push(
        `REDIRECT BYPASS: ${source} (${sourceHit.gate.flag}/${sourceHit.gate.moduleKey}) -> ${destination} (${destHit ? `${destHit.gate.flag}/${destHit.gate.moduleKey}` : "UNGATED"})`,
      );
    }
  }

  return violations;
}

describe("NAV-B-HIDE-ALIASES: hidden-module alias & redirect gate inheritance census", () => {
  it("negative control: catches an ungated re-export alias and a mismatched redirect target", () => {
    const syntheticGated = new Map<string, GateSpec>([
      ["/app/projects", { flag: "agencyPack", moduleKey: "projects", file: "projects/layout.tsx" }],
      ["/app/wrong-alias", { flag: "salesPack", moduleKey: "projects", file: "wrong-alias/layout.tsx" }],
    ]);

    const violations = auditAliasGateInheritance(
      syntheticGated,
      [{ aliasRoute: "/app/work/projects", targetRoute: "/app/projects" }],
      [{ source: "/app/projects", destination: "/app/wrong-alias" }],
    );

    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("RE-EXPORT BYPASS: /app/work/projects (UNGATED)");
    expect(violations[1]).toContain("REDIRECT BYPASS: /app/projects (agencyPack/projects) -> /app/wrong-alias (salesPack/projects)");
  });

  it("every re-exported page and next.config.ts redirect from a hidden module inherits the exact same DormantFeatureGate", () => {
    const gated = collectGatedRoutes(APP_ROOT);
    // Non-vacuous floor: NAV-B-HIDE + NAV-B-HIDE-2 gate >50 route trees.
    expect(gated.size).toBeGreaterThanOrEqual(50);

    const reexports: Array<{ aliasRoute: string; targetRoute: string }> = [];
    for (const file of walkTsxFiles(APP_ROOT)) {
      if (!file.endsWith("page.tsx")) continue;
      const src = fs.readFileSync(file, "utf8");
      const aliasRoute = routeFromFile(APP_ROOT, file);
      for (const targetRoute of findReexportedPageTargets(APP_ROOT, file, src)) {
        reexports.push({ aliasRoute, targetRoute });
      }
    }
    expect(reexports.length).toBeGreaterThanOrEqual(3);

    const nextConfigSrc = fs.readFileSync(NEXT_CONFIG_PATH, "utf8");
    const redirects = parseNextConfigRedirects(nextConfigSrc);
    expect(redirects.length).toBeGreaterThanOrEqual(3);

    const violations = auditAliasGateInheritance(gated, reexports, redirects);
    expect(violations).toEqual([]);
  });
});
