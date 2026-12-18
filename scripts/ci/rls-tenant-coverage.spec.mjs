import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const MIGRATIONS_DIR = path.join(ROOT, 'packages/db/prisma/migrations');
const UNIVERSAL_RLS_MIGRATION = path.join(
  MIGRATIONS_DIR,
  '20261211010000_universal_tenant_rls_all_business_tables/migration.sql',
);
const SCHEMA_PATH = path.join(ROOT, 'packages/db/prisma/schema.prisma');
const RLS_HELPER_PATH = path.join(ROOT, 'packages/db/src/rls.ts');
const BAN_005_EXCLUDED = ['payments', 'marketplace_orders', 'webhook_events'];

test('EG-011 (Wave 20): universal PostgreSQL RLS migration covers all business_id/businessId base tables with BAN-005 exclusions', () => {
  assert.ok(fs.existsSync(UNIVERSAL_RLS_MIGRATION), 'Universal RLS migration must exist');
  const sql = fs.readFileSync(UNIVERSAL_RLS_MIGRATION, 'utf8');

  assert.match(sql, /information_schema\.columns/, 'Must dynamically scan information_schema.columns');
  assert.match(sql, /table_type\s*=\s*'BASE TABLE'/, 'Must restrict to BASE TABLE');
  assert.match(sql, /'business_id'/, 'Must cover snake_case business_id columns');
  assert.match(sql, /'businessId'/, 'Must cover camelCase businessId columns');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/, 'Must enable ROW LEVEL SECURITY');
  assert.match(sql, /CREATE POLICY tenant_isolation_policy/, 'Must create tenant_isolation_policy');
  assert.match(
    sql,
    /NULLIF\(current_setting\(''app\.current_business_id'',\s*true\),\s*''''\)\s*IS NULL/,
    'Must preserve non-breaking NULL/blank pass-through semantics',
  );

  for (const excluded of BAN_005_EXCLUDED) {
    assert.ok(
      sql.includes(`'${excluded}'`),
      `Universal RLS migration must explicitly exclude BAN-005 table '${excluded}'`,
    );
  }
});

test('EG-011 (Wave 20): all businessId-scoped Prisma models use String columns compatible with RLS text equality', () => {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const modelRe = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  const eligible = [];
  const nonString = [];
  const unknownCols = [];

  for (const m of schema.matchAll(modelRe)) {
    const [, modelName, body] = m;
    const field = /^\s+businessId\s+(\S+)(.*)$/m.exec(body);
    if (!field) continue;
    const [, fieldType, rest] = field;
    const mapTable = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? modelName;
    const mapCol = /@map\("([^"]+)"\)/.exec(rest)?.[1] ?? 'businessId';

    if (!fieldType.startsWith('String')) {
      nonString.push(`${modelName}.${mapCol}:${fieldType}`);
    }
    if (!BAN_005_EXCLUDED.includes(mapTable)) {
      eligible.push(mapTable);
      if (mapCol !== 'business_id' && mapCol !== 'businessId') {
        unknownCols.push(`${modelName}->${mapCol}`);
      }
    }
  }

  assert.equal(nonString.length, 0, `Non-String businessId fields break RLS equality: ${nonString.join(', ')}`);
  assert.equal(unknownCols.length, 0, `Unexpected businessId column mapping not covered by universal RLS: ${unknownCols.join(', ')}`);
  assert.ok(eligible.length >= 340, `Expected >= 340 eligible tenant tables in schema.prisma, got ${eligible.length}`);
});

test('EG-011 (Wave 20): no Prisma migration disables RLS or attaches tenant_isolation_policy to BAN-005 excluded tables', () => {
  const dirs = fs.readdirSync(MIGRATIONS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const d of dirs) {
    const migFile = path.join(MIGRATIONS_DIR, d.name, 'migration.sql');
    if (!fs.existsSync(migFile)) continue;
    const sql = fs.readFileSync(migFile, 'utf8');
    assert.doesNotMatch(
      sql,
      /DISABLE\s+ROW\s+LEVEL\s+SECURITY/i,
      `Migration ${d.name} must never disable PostgreSQL RLS`,
    );
    for (const excluded of BAN_005_EXCLUDED) {
      assert.doesNotMatch(
        sql,
        new RegExp(`CREATE\\s+POLICY\\s+tenant_isolation_policy\\s+ON\\s+(?:public\\.)?"?${excluded}"?\\b`, 'i'),
        `Migration ${d.name} must never attach tenant_isolation_policy to BAN-005 table ${excluded}`,
      );
    }
  }
});

test('EG-011 (Wave 20): packages/db/src/rls.ts enforces transaction-local set_config and fail-closed businessId validation', () => {
  const rls = fs.readFileSync(RLS_HELPER_PATH, 'utf8');
  assert.match(rls, /set_config\('\$\{RLS_TENANT_SETTING_KEY\}',\s*\$1,\s*true\)/, 'Must bind RLS context transaction-locally (is_local=true)');
  assert.match(rls, /export function assertValidRlsBusinessId/, 'Must export fail-closed businessId validator');
  assert.match(rls, /export async function withTenantRlsContext/, 'Must export withTenantRlsContext helper');
  assert.match(rls, /export async function withStrictTenantRlsContext/, 'Must export withStrictTenantRlsContext helper');
  assert.match(rls, /RLS_STRICT_SETTING_KEY\s*=\s*'app\.rls_strict'/, 'Must define app.rls_strict GUC constant');
  for (const excluded of BAN_005_EXCLUDED) {
    assert.ok(rls.includes(`'${excluded}'`), `rls.ts must retain BAN-005 exclusion for ${excluded}`);
  }
});

test('Audit Finding 3: forward migration enforces FORCE ROW LEVEL SECURITY and strict fail-closed app.rls_strict mode with non-owner app role script', () => {
  const forceMig = path.join(
    MIGRATIONS_DIR,
    '20261217010000_force_tenant_rls_and_strict_mode/migration.sql',
  );
  assert.ok(fs.existsSync(forceMig), 'FORCE ROW LEVEL SECURITY migration must exist');
  const sql = fs.readFileSync(forceMig, 'utf8');
  assert.match(sql, /FORCE ROW LEVEL SECURITY/, 'Migration must apply FORCE ROW LEVEL SECURITY so table owners cannot bypass RLS');
  assert.match(sql, /app\.rls_strict/, 'Policy must support fail-closed app.rls_strict mode');
  for (const excluded of BAN_005_EXCLUDED) {
    assert.ok(sql.includes(`'${excluded}'`), `FORCE RLS migration must retain BAN-005 exclusion for '${excluded}'`);
  }

  const appRoleSql = path.join(ROOT, 'infrastructure/postgres/rls-app-role.sql');
  assert.ok(fs.existsSync(appRoleSql), 'Non-owner NOBYPASSRLS app role script must exist');
  const roleSrc = fs.readFileSync(appRoleSql, 'utf8');
  assert.match(roleSrc, /NOBYPASSRLS/, 'App role must be NOBYPASSRLS');
  assert.match(roleSrc, /SET app\.rls_strict = 'on'/, 'App role must default to app.rls_strict = on');
});
