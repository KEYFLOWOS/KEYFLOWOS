/**
 * V1-GENOME-SURFACES-REVENUE (RND-M-GENOME-SURFACES-REVENUE section 7.1; D-233, D-234, D-388). A source census that
 * keeps the web truthful about the genome composites a member without revenue read is served as null:
 *
 *   GWC-01  the web response types declare each withheld composite with `| null`, so `tsc` is the first guard
 *   GWC-02  every non-test file under apps/web/src that reads a withheld composite imports `@/lib/genome-withheld`,
 *           or sits on the reviewed allowlist below with a reason
 *   GWC-03  no non-test file applies `?? 0` or `|| 0` to a withheld composite or to `genomeDnaScores.<key>`: that is
 *           what turns "withheld" into "0%"
 *
 * Limit: a text census. A value passed through a prop under another name is not seen; the render tests in
 * app/app/genome/__tests__/genome-withheld-state.test.tsx and the marketing-growth test cover the surfaces known today.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const WEB_SRC_ROOT = path.resolve(__dirname, "..");

/** Strip line and block comments, keeping string and template literals, so a comment cannot satisfy the census. */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < source.length) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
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

function walk(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      walk(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

const rel = (file: string) => path.relative(WEB_SRC_ROOT, file).split(path.sep).join("/");

const WITHHELD_FIELDS = [
  "genomeIntegrity",
  "executiveReadinessScore",
  "genomeStage",
  "sourceGenomeIntegrity",
  "sourceExecutiveReadiness",
  "sourceGenomeStage",
  "currentGenomeIntegrity",
  "currentExecutiveReadiness",
  "currentGenomeStage",
  "constitutionGenomeIntegrity",
  "constitutionExecutiveReadiness",
  "constitutionGenomeStage",
  "keyGenomeOverall",
  "keyGenomeReadiness",
  "keyGenomeConfidence",
  "channelDiversificationScore",
  "overallRisk",
  "blendedCac",
  "leadVolumeEstimate",
  "funnelConversionEstimate",
  "sharePercent",
];
const FIELD_RE = new RegExp(`\\b(${WITHHELD_FIELDS.join("|")})\\b`);

/** Reviewed: files that name a withheld field without rendering it from a reader-projected response. */
const ALLOWLIST: Record<string, string> = {
  "lib/api/business-genome/core-types.ts": "response type declarations (GWC-01 checks them)",
  "lib/api/intelligence.ts": "response type declarations (GWC-01 checks them)",
  "lib/api/business-command-center.ts": "response type declarations (GWC-01 checks them)",
  "lib/api/onboarding-concierge.ts":
    "response type declaration only; no surface renders the concierge's genome recommendation integrity",
  "hooks/use-genome-gate.ts": "gate state: holds genomeIntegrity as number | null and never renders it",
  "app/app/profile/components/business-genome/key-genome-customer-sales-panel.tsx":
    "the customer-sales snapshot route needs revenue read whole (SEC-GFS-3, D-100); a non-revenue reader gets no snapshot",
  "app/app/profile/components/business-genome/key-genome-finance-panel.tsx":
    "the finance snapshot route needs revenue read whole (D-100, D-128); a non-revenue reader gets no snapshot",
  "app/app/profile/components/business-genome/key-genome-operations-panel.tsx":
    "the operations snapshot's overall risk is operational, not a money field; the server does not withhold it",
  "app/app/contracts/contract-risk-screener-panel.tsx":
    "contract legal-risk screener renders @keyflow/shared evaluateContractRisk().overallRisk, not a genome revenue composite",
};

const files = walk(WEB_SRC_ROOT).map((file) => ({ file: rel(file), source: stripComments(fs.readFileSync(file, "utf8")) }));

function interfaceBody(source: string, name: string): string {
  const match = new RegExp(`export interface ${name}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(source);
  if (!match) throw new Error(`interface ${name} not found`);
  return match[1];
}

describe("V1-GENOME-SURFACES-REVENUE: the withheld-genome census", () => {
  it("GWC-01 the web response types declare each withheld composite with | null", () => {
    const expectations: Array<[string, string, string[]]> = [
      ["lib/api/business-genome/core-types.ts", "GenomeIntegrityResult", ["genomeIntegrity", "executiveReadinessScore", "genomeStage"]],
      ["lib/api/business-genome/core-types.ts", "GenomeIntegritySummary", ["genomeIntegrity", "executiveReadinessScore", "genomeStage"]],
      ["lib/api/business-genome/core-types.ts", "ConstitutionStaleness", ["currentGenomeIntegrity", "currentExecutiveReadiness", "currentGenomeStage"]],
      ["lib/api/business-genome/core-types.ts", "GenomeMarketingGrowthSnapshot", ["channelDiversificationScore", "overallRisk", "blendedCac", "leadVolumeEstimate", "funnelConversionEstimate"]],
      ["lib/api/business-genome/core-types.ts", "GenomeMarketingGrowthChannelMixItem", ["sharePercent"]],
      ["lib/api/intelligence.ts", "BusinessExecutiveBrief", ["genomeIntegrity", "executiveReadinessScore", "genomeStage"]],
      ["lib/api/business-command-center.ts", "CommandCenterHealth", ["genomeIntegrity", "executiveReadinessScore", "genomeStage", "keyGenomeOverall", "keyGenomeReadiness", "keyGenomeConfidence"]],
      ["lib/api/business-command-center.ts", "CommandCenterGenome", ["integrity", "readiness", "stage"]],
      ["lib/api/business-command-center.ts", "CommandCenterKeyGenome", ["overall", "integrity", "readiness", "confidence"]],
      ["lib/blueprint-types.ts", "BlueprintData", ["completeness"]],
    ];
    const problems: string[] = [];
    for (const [file, iface, fields] of expectations) {
      const source = files.find((f) => f.file === file)?.source;
      if (!source) {
        problems.push(`${file}: not found`);
        continue;
      }
      const body = interfaceBody(source, iface);
      for (const field of fields) {
        const decl = new RegExp(`^\\s*${field}\\??:\\s*([^;\\n]+)`, "m").exec(body);
        if (!decl) problems.push(`${file} ${iface}.${field}: not declared`);
        else if (!/\|\s*null\b/.test(decl[1])) problems.push(`${file} ${iface}.${field}: declared "${decl[1].trim()}" without | null`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("GWC-02 every file that reads a withheld composite uses the shared withheld helper or is allowlisted", () => {
    const offenders = files
      .filter(({ file, source }) => file !== "lib/genome-withheld.ts" && FIELD_RE.test(source))
      .filter(({ file, source }) => !(file in ALLOWLIST) && !/from\s+["']@\/lib\/genome-withheld["']/.test(source))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("GWC-02b the allowlist names only files that exist and still read a withheld composite", () => {
    const stale = Object.keys(ALLOWLIST).filter((file) => {
      const found = files.find((f) => f.file === file);
      return !found || !FIELD_RE.test(found.source);
    });
    expect(stale).toEqual([]);
  });

  it("GWC-03 no file turns a withheld composite or a DNA score into 0 with ?? 0 or || 0", () => {
    const zeroRe = new RegExp(
      `(\\b(?:${WITHHELD_FIELDS.join("|")})\\b|\\bgenomeDnaScores\\??\\.\\w+|\\bgenomeDnaScores\\??\\.?\\[[^\\]]+\\])\\)?\\s*(\\?\\?|\\|\\|)\\s*0(?![.\\d])`,
    );
    const offenders: string[] = [];
    for (const { file, source } of files) {
      source.split("\n").forEach((line, idx) => {
        if (zeroRe.test(line)) offenders.push(`${file}:${idx + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("GWC-04 (FU-GENOME-WEB-MINORS): profile page keeps blueprint completeness null as null instead of coercing to 0", () => {
    const profilePage = files.find((f) => f.file === "app/app/profile/page.tsx");
    expect(profilePage).toBeDefined();
    expect(profilePage!.source).not.toMatch(/setBlueprintCompleteness\s*\([^)]*\|\|\s*0/);
    expect(profilePage!.source).toMatch(/useState<number\s*\|\s*null>\(\s*null\s*\)/);
  });
});
