/**
 * Constitutional M09 Code-Enforcement Ratchets (LC-D40 / LC-D41 Phase 2).
 *
 * Pure Node.js built-ins only (runs before `pnpm install` in ci-cd.yml).
 * Enforces 7 constitutional invariants as shrink-only / zero-tolerance CI gates:
 *   1. EG-015 (BAN-001): zero schema-push command in .github/workflows/
 *   2. EG-019 (BAN-002): ADR-0001 shrink-only allowlist on external key-cortex exec/approval imports
 *   3. EG-014 (BAN-003): RND-P shrink-only allowlist on direct ModelGatewayService callers
 *   4. EG-025 (BAN-006): shrink-only per-controller ceiling on inline `@Body() body: { ... }` handlers
 *   5. EG-023 (BAN-007): shrink-only allowlist on @Cron / setInterval files missing DISABLE_SCHEDULERS
 *   6. EG-005 (LIB-01907 §6): zero prohibited synonyms across apps/server/src & schema.prisma
 *   7. EG-010 (LC-D41): packages/shared/constitution/{ONTOLOGY,MECHANISM-MAP,POLICY-PACK}.json integrity
 *      and sync with packages/shared/src/constitution.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const BASELINE_PATH = path.join(__dirname, "constitution-ratchet-baselines.json");
const BASELINE = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"));

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "dist" || ent.name === ".next") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p, exts));
    else if (!exts || exts.some((e) => ent.name.endsWith(e))) out.push(p);
  }
  return out;
}

const SERVER_SRC_FILES = walk(path.join(ROOT, "apps/server/src"), [".ts"])
  .filter((f) => !f.endsWith(".spec.ts") && !f.endsWith(".test.ts"))
  .sort();

const BANNED_SCHEMA_PUSH_RE = new RegExp(["prisma", "db", "push"].join("\\s+"), "i");

test("EG-015 (BAN-001): banned Prisma schema-push command is forbidden in all .github/workflows/", () => {
  const wfFiles = walk(path.join(ROOT, ".github/workflows"), [".yml", ".yaml"]);
  assert.ok(wfFiles.length > 0, "expected workflow files");
  const offenders = [];
  for (const f of wfFiles) {
    const txt = fs.readFileSync(f, "utf8");
    if (BANNED_SCHEMA_PUSH_RE.test(txt)) {
      offenders.push(path.relative(ROOT, f));
    }
  }
  assert.deepEqual(offenders, [], `banned Prisma schema-push command found in workflows: ${offenders.join(", ")}`);
});

test("EG-019 (BAN-002): ADR-0001 shrink-only allowlist on external key-cortex exec/approval imports", () => {
  const allowed = new Set(BASELINE.adr0001ExternalCortexExecImporters);
  const newOffenders = [];
  for (const f of SERVER_SRC_FILES) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (rel.startsWith("apps/server/src/modules/key-cortex/")) continue;
    const txt = fs.readFileSync(f, "utf8");
    if (/from\s+['"][^'"]*key-cortex\/[^'"]*(?:executor|approval|sandbox|orchestrator)/i.test(txt)) {
      if (!allowed.has(rel)) newOffenders.push(rel);
    }
  }
  assert.deepEqual(
    newOffenders,
    [],
    `ADR-0001 violation: new external key-cortex execution/approval import(s): ${newOffenders.join(", ")}`,
  );
});

test("EG-014 (BAN-003): RND-P shrink-only allowlist on direct ModelGatewayService callers", () => {
  const allowed = new Set(BASELINE.directModelGatewayCallers);
  const newOffenders = [];
  for (const f of SERVER_SRC_FILES) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (rel.includes("model-gateway")) continue;
    const code = stripJsComments(fs.readFileSync(f, "utf8"));
    if (/\bModelGatewayService\b/.test(code) && !allowed.has(rel)) {
      newOffenders.push(rel);
    }
  }
  assert.deepEqual(
    newOffenders,
    [],
    `RND-P violation: new direct ModelGatewayService caller(s) bypassing metered facade: ${newOffenders.join(", ")}`,
  );
});

test("EG-025 (BAN-006): shrink-only ceiling on inline @Body() object-literal handlers (zero stale caps)", () => {
  const caps = BASELINE.inlineBodyControllerMaxCounts;
  const regressions = [];
  const actualCounts = new Map();
  for (const f of SERVER_SRC_FILES) {
    if (!f.endsWith(".controller.ts")) continue;
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    const txt = fs.readFileSync(f, "utf8");
    const m = txt.match(/@Body\([^)]*\)\s+\w+\s*:\s*\{/g);
    const count = m ? m.length : 0;
    actualCounts.set(rel, count);
    const cap = caps[rel] ?? 0;
    if (count > cap) {
      regressions.push(`${rel} (${count} > cap ${cap})`);
    }
  }
  const staleCaps = [];
  for (const [rel, cap] of Object.entries(caps)) {
    const actual = actualCounts.get(rel) ?? 0;
    if (actual < cap || cap <= 0) {
      staleCaps.push(`${rel} (actual ${actual} < cap ${cap})`);
    }
  }
  assert.deepEqual(
    regressions,
    [],
    `ValidationPipe bypass regression: new inline @Body() object literal(s): ${regressions.join(", ")}`,
  );
  assert.deepEqual(
    staleCaps,
    [],
    `Stale BAN-006 cap(s) create a silent regression window — shrink baseline immediately: ${staleCaps.join(", ")}`,
  );
});

function stripJsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

test("EG-023 (BAN-007): shrink-only allowlist on @Cron/@Interval/setInterval/safeInterval files lacking kill-switch (zero stale entries)", () => {
  const allowed = new Set(BASELINE.unguardedSchedulerFiles);
  const WRAPPER_UTILITY = "apps/server/src/core/scheduling/safe-interval.ts";
  const newOffenders = [];
  const actualUnguarded = new Set();
  for (const f of SERVER_SRC_FILES) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    if (rel === WRAPPER_UTILITY) continue;
    const code = stripJsComments(fs.readFileSync(f, "utf8"));
    const schedulesWork = /@Cron\(|@Interval\(|\bsetInterval\(|\bsafeInterval\(/.test(code);
    const hasKillSwitch = /DISABLE_SCHEDULERS|schedulersDisabled\(|keyCronsDisabled\(/.test(code);
    if (schedulesWork && !hasKillSwitch) {
      actualUnguarded.add(rel);
      if (!allowed.has(rel)) newOffenders.push(rel);
    }
  }
  const staleEntries = [...allowed].filter((rel) => !actualUnguarded.has(rel));
  assert.deepEqual(
    newOffenders,
    [],
    `Scheduler kill-switch violation: new scheduler/interval file(s) ignoring DISABLE_SCHEDULERS / schedulersDisabled(): ${newOffenders.join(", ")}`,
  );
  assert.deepEqual(
    staleEntries,
    [],
    `Stale BAN-007 allowlist entry(ies) already have a kill-switch — shrink baseline: ${staleEntries.join(", ")}`,
  );
});

test("EG-005 (LIB-01907 §6): zero prohibited synonyms in apps/server/src & schema.prisma", () => {
  const pack = JSON.parse(
    fs.readFileSync(path.join(ROOT, "packages/shared/constitution/POLICY-PACK.json"), "utf8"),
  );
  const prohibited = pack.bindingInvariants.prohibitedSynonyms;
  assert.equal(prohibited.length, 6, "expected 6 LIB-01907 §6 prohibited synonyms");
  const offenders = [];
  const targets = [...SERVER_SRC_FILES, path.join(ROOT, "packages/db/prisma/schema.prisma")];
  for (const f of targets) {
    const txt = fs.readFileSync(f, "utf8");
    for (const term of prohibited) {
      if (new RegExp(`\\b${term}\\b`).test(txt)) {
        offenders.push(`${path.relative(ROOT, f)}:${term}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `Prohibited synonym(s) found: ${offenders.join(", ")}`);
});

test("EG-010 (LC-D41): runtime constitution JSON bundle & @keyflow/shared export integrity", () => {
  const constDir = path.join(ROOT, "packages/shared/constitution");
  const onto = JSON.parse(fs.readFileSync(path.join(constDir, "ONTOLOGY.json"), "utf8"));
  const mech = JSON.parse(fs.readFileSync(path.join(constDir, "MECHANISM-MAP.json"), "utf8"));
  const pack = JSON.parse(fs.readFileSync(path.join(constDir, "POLICY-PACK.json"), "utf8"));

  assert.equal(onto.schema, "peopleworks.lc.ontology.v1");
  assert.ok(onto.summary.layers >= 8, `expected >= 8 ontology layers (LC-D56), got ${onto.summary.layers}`);
  assert.ok(onto.layers?.architecturalGenome, "expected Layer 7 architecturalGenome in ONTOLOGY.json");
  assert.ok(onto.layers?.contextEngineering, "expected Layer 8 contextEngineering in ONTOLOGY.json");
  assert.equal(onto.summary.computationalMechanisms, 12);
  assert.equal(mech.schema, "peopleworks.lc.mechanism-map.v1");
  assert.equal(pack.schema, "peopleworks.lc.policy-pack.v1");
  assert.equal(pack.bindingInvariants.llmRequiresJustification, true);

  const tsSrc = fs.readFileSync(path.join(ROOT, "packages/shared/src/constitution.ts"), "utf8");
  const idxSrc = fs.readFileSync(path.join(ROOT, "packages/shared/src/index.ts"), "utf8");
  assert.match(idxSrc, /export \* from "\.\/constitution";/);
  assert.match(tsSrc, /UNJUSTIFIED_LLM_ESCALATION/);
  assert.match(tsSrc, /BAN-004.*D-336/);
});

test("EG-027 (Anti-Dead-Code Enforcement): RLS, LC-D40a, MeteredAiGatewayFacade & Wave 3A constitutional guards have live production callers", () => {
  const callers = {
    withTenantRlsContext: [],
    withTenantRls: [],
    withStrictTenantRls: [],
    assertMechanismSelection: [],
    meteredFacade: [],
    verifyDoubleEntryBalance: [],
    getSanitizedDeliveryLogs: [],
    verifyStepDispatchEnvelope: [],
    verifyTriggerScheduleApproval: [],
    recordDurableFactOrConflict: [],
  };

  for (const f of SERVER_SRC_FILES) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    const code = stripJsComments(fs.readFileSync(f, "utf8"));
    if (/\bwithTenantRlsContext\s*(?:<[^>]+>)?\s*\(/.test(code)) {
      callers.withTenantRlsContext.push(rel);
    }
    if (!rel.endsWith("prisma.service.ts") && /\.withTenantRls\s*(?:<[^>]+>)?\s*\(/.test(code)) {
      callers.withTenantRls.push(rel);
    }
    if (!rel.endsWith("prisma.service.ts") && /\.withStrictTenantRls\s*(?:<[^>]+>)?\s*\(/.test(code)) {
      callers.withStrictTenantRls.push(rel);
    }
    if (/\bassertMechanismSelection\s*\(/.test(code)) {
      callers.assertMechanismSelection.push(rel);
    }
    if (!rel.endsWith("metered-ai-gateway.facade.ts") && /\bnew\s+MeteredAiGatewayFacade\b/.test(code)) {
      callers.meteredFacade.push(rel);
    }
    if (!rel.endsWith("money-ledger.util.ts") && /\bverifyDoubleEntryBalance\s*\(/.test(code)) {
      callers.verifyDoubleEntryBalance.push(rel);
    }
    if (!rel.endsWith("webhook-dispatcher.service.ts") && /\.getSanitizedDeliveryLogs\s*\(/.test(code)) {
      callers.getSanitizedDeliveryLogs.push(rel);
    }
    if (!rel.endsWith("agent-state-machine.service.ts") && /\.verifyStepDispatchEnvelope\s*\(/.test(code)) {
      callers.verifyStepDispatchEnvelope.push(rel);
    }
    if (/this\.verifyTriggerScheduleApproval\s*\(|\.\s*verifyTriggerScheduleApproval\s*\(/.test(code)) {
      callers.verifyTriggerScheduleApproval.push(rel);
    }
    if (!rel.endsWith("phase-b-runtime.service.ts") && /\.recordDurableFactOrConflict\s*\(/.test(code)) {
      callers.recordDurableFactOrConflict.push(rel);
    }
  }

  assert.ok(callers.withTenantRlsContext.length >= 1, "EG-011: withTenantRlsContext must have >= 1 live production caller");
  assert.ok(callers.withTenantRls.length >= 1, "EG-011: PrismaService.withTenantRls must have >= 1 live production caller outside prisma.service.ts");
  assert.ok(callers.withStrictTenantRls.length >= 1, "EG-011: PrismaService.withStrictTenantRls must have >= 1 live production caller outside prisma.service.ts");
  assert.ok(callers.assertMechanismSelection.length >= 1, "LC-D40a: assertMechanismSelection must have >= 1 live production caller");
  assert.ok(callers.meteredFacade.length >= 1, "EG-014: MeteredAiGatewayFacade must have >= 1 live production caller");
  assert.ok(callers.verifyDoubleEntryBalance.length >= 1, "EG-018: verifyDoubleEntryBalance must have >= 1 live production caller outside money-ledger.util.ts");
  assert.ok(callers.getSanitizedDeliveryLogs.length >= 1, "RULE-D-83: getSanitizedDeliveryLogs must have >= 1 live production caller outside webhook-dispatcher.service.ts");
  assert.ok(callers.verifyStepDispatchEnvelope.length >= 1, "RULE-C01-LC-020: verifyStepDispatchEnvelope must have >= 1 live production caller outside agent-state-machine.service.ts");
  assert.ok(callers.verifyTriggerScheduleApproval.length >= 1, "RULE-D-380: verifyTriggerScheduleApproval must have >= 1 live production caller");
  assert.ok(callers.recordDurableFactOrConflict.length >= 1, "RULE-C01-LC-025: recordDurableFactOrConflict must have >= 1 live production caller outside phase-b-runtime.service.ts");
});

test("BAN-008 (RULE-C05-LC-005): zero banned heavy infrastructure services (Kafka, Neo4j, OpenSearch, Cassandra, Spark) in VPS compose manifests", () => {
  const bannedRe = /\b(confluentinc\/cp-kafka|bitnami\/kafka|apache\/kafka|neo4j:|opensearchproject\/opensearch|cassandra:|apache\/spark)\b/i;
  const composeFiles = ["docker-compose.yml", "docker-compose.production.yml"]
    .map((f) => path.join(ROOT, f))
    .filter((f) => fs.existsSync(f));
  assert.ok(composeFiles.length >= 1, "expected docker-compose manifests");
  const offenders = [];
  for (const f of composeFiles) {
    const txt = fs.readFileSync(f, "utf8");
    const m = txt.match(bannedRe);
    if (m) offenders.push(`${path.relative(ROOT, f)}:${m[0]}`);
  }
  assert.deepEqual(offenders, [], `Banned VPS infrastructure service(s) found: ${offenders.join(", ")}`);
});

