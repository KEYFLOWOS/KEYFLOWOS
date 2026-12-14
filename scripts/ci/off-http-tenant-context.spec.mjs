/**
 * EG-024 (R4 / LC-D41 Wave 14): Off-HTTP Tenant Context Ratchet.
 *
 * Pure Node.js built-ins only (runs before `pnpm install` in ci-cd.yml).
 * Enforces a shrink-only ceiling on `@OnEvent` / `@Cron` / `@Interval` server
 * files that access Prisma without wrapping tenant work in `runForTenant(...)`,
 * `runWithTenant(...)`, or `withTenantRlsContext(...)`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const BASELINE_PATH = path.join(__dirname, "off-http-tenant-context-baseline.json");
const BASELINE = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"));

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "dist" || ent.name === ".next") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (ent.name.endsWith(".ts") && !ent.name.endsWith(".spec.ts") && !ent.name.endsWith(".test.ts")) {
      out.push(p);
    }
  }
  return out;
}

export function stripJsComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

export function isUnscopedOffHttpPrismaSource(source) {
  const code = stripJsComments(source);
  const hasOffHttpEntry = /@OnEvent\(|@Cron\(|@Interval\(/.test(code);
  const accessesPrisma = /\.prisma\b|prisma\.client\b/.test(code);
  const wrapsTenantContext = /runForTenant\(|runWithTenant\(|withTenantRlsContext\(|runPlatformSystemJob\(/.test(code);
  return hasOffHttpEntry && accessesPrisma && !wrapsTenantContext;
}

test("EG-024 (R4): no new off-HTTP @OnEvent/@Cron/@Interval Prisma files without tenant context wrapper", () => {
  assert.equal(BASELINE.schema, "peopleworks.lc.off-http-tenant-context-baseline.v1");
  const allowed = new Set(BASELINE.unscopedOffHttpPrismaFiles);
  const files = walk(path.join(ROOT, "apps/server/src")).sort();
  const newOffenders = [];
  const stillUnscoped = new Set();

  for (const f of files) {
    const rel = path.relative(ROOT, f).replace(/\\/g, "/");
    const src = fs.readFileSync(f, "utf8");
    if (isUnscopedOffHttpPrismaSource(src)) {
      stillUnscoped.add(rel);
      if (!allowed.has(rel)) {
        newOffenders.push(rel);
      }
    }
  }

  assert.deepEqual(
    newOffenders,
    [],
    `EG-024 violation: new off-HTTP Prisma handler(s) missing runForTenant()/runWithTenant()/withTenantRlsContext()/runPlatformSystemJob(): ${newOffenders.join(", ")}`,
  );

  // Ensure baseline stays honest and shrinks as files are migrated (no stale entries).
  const stale = BASELINE.unscopedOffHttpPrismaFiles.filter((rel) => !stillUnscoped.has(rel));
  assert.deepEqual(
    stale,
    [],
    `Stale entries in off-http-tenant-context-baseline.json (remove them to shrink the ratchet): ${stale.join(", ")}`,
  );
});

test("EG-024 (R4) negative controls: flags unscoped off-HTTP Prisma handler and permits runForTenant/withTenantRlsContext/runPlatformSystemJob", () => {
  const bad = `
    @Injectable()
    export class ExampleListener {
      @OnEvent('invoice.paid')
      async handle(evt: { businessId: string }) {
        await this.prisma.client.invoice.findMany({ where: { businessId: evt.businessId } });
      }
    }
  `;
  const goodAls = `
    @Injectable()
    export class ExampleListener {
      @OnEvent('invoice.paid')
      async handle(evt: { businessId: string }) {
        return runForTenant(evt.businessId, () =>
          this.prisma.client.invoice.findMany({ where: { businessId: evt.businessId } }),
        );
      }
    }
  `;
  const goodRls = `
    @Injectable()
    export class ExampleCron {
      @Cron('0 * * * *')
      async tick(businessId: string) {
        return withTenantRlsContext(this.prisma, businessId, (tx) => tx.invoice.count());
      }
    }
  `;
  const goodGlobal = `
    @Injectable()
    export class GlobalGdprCron {
      @Cron('0 3 * * *')
      async purge() {
        return runPlatformSystemJob('platform-global purge', () => this.prisma.client.riscEvent.deleteMany());
      }
    }
  `;
  assert.equal(isUnscopedOffHttpPrismaSource(bad), true);
  assert.equal(isUnscopedOffHttpPrismaSource(goodAls), false);
  assert.equal(isUnscopedOffHttpPrismaSource(goodRls), false);
  assert.equal(isUnscopedOffHttpPrismaSource(goodGlobal), false);
});
