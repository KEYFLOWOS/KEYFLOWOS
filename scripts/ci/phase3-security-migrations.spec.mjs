import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const RLS_MIGRATION = path.join(
  ROOT,
  'packages/db/prisma/migrations/20261210161000_tenant_rls_defense_in_depth/migration.sql',
);
const TSVECTOR_MIGRATION = path.join(
  ROOT,
  'packages/db/prisma/migrations/20261210162000_contacts_search_vector_trigger/migration.sql',
);
const RLS_HELPER = path.join(ROOT, 'packages/db/src/rls.ts');
const GATEWAY_FILE = path.join(ROOT, 'apps/server/src/modules/key-cortex/key-cortex.gateway.ts');
const ACTIONS_CONTROLLER = path.join(ROOT, 'apps/server/src/modules/actions/actions.controller.ts');

const EXPECTED_RLS_TABLES = [
  'contracts',
  'contacts',
  'deals',
  'calendar_events',
  'products',
  'quotes',
  'invoices',
  'staff_members',
  'services',
  'bookings',
  'social_posts',
  'automations',
  'projects',
  'project_tasks',
  'support_tickets',
  'sites',
  'notifications',
  'expenses',
  'email_campaigns',
  'document_instances',
  'ai_execution_logs',
  'ai_goals',
  'key_cortex_memories',
  'command_items',
  'ai_plans',
  'approval_requests',
  'assets',
  'cortex_sessions',
  'documents',
];

const BAN_005_EXCLUDED = ['payments', 'marketplace_orders', 'webhook_events'];

describe('LC-D41 Phase 3 P0 security & tenancy invariants', () => {
  it('EG-011: PostgreSQL RLS migration enables tenant_isolation_policy on all 29 core tables and excludes BAN-005 tables', () => {
    const sql = fs.readFileSync(RLS_MIGRATION, 'utf8');
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /DROP POLICY IF EXISTS tenant_isolation_policy/);
    assert.match(sql, /CREATE POLICY tenant_isolation_policy/);
    assert.match(sql, /app\.current_business_id/);

    const arrayMatch = sql.match(/tenant_tables text\[\] := ARRAY\[([\s\S]*?)\];/);
    assert.ok(arrayMatch, 'RLS migration must declare tenant_tables array');
    const declared = [...arrayMatch[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
    assert.deepEqual([...declared].sort(), [...EXPECTED_RLS_TABLES].sort());

    for (const excluded of BAN_005_EXCLUDED) {
      assert.ok(!declared.includes(excluded), `BAN-005 table '${excluded}' must NOT be in RLS tenant_tables`);
    }

    const helperSrc = fs.readFileSync(RLS_HELPER, 'utf8');
    assert.match(helperSrc, /set_config\('\$\{RLS_TENANT_SETTING_KEY\}', \$1, true\)/);
    assert.match(helperSrc, /export async function withTenantRlsContext/);
  });

  it('EG-028: contacts.search_vector migration restores GIN index, trigger function, trigger, and NULL backfill idempotently', () => {
    const sql = fs.readFileSync(TSVECTOR_MIGRATION, 'utf8');
    assert.match(sql, /CREATE INDEX IF NOT EXISTS contacts_search_idx ON contacts USING GIN\(search_vector\)/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION contacts_search_vector_update\(\)/);
    assert.match(sql, /DROP TRIGGER IF EXISTS contacts_search_vector_trigger ON contacts/);
    assert.match(sql, /CREATE TRIGGER contacts_search_vector_trigger/);
    assert.match(sql, /BEFORE INSERT OR UPDATE ON contacts/);
    assert.match(sql, /WHERE deleted_at IS NULL\s+AND search_vector IS NULL/);
  });

  it('EG-023: KeyCortexGateway honors DISABLE_SCHEDULERS / KF_DISABLE_SCHEDULERS before starting sweepTimer', () => {
    const src = fs.readFileSync(GATEWAY_FILE, 'utf8');
    assert.match(src, /DISABLE_SCHEDULERS/);
    assert.match(src, /KF_DISABLE_SCHEDULERS/);
    const guardIdx = src.indexOf('DISABLE_SCHEDULERS');
    const timerIdx = src.indexOf('setInterval(() => this.tick()');
    assert.ok(guardIdx > 0 && timerIdx > guardIdx, 'kill-switch guard must run before setInterval');
  });

  it('EG-015/EG-017: ActionsController uses validated DTOs, explicit tenant scoping, and no unused include.business', () => {
    const src = fs.readFileSync(ACTIONS_CONTROLLER, 'utf8');
    assert.doesNotMatch(src, /@Body\(\)\s+\w+\s*:\s*\{/);
    assert.doesNotMatch(src, /business:\s*true/);
    assert.match(src, /SendReceiptActionDto/);
    assert.match(src, /RemindContactActionDto/);
    assert.match(src, /BookingFollowupActionDto/);
    assert.match(src, /where:\s*\{\s*id:\s*body\.invoiceId,\s*businessId:\s*tenantId\s*\}/);
    assert.match(src, /where:\s*\{\s*id:\s*body\.contactId,\s*businessId:\s*tenantId\s*\}/);
    assert.match(src, /where:\s*\{\s*id:\s*body\.bookingId,\s*businessId:\s*tenantId\s*\}/);
  });
});
