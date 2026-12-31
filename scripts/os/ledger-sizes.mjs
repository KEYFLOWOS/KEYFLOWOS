// Cardinality of every shrink-only ledger and floor ratchet in the repo,
// parsed from the gate files' own constants (parse, don't grep-count —
// VERIFIED_STATE rule 1). Deterministic JSON to stdout; no timestamps.
//
// The truth cycle runs this nightly and compares against the Prev column in
// architecture/os/state/STATE.md. A ledger that GREW (or a floor that FELL)
// is a gate-integrity incident, not a data update.
//
// Exit 1 on any parse failure — "constant not found" must never read as 0
// (gate-vacuity rule: a reader that finds nothing must prove it looked).

import { readFileSync, realpathSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractInitializer,
  stringLiterals,
  recordNumericValues,
  recordKeyCount,
  arrayElementCount,
  objectKeyCount,
  recordCountFieldSum,
  parseWorkflowMaxWarnings,
} from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STRICT_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

// direction: 'shrink' = count may only go down; 'grow' = floor may only go up.
export const LEDGERS = [
  { name: 'tenant.acknowledged_unscoped', file: 'apps/server/src/core/prisma/tenant-model-list.spec.ts', constant: 'ACKNOWLEDGED_UNSCOPED', kind: 'strings', direction: 'shrink' },
  { name: 'tenant.never_scope', file: 'apps/server/src/core/prisma/tenant-model-list.spec.ts', constant: 'NEVER_SCOPE', kind: 'strings', direction: 'fixed' },
  { name: 'tenant.business_id_models', file: 'packages/db/src/client.ts', constant: 'BUSINESS_ID_MODELS', kind: 'strings', direction: 'grow' },
  { name: 'events.known_dead', file: 'apps/server/src/core/event-bus/event-wiring.spec.ts', constant: 'KNOWN_DEAD', kind: 'strings', direction: 'shrink' },
  { name: 'providers.unreachable', file: 'apps/server/src/core/config/unreachable-provider.spec.ts', constant: 'UNREACHABLE_ACKNOWLEDGED', kind: 'strings', direction: 'shrink' },
  { name: 'billing.unpriced', file: 'apps/server/src/modules/subscriptions/plans.ts', constant: 'UNPRICED_ACKNOWLEDGED', kind: 'strings', direction: 'shrink' },
  { name: 'billing.unenforced_limits', file: 'apps/server/src/modules/subscriptions/plan-limit-enforcement.spec.ts', constant: 'UNENFORCED_ACKNOWLEDGED', kind: 'strings', direction: 'shrink' },
  { name: 'auth.public_handlers', file: 'apps/server/src/core/auth/public-surface.spec.ts', constant: 'ACKNOWLEDGED_PUBLIC', kind: 'record-sum', direction: 'shrink' },
  { name: 'auth.public_controllers', file: 'apps/server/src/core/auth/public-surface.spec.ts', constant: 'ACKNOWLEDGED_PUBLIC', kind: 'record-keys', direction: 'shrink' },
  { name: 'web.known_fabricated', file: 'apps/web/src/lib/__tests__/no-fabricated-screens.spec.ts', constant: 'KNOWN_FABRICATED', kind: 'strings', direction: 'shrink' },
  { name: 'trpc.unchecked', file: 'apps/server/src/trpc.module.spec.ts', constant: 'ACKNOWLEDGED_UNCHECKED', kind: 'record-keys', direction: 'shrink' },
  { name: 'ai.handler_coverage_floor_pct', file: 'apps/server/src/modules/ai/handler-coverage-ratchet.spec.ts', constant: 'FLOOR_PCT', kind: 'number', direction: 'grow' },
  // Markdown-table ledgers (kind 'md-rows'): the row count of the one table in
  // the file. STATE.md's ledger table claims every row derives from THIS
  // command, so the two newest ledgers must be measured here or the
  // monotonicity check is blind to exactly the ledgers most likely to churn.
  { name: 'docs.debt', file: 'architecture/os/state/DOC_DEBT.md', header: '| doc | false claim | disproving command | disposition |', kind: 'md-rows', direction: 'shrink' },
  { name: 'routes.parity_absent', file: 'architecture/os/state/ROUTE_PARITY.md', header: '| path | client source | recorded |', kind: 'md-rows', direction: 'shrink' },

  // RR-GATE-LEDGER-CENSUS (D-261, D-262, D-22): every remaining shrink-only
  // ledger and ratchet across apps/, packages/, scripts/, and .github/.
  { name: 'trpc.broken_ctx_business', file: 'apps/server/src/trpc.module.spec.ts', constant: 'BROKEN_BY_MISSING_CTX_BUSINESS', kind: 'strings', direction: 'shrink' },
  { name: 'cast.known_broken', file: 'apps/server/src/core/config/cast-call-integrity.spec.ts', constant: 'KNOWN_BROKEN', kind: 'strings', direction: 'shrink' },
  { name: 'lint.server_max_warnings', file: '.github/workflows/ci-cd.yml', workspace: 'server', kind: 'workflow-max-warnings', direction: 'shrink' },
  { name: 'lint.server_test_max_warnings', file: '.github/workflows/ci-cd.yml', workspace: 'server', script: 'lint:tests', kind: 'workflow-max-warnings', direction: 'shrink' },
  { name: 'lint.web_max_warnings', file: '.github/workflows/ci-cd.yml', workspace: 'web', kind: 'workflow-max-warnings', direction: 'shrink' },
  { name: 'fixtures.legacy_prefixes', file: 'apps/server/src/core/config/fixture-prefix-registry.spec.ts', constant: 'LEGACY', kind: 'strings', direction: 'shrink' },
  { name: 'routes.shadowing_allow_listed', file: 'apps/server/src/core/config/route-shadowing.spec.ts', constant: 'ALLOW_LISTED', kind: 'array-elements', direction: 'shrink' },
  { name: 'prisma.unused_models', file: 'apps/server/src/core/config/unused-model-census.spec.ts', constant: 'COMMITTED_UNUSED_MODELS', kind: 'array-elements', direction: 'shrink' },
  { name: 'crypto.no_production_guard', file: 'apps/server/src/core/crypto/token-crypto.spec.ts', constant: 'NO_PRODUCTION_GUARD', kind: 'strings', direction: 'shrink' },
  { name: 'prisma.business_meta_allowlist', file: 'apps/server/src/core/prisma/business-meta-writers.spec.ts', constant: 'D13_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'prisma.business_meta_ceiling', file: 'apps/server/src/core/prisma/business-meta-writers.spec.ts', constant: 'ALLOWLIST_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'prisma.paged_order_allow_listed', file: 'apps/server/src/core/prisma/paged-order-census.spec.ts', constant: 'ALLOW_LISTED', kind: 'object-keys', direction: 'shrink' },
  { name: 'prisma.cursor_paging_allowed_sites', file: 'apps/server/src/core/prisma/cursor-paging-keyset-census.spec.ts', constant: 'ALLOWED_CURSOR_SITES', kind: 'object-keys', direction: 'shrink' },
  { name: 'tenant.acknowledged_unindexed', file: 'apps/server/src/core/prisma/tenant-index-coverage.spec.ts', constant: 'ACKNOWLEDGED_UNINDEXED', kind: 'object-keys', direction: 'shrink' },
  { name: 'ai.direct_provider_census', file: 'apps/server/src/modules/ai/direct-provider-census.ts', constant: 'DIRECT_PROVIDER_CENSUS', kind: 'array-elements', direction: 'shrink' },
  // GUARD-KEY-TOOL-SIGHT (K7): the stored-tool census's two shrink-only ceilings.
  { name: 'ai.key_tool_sight_exemption_ceiling', file: 'apps/server/src/modules/ai/key-tool-sight-writers-census.spec.ts', constant: 'K7_EXEMPTION_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'ai.key_tool_sight_unreadable_hub_ceiling', file: 'apps/server/src/modules/ai/key-tool-sight-writers-census.spec.ts', constant: 'K7_UNREADABLE_HUB_DATA_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'ai.dispatcher_id_allowlist', file: 'apps/server/src/modules/ai/flow-dispatcher-tenant.spec.ts', constant: 'ID_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'ai.dispatcher_service_binds_allowlist', file: 'apps/server/src/modules/ai/flow-dispatcher-tenant.spec.ts', constant: 'SERVICE_BINDS_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'ai.dispatcher_relation_allowlist', file: 'apps/server/src/modules/ai/flow-dispatcher-tenant.spec.ts', constant: 'RELATION_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'ai.dispatcher_raw_row_allowlist', file: 'apps/server/src/modules/ai/flow-dispatcher-tenant.spec.ts', constant: 'RAW_ROW_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'ai.non_strict_openai_tools', file: 'apps/server/src/modules/ai/flow-tool-registry.ts', constant: 'NON_STRICT_OPENAI_TOOLS', kind: 'strings', direction: 'shrink' },
  { name: 'ai.pro_auto_monitor_exempt_read_tools', file: 'apps/server/src/modules/ai/flow-tool-registry.ts', constant: 'PRO_AUTO_MONITOR_EXEMPT_READ_TOOLS', kind: 'strings', direction: 'shrink' },
  { name: 'commerce.balance_known_outside', file: 'apps/server/src/modules/commerce/balance-arithmetic.spec.ts', constant: 'KNOWN_OUTSIDE_WRITE_SET', kind: 'object-keys', direction: 'shrink' },
  { name: 'commerce.balance_known_outside_sites', file: 'apps/server/src/modules/commerce/balance-arithmetic.spec.ts', constant: 'KNOWN_OUTSIDE_WRITE_SET', kind: 'record-count-sum', direction: 'shrink' },
  { name: 'commerce.balance_unreachable_web', file: 'apps/server/src/modules/commerce/balance-arithmetic.spec.ts', constant: 'UNREACHABLE_WRITE_SET_WEB', kind: 'object-keys', direction: 'shrink' },
  { name: 'commerce.invoice_status_bypass_allowlist', file: 'apps/server/src/modules/commerce/invoice-status-writers.spec.ts', constant: 'BYPASS_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'commerce.invoice_status_allowlist_ceiling', file: 'apps/server/src/modules/commerce/invoice-status-writers.spec.ts', constant: 'ALLOWLIST_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'web.link_targets_acknowledged', file: 'apps/web/src/lib/__tests__/link-targets.spec.ts', constant: 'ACKNOWLEDGED', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.invoice_link_outside', file: 'apps/web/src/lib/__tests__/link-targets.spec.ts', constant: 'INVOICE_LINK_OUTSIDE_WRITE_SET', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.genome_withheld_allowlist', file: 'apps/web/src/__tests__/genome-withheld-census.test.ts', constant: 'ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.unencoded_invoice_detail_outside', file: 'apps/web/src/lib/__tests__/link-targets.spec.ts', constant: 'UNENCODED_INVOICE_DETAIL_OUTSIDE_WRITE_SET', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.unencoded_invoice_detail_outside_sites', file: 'apps/web/src/lib/__tests__/link-targets.spec.ts', constant: 'UNENCODED_INVOICE_DETAIL_OUTSIDE_WRITE_SET', kind: 'record-count-sum', direction: 'shrink' },
  { name: 'web.nav_page_title_outside', file: 'apps/web/src/lib/__tests__/nav-labels-agree.spec.ts', constant: 'PAGE_TITLE_OUTSIDE_WRITE_SET', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.nav_cockpit_label_outside', file: 'apps/web/src/lib/__tests__/nav-labels-agree.spec.ts', constant: 'COCKPIT_LABEL_OUTSIDE_WRITE_SET', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.redirect_shadowed_acknowledged', file: 'apps/web/src/lib/__tests__/redirect-shadowing.spec.ts', constant: 'ACKNOWLEDGED_SHADOWED', kind: 'strings', direction: 'shrink' },
  { name: 'routes.nav_service_check_inert_allowlist', file: 'apps/server/src/core/config/nav-route-scope-metadata.spec.ts', constant: 'SERVICE_CHECK_INERT_SCOPE_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  { name: 'api.raw_record_debt', file: 'packages/api/src/no-raw-records.spec.ts', constant: 'RAW_RECORD_DEBT', kind: 'strings', direction: 'shrink' },
  { name: 'ci.shard_non_passed_allowlist_files', file: 'scripts/ci/verify-vitest-shards.mjs', constant: 'NON_PASSED_ASSERTION_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'ci.shard_non_passed_allowlist_count', file: 'scripts/ci/verify-vitest-shards.mjs', constant: 'NON_PASSED_ASSERTION_ALLOWLIST', kind: 'record-count-sum', direction: 'shrink' },
  { name: 'tenant.skip_isolation_files', file: 'apps/server/src/core/prisma/skip-tenant-isolation-census.spec.ts', constant: 'ACKNOWLEDGED_SKIP_TENANT_ISOLATION', kind: 'record-keys', direction: 'shrink' },
  { name: 'tenant.skip_isolation_sites', file: 'apps/server/src/core/prisma/skip-tenant-isolation-census.spec.ts', constant: 'ACKNOWLEDGED_SKIP_TENANT_ISOLATION', kind: 'record-sum', direction: 'shrink' },
  // P300 (FG-CI-MISC): shrink-only ledgers discovered by structural constant census.
  { name: 'schedulers.known_ungated', file: 'apps/server/src/core/config/scheduler-kill-switch.spec.ts', constant: 'KNOWN_UNGATED_OUTSIDE_WRITE_SET', kind: 'strings', direction: 'shrink' },
  { name: 'security.committed_credential_outside', file: 'scripts/security/tests/no-committed-credential.spec.mjs', constant: 'KNOWN_OUTSIDE_WRITE_SET', kind: 'strings', direction: 'shrink' },
  { name: 'web.whatsapp_url_exempt', file: 'apps/web/src/lib/__tests__/whatsapp.test.ts', constant: 'EXEMPT', kind: 'array-elements', direction: 'shrink' },
  { name: 'web.manual_parity_exemptions', file: 'apps/web/src/lib/tool-route-audit.ts', constant: 'MANUAL_PARITY_EXEMPTIONS', kind: 'object-keys', direction: 'shrink' },
  { name: 'ops.known_handler_failure', file: 'apps/server/test/ops-scope-command-procurement.integration.test.ts', constant: 'KNOWN_HANDLER_FAILURE', kind: 'object-keys', direction: 'shrink' },
  { name: 'ci.runtime_pin_known_exceptions', file: 'scripts/ci/runtime-pin.spec.mjs', constant: 'KNOWN_EXCEPTIONS', kind: 'object-keys', direction: 'shrink' },
  { name: 'release0.explained_total', file: 'scripts/proof-admission/release0-index.json', property: 'explained', kind: 'json-array', direction: 'shrink' },
  { name: 'release0.explained_open', file: 'scripts/proof-admission/release0-index.json', property: 'explained', where: { key: 'status', value: 'OPEN' }, kind: 'json-array', direction: 'shrink' },
  { name: 'release0.explained_v1_scope', file: 'scripts/proof-admission/release0-index.json', property: 'explained', where: { key: 'status', value: 'V1-SCOPE' }, kind: 'json-array', direction: 'shrink' },
  // P287 (FG-E2E-NEVER-RUN): shrink-only Playwright spec exemption ledger.
  { name: 'ci.playwright_spec_exemptions', file: 'scripts/ci/playwright-spec-exemptions.json', property: 'exemptions', kind: 'json-array', direction: 'shrink' },
  // P308b (FU-OVERLAY-STACK-APP-WIDE): shrink-only overlay-stack census exemptions & allowlists.
  { name: 'web.overlay_stack_exempt', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census.test.ts', constant: 'NON_OVERLAY_EXEMPTIONS', kind: 'object-keys', direction: 'shrink' },
  { name: 'web.overlay_stack_exempt_r2', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r2.test.ts', constant: 'OVERLAY_STACK_EXEMPT', kind: 'strings', direction: 'shrink' },
  { name: 'web.overlay_stack_close_topmost_r2', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r2.test.ts', constant: 'CLOSE_TOPMOST_ONLY_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  { name: 'web.overlay_stack_global_escape_r2', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r2.test.ts', constant: 'GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  { name: 'web.overlay_stack_exempt_r3', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r3.test.ts', constant: 'OVERLAY_STACK_EXEMPT', kind: 'strings', direction: 'shrink' },
  { name: 'web.overlay_stack_close_topmost_r3', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r3.test.ts', constant: 'CLOSE_TOPMOST_ONLY_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  { name: 'web.overlay_stack_global_escape_r3', file: 'apps/web/src/components/ui/__tests__/overlay-stack-census-r3.test.ts', constant: 'GLOBAL_ESCAPE_WITH_STACK_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  // GEN-NO-TENANT-HARDCODE (D-388): named-business census ALLOW list and its pinned ceiling.
  { name: 'tenant.named_business_allow', file: 'scripts/ci/tenant-hardcode-census.mjs', constant: 'ALLOW', kind: 'array-elements', direction: 'shrink' },
  { name: 'tenant.named_business_allow_ceiling', file: 'scripts/ci/tenant-hardcode-census.mjs', constant: 'ALLOW_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'tenant.named_business_allowed_hits', file: 'scripts/ci/tenant-hardcode-census.mjs', constant: 'ALLOWED_HITS_CEILING', kind: 'number', direction: 'shrink' },
  // JOURNEY-SPEC-RACES (FU-L-065, RND-D G3): fixed sleeps in the live journeys, two shrink-only ceilings.
  { name: 'journeys.settle_calls', file: 'scripts/ci/journey-sleep-ratchet.spec.mjs', constant: 'SETTLE_CALLS_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'journeys.wait_for_timeout_calls', file: 'scripts/ci/journey-sleep-ratchet.spec.mjs', constant: 'WAIT_FOR_TIMEOUT_CEILING', kind: 'number', direction: 'shrink' },
  // SE-08 (Engine 4 — Top-Level E2E Determinism): waitForTimeout and skip counts in apps/web/e2e/*.spec.ts only shrink.
  { name: 'e2e.top_level_wait_for_timeout', file: 'architecture/E2E-DETERMINISM-BASELINE.json', property: 'totals.waitForTimeoutCount', kind: 'json-number', direction: 'shrink' },
  { name: 'e2e.top_level_skips', file: 'architecture/E2E-DETERMINISM-BASELINE.json', property: 'totals.skipCount', kind: 'json-number', direction: 'shrink' },
  // FU-E2E-LINT-FLOATING-PROMISES: line-scoped disables of the e2e floating-promise and empty-expect rules.
  { name: 'lint.e2e_rule_exceptions', file: 'apps/web/src/__tests__/e2e-lint-floating-promises.test.ts', constant: 'E2E_LINT_EXCEPTIONS_CEILING', kind: 'number', direction: 'shrink' },
  // V1-FU-CI-WINDOWS-PROOF-HANG (RND-CI-WINDOWS-HANG): spawnSync/execSync/execFileSync calls without a timeout in
  // scripts/agent-control/tests outside the Windows proofs, their helpers and the stop path (those must all pass one).
  { name: 'agent_control.unbounded_child_calls', file: 'scripts/agent-control/tests/child-bounds.spec.mjs', constant: 'UNBOUNDED_CHILD_CALLS_CEILING', kind: 'number', direction: 'shrink' },
  // JOURNEY-STEP-CENSUS (RND-D-V1-JOURNEYS G1): the census's known violations of rules 2 to 4 and its rule 3
  // rulings only shrink. `property` is a dotted path into the JSON object (json-array: a missing path at base is
  // a new ledger, at head an error; a non-object root fails closed).
  { name: 'journeys.census_known_rule2', file: 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json', property: 'known_violations.rule2', kind: 'json-array', direction: 'shrink' },
  { name: 'journeys.census_known_rule3', file: 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json', property: 'known_violations.rule3', kind: 'json-array', direction: 'shrink' },
  { name: 'journeys.census_known_rule4', file: 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json', property: 'known_violations.rule4', kind: 'json-array', direction: 'shrink' },
  { name: 'journeys.census_rulings_rule3', file: 'docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json', property: 'rulings.rule3', kind: 'json-array', direction: 'shrink' },
  // V1-TEST-LOCK-PROBE-HELPER (RND-G 2.3, P2.3): hand-written lock probes in the server tests only shrink.
  { name: 'tests.lock_probe_mixed_files', file: 'apps/server/src/core/config/pg-lock-probe-census.spec.ts', constant: 'MIXED_PROBE_ALLOW_LIST', kind: 'record-keys', direction: 'shrink' },
  { name: 'tests.lock_probe_mixed_statements', file: 'apps/server/src/core/config/pg-lock-probe-census.spec.ts', constant: 'MIXED_PROBE_ALLOW_LIST', kind: 'record-sum', direction: 'shrink' },
  { name: 'tests.lock_probe_hand_written_files', file: 'apps/server/src/core/config/pg-lock-probe-census.spec.ts', constant: 'HAND_WRITTEN_PROBE_FILES', kind: 'strings', direction: 'shrink' },
  // AUDIT-P0-WAVE-1: shrink-only allowlist of public Next.js App Router API routes.
  { name: 'web.next_api_public_allowlist', file: 'apps/web/src/app/api/__tests__/next-api-auth-surface.test.ts', constant: 'PUBLIC_NEXT_API_ALLOWLIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'tests.lock_probe_prisma_sql_regexes', file: 'apps/server/src/core/config/pg-lock-probe-census.spec.ts', constant: 'PRISMA_SQL_REGEX_ALLOW_LIST', kind: 'object-keys', direction: 'shrink' },
  { name: 'tests.lock_probe_race_budget_short', file: 'apps/server/src/core/config/pg-lock-probe-census.spec.ts', constant: 'RACE_BUDGET_ALLOW_LIST', kind: 'object-keys', direction: 'shrink' },
  // STATUS-RECORDED-DELIVERY part 1 (RND-STATUS-ID-ALIAS P2.6): packets guard G-ALIAS-5 may find named but not
  // counted without a recorded check. Each entry leaves when its check lands; the list only shrinks.
  { name: 'v1.g_alias_5_acknowledged', file: 'docs/reconstruction/handoff/V1-VERIFICATION.json', property: 'g_alias_5_acknowledged', kind: 'json-array', direction: 'shrink' },
  // LC-D40 / LC-D41 Phase 2: Living Constitution M09 shrink-only debt baselines on main.
  { name: 'constitution.adr0001_cortex_importers', file: 'scripts/ci/constitution-ratchet-baselines.json', property: 'adr0001ExternalCortexExecImporters', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.direct_model_gateway_callers', file: 'scripts/ci/constitution-ratchet-baselines.json', property: 'directModelGatewayCallers', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.inline_body_controllers', file: 'scripts/ci/constitution-ratchet-baselines.json', property: 'inlineBodyControllers', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.unguarded_schedulers', file: 'scripts/ci/constitution-ratchet-baselines.json', property: 'unguardedSchedulerFiles', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.off_http_unscoped_prisma', file: 'scripts/ci/off-http-tenant-context-baseline.json', property: 'unscopedOffHttpPrismaFiles', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.float_money_columns', file: 'scripts/ci/float-money-columns-baseline.json', property: 'floatMoneyColumns', kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.unmigrated_mutating_flow_tools', file: 'scripts/ci/action-boundary-baseline.json', property: 'unmigratedMutatingFlowTools', kind: 'json-array', direction: 'shrink' },
  // LC-D56 (Lens 2): Close silent-zero gap on inlineBodyControllerMaxCounts (240 inline @Body() sites) and enforce ARCH-DAG-02 circular SCC / bidirectional / forwardRef shrink-only ceilings.
  { name: 'constitution.inline_body_controller_sites', file: 'scripts/ci/constitution-ratchet-baselines.json', property: 'inlineBodyControllerMaxCounts', kind: 'json-object-sum', direction: 'shrink' },
  { name: 'arch.scc_max_size', file: 'scripts/ci/module-dag-baseline.json', property: 'maxSccSize', kind: 'json-number', direction: 'shrink' },
  { name: 'arch.bidirectional_pairs', file: 'scripts/ci/module-dag-baseline.json', property: 'bidirectionalPairs', kind: 'json-number', direction: 'shrink' },
  { name: 'arch.forward_ref_count', file: 'scripts/ci/module-dag-baseline.json', property: 'forwardRefCount', kind: 'json-number', direction: 'shrink' },
  // SE-05 (Engine 3 — Anti-Monolith Lock): tracked >500 LOC legacy monoliths only shrink.
  { name: 'arch.monolith_line_baselines', file: 'architecture/MONOLITH-LINE-BASELINES.json', property: 'totalTrackedFiles', kind: 'json-number', direction: 'shrink' },
  // Computational Capability Atlas (CCA): proven capability registry may only grow (never drop below 15).
  { name: 'cca.capabilities', file: 'architecture/cca/CCA-REGISTRY.json', property: 'capabilities', kind: 'json-array', direction: 'grow' },
  // Living Constitution Evidence Registry (Wave 1): enforced code laws only grow, unenforced code laws only shrink.
  { name: 'constitution.enforced_in_code', file: 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json', property: 'entries', where: { key: 'status', value: 'ENFORCED_IN_CODE' }, kind: 'json-array', direction: 'grow' },
  { name: 'constitution.unenforced_code_laws', file: 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json', property: 'entries', where: { key: 'status', value: 'UNENFORCED_CODE_LAW' }, kind: 'json-array', direction: 'shrink' },
  { name: 'constitution.partially_enforced_laws', file: 'packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json', property: 'entries', where: { key: 'status', value: 'PARTIALLY_ENFORCED' }, kind: 'json-array', direction: 'shrink' },
  // P09 Code-Hygiene & God-File Shrink-Only CI Ratchet (Wave 8): bare catch ceilings and legacy god-file allowlist only shrink.
  { name: 'hygiene.server_bare_catches', file: 'apps/server/src/core/config/code-hygiene-ratchet.spec.ts', constant: 'SERVER_BARE_CATCH_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'hygiene.web_bare_catches', file: 'apps/server/src/core/config/code-hygiene-ratchet.spec.ts', constant: 'WEB_BARE_CATCH_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'hygiene.legacy_god_files', file: 'apps/server/src/core/config/code-hygiene-ratchet.spec.ts', constant: 'LEGACY_GOD_FILE_CAPS', kind: 'object-keys', direction: 'shrink' },
  // RR-FORWARDREF-RATCHET: shrink-only per-file forwardRef() ceiling map.
  { name: 'arch.forwardref_ratchet_files', file: 'apps/server/src/core/config/forwardref-ratchet.spec.ts', constant: 'FORWARDREF_CEILINGS', kind: 'record-keys', direction: 'shrink' },
  { name: 'arch.forwardref_ratchet_sites', file: 'apps/server/src/core/config/forwardref-ratchet.spec.ts', constant: 'FORWARDREF_CEILINGS', kind: 'record-sum', direction: 'shrink' },
  // FU-L-076 (PUBLIC-SAFETY-SCRUB): shrink-only public-safety IPv4 and freemail exemption ledgers.
  { name: 'security.public_safety_ipv4_exemptions', file: 'scripts/security/tests/public-safety-census.spec.mjs', constant: 'IPV4_EXEMPTIONS', kind: 'object-keys', direction: 'shrink' },
  { name: 'security.public_safety_freemail_exemptions', file: 'scripts/security/tests/public-safety-census.spec.mjs', constant: 'FREEMAIL_EXEMPTIONS', kind: 'object-keys', direction: 'shrink' },
  // FU-STATUS-ALIAS-GUARDS (D-404): shrink-only historical wave/closed-row baselines in next.mjs.
  { name: 'v1.g_alias_1_legacy_waves', file: 'scripts/agent-memory/next.mjs', constant: 'LEGACY_UNRESOLVED_WAVE_PACKETS', kind: 'object-keys', direction: 'shrink' },
  { name: 'v1.g_alias_2_legacy_closed_rows', file: 'scripts/agent-memory/next.mjs', constant: 'LEGACY_UNCLOSED_CLOSED_ROWS', kind: 'object-keys', direction: 'shrink' },
  // RR-KEY-CORTEX-SIZE-RATCHET (D-261/D-262): shrink-only key-cortex file count and >1,000-line ceilings.
  { name: 'arch.key_cortex_non_spec_files', file: 'apps/server/src/core/config/key-cortex-size-ratchet.spec.ts', constant: 'KEY_CORTEX_NON_SPEC_FILE_CEILING', kind: 'number', direction: 'shrink' },
  { name: 'arch.key_cortex_large_files', file: 'apps/server/src/core/config/key-cortex-size-ratchet.spec.ts', constant: 'KEY_CORTEX_LARGE_FILE_CEILINGS', kind: 'record-keys', direction: 'shrink' },
  { name: 'arch.key_cortex_large_file_lines', file: 'apps/server/src/core/config/key-cortex-size-ratchet.spec.ts', constant: 'KEY_CORTEX_LARGE_FILE_CEILINGS', kind: 'record-sum', direction: 'shrink' },
  // RR-WEB-CLIENT-RATCHET (D-261/D-262): shrink-only allow-list of web files importing monolithic lib/client.ts.
  { name: 'web.lib_client_importers', file: 'apps/web/src/__tests__/lib-client-importers.census.test.ts', constant: 'LIB_CLIENT_IMPORTERS_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  // RR-MODEL-SELECTION-ONE-SEAM: shrink-only provider model-id literal allowlist outside canonical gateway seam.
  { name: 'ai.model_id_literal_allowlist', file: 'apps/server/src/modules/ai/model-id-census.spec.ts', constant: 'MODEL_ID_LITERAL_ALLOWLIST', kind: 'strings', direction: 'shrink' },
  // DNA-GATE-03: shrink-only zero-test server module ceiling in architecture/ORGANISM-DNA.json.
  { name: 'dna.zero_test_server_modules', file: 'architecture/ORGANISM-DNA.json', property: 'ratchetCeilings.maxZeroTestServerModules', kind: 'json-number', direction: 'shrink' },
];

// Count data rows of the single markdown table whose header line matches.
// A table with N `|`-delimited cells produces rows with N+1 pieces after a
// bare split; we accept any line that starts with `|`, sits after the header,
// and is not the `---` separator.
function countMarkdownRows(src, header) {
  const lines = src.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => l.trim() === header.trim());
  if (headerIdx === -1) throw new Error(`table header not found: ${header}`);
  let count = 0;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t.startsWith('|')) break; // table ended
    if (/^\|[\s|:-]+\|$/.test(t)) continue; // separator row
    count++;
  }
  return count;
}

function lookupJsonProperty(src, property) {
  const parsed = JSON.parse(src);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON root is not an object');
  }
  // A dotted property names a nested path ("known_violations.rule2"); each step must be an own key of an object.
  let node = parsed;
  for (const key of property.split('.')) {
    if (!node || typeof node !== 'object' || Array.isArray(node) || !Object.prototype.hasOwnProperty.call(node, key)) {
      throw new Error(`JSON property not found: ${property}`);
    }
    node = node[key];
  }
  return node;
}

function countJsonArray(src, property, where) {
  const arr = lookupJsonProperty(src, property);
  if (!Array.isArray(arr)) {
    throw new Error(`JSON property ${property} is not an array`);
  }
  if (!where) return arr.length;
  return arr.filter(
    (item) =>
      item &&
      typeof item === 'object' &&
      Object.prototype.hasOwnProperty.call(item, where.key) &&
      item[where.key] === where.value,
  ).length;
}

function readJsonNumber(src, property) {
  const val = lookupJsonProperty(src, property);
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`JSON property ${property} is not a finite number`);
  }
  return val;
}

function sumJsonObjectValues(src, property) {
  const obj = lookupJsonProperty(src, property);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`JSON property ${property} is not an object`);
  }
  let total = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`JSON property ${property}.${k} is not a finite number`);
    }
    total += v;
  }
  return total;
}

function isAbsenceError(ledger, err) {
  const msg = err instanceof Error ? err.message : String(err);
  if (ledger.kind === 'md-rows') return msg.startsWith('table header not found:');
  if (ledger.kind === 'json-array' || ledger.kind === 'json-number' || ledger.kind === 'json-object-sum') {
    return msg.startsWith('JSON property not found:');
  }
  if (ledger.kind === 'workflow-max-warnings') {
    const script = ledger.script ?? 'lint';
    return msg === `expected exactly 1 active pnpm ${script} --max-warnings command for workspace "${ledger.workspace}", found 0`;
  }
  return msg === `constant ${ledger.constant} not found`;
}

/**
 * Measure all registered ledgers using a caller-provided file reader.
 * `readFile(relPath)` returns file contents as a string, or `null` when the
 * file is genuinely absent in that tree.
 *
 * Returns `{ results, errors, absent }` where `absent` lists ledger names that
 * did not exist in the tree (file, constant, or markdown table absent), while
 * `errors` includes both absences and parse/anti-vacuity errors (so callers
 * measuring HEAD fail closed on any missing or broken ledger).
 */
export function measure(readFile = (rel) => readFileSync(resolve(ROOT, rel), 'utf8')) {
  const results = [];
  const errors = [];
  const absent = [];
  for (const l of LEDGERS) {
    try {
      const src = readFile(l.file);
      if (src === null || src === undefined) {
        absent.push(l.name);
        errors.push(`${l.name}: file not found (${l.file})`);
        continue;
      }
      let value;
      if (l.kind === 'md-rows') {
        value = countMarkdownRows(src, l.header);
      } else if (l.kind === 'json-array') {
        value = countJsonArray(src, l.property, l.where);
      } else if (l.kind === 'json-number') {
        value = readJsonNumber(src, l.property);
      } else if (l.kind === 'json-object-sum') {
        value = sumJsonObjectValues(src, l.property);
      } else if (l.kind === 'workflow-max-warnings') {
        value = parseWorkflowMaxWarnings(src, l.workspace, l.script ?? 'lint');
      } else {
        const init = extractInitializer(src, l.constant);
        if (l.kind === 'strings') value = stringLiterals(init).length;
        else if (l.kind === 'record-sum') value = recordNumericValues(init).reduce((a, b) => a + b, 0);
        else if (l.kind === 'record-keys') value = recordKeyCount(init);
        else if (l.kind === 'array-elements') value = arrayElementCount(init);
        else if (l.kind === 'object-keys') value = objectKeyCount(init);
        else if (l.kind === 'record-count-sum') value = recordCountFieldSum(init);
        else if (l.kind === 'number') {
          const trimmed = init.trim();
          if (!STRICT_NUMBER_RE.test(trimmed)) {
            throw new Error(`expected numeric literal for ${l.name}, got ${JSON.stringify(trimmed)}`);
          }
          value = Number(trimmed);
        } else {
          throw new Error(`unknown ledger kind: ${l.kind}`);
        }
      }
      if (!Number.isFinite(value)) throw new Error(`non-numeric result for ${l.name}`);
      const constantLabel =
        l.constant ??
        l.header ??
        (l.property ? `json:${l.property}${l.where ? `[${l.where.key}=${l.where.value}]` : ''}` : undefined) ??
        (l.workspace ? `${l.script ?? 'lint'}:${l.workspace}:--max-warnings` : undefined);
      results.push({ name: l.name, file: l.file, constant: constantLabel, direction: l.direction, value });
    } catch (e) {
      if (isAbsenceError(l, e)) absent.push(l.name);
      errors.push(`${l.name}: ${e.message}`);
    }
  }

  // Anti-vacuity: the two constants that must be non-empty today. trpc.unchecked
  // is legitimately 0 (a closed ledger) and has no floor.
  const bidm = results.find((r) => r.name === 'tenant.business_id_models');
  if (!bidm || bidm.value < 300) {
    errors.push(`BUSINESS_ID_MODELS parsed as ${bidm?.value} (< 300) — the reader is blind`);
  }

  return { results, errors, absent };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isMainModule()) {
  const { results, errors } = measure();
  if (errors.length > 0) {
    const parseErrors = errors.filter((e) => !e.startsWith('BUSINESS_ID_MODELS parsed as '));
    if (parseErrors.length > 0) {
      console.error(`ledger-sizes: ${parseErrors.length} parse failure(s):\n  ${parseErrors.join('\n  ')}`);
    } else {
      console.error(`ledger-sizes: ${errors[0]}`);
    }
    process.exit(1);
  }
  console.log(JSON.stringify(results, null, 2));
}
