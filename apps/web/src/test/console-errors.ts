/**
 * P297 (false-green audit, FG-WEB-TESTS): a test fails on any console.error it did not declare. Tests had silenced
 * console.error (vi.spyOn(console, "error").mockImplementation(() => {})) and never looked at what was said, so an
 * error the code logged on the path under test passed unseen.
 *
 * vitest.setup.ts records every console.error a test makes. After the test, each one must match a pattern the test
 * declared with allowConsoleError, or the test fails; and each declared pattern must have matched at least once (an
 * allowance that matches nothing is stale, and fails too). Nothing is allowed globally.
 *
 * The recorder is a plain function installed once, not a vi spy, so vi.restoreAllMocks() in a test does not remove
 * it. Tests do not spy on console.error themselves (src/test/__tests__/console-errors.test.ts checks every test file).
 */
import { format } from "node:util";

type Allowance = { pattern: RegExp; seen: number };
type State = { said: string[]; allowed: Allowance[]; installed: boolean };

const KEY = Symbol.for("keyflowos.p297.consoleErrors");
const g = globalThis as unknown as Record<symbol, State | undefined>;
const state: State = (g[KEY] ??= { said: [], allowed: [], installed: false });

/** Installs the recorder (once per worker). The real console.error still prints anything not allowed. */
export function installConsoleErrorRecorder(): void {
  if (state.installed) return;
  state.installed = true;
  const real = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const said = format(...args);
    state.said.push(said);
    if (!state.allowed.some((a) => a.pattern.test(said))) real(...args);
  };
}

/** Declares console.error output this test expects (each pattern must match at least one call). */
export function allowConsoleError(...patterns: RegExp[]): void {
  for (const pattern of patterns) state.allowed.push({ pattern, seen: 0 });
}

/** Every console.error this test has made so far, formatted as printed. */
export function consoleErrors(): readonly string[] {
  return state.said;
}

export function resetConsoleErrors(): void {
  state.said = [];
  state.allowed = [];
}

/** The undeclared calls and the allowances that matched nothing (empty both when the test is clean). */
export function consoleErrorProblems(): { undeclared: string[]; unused: string[] } {
  const undeclared: string[] = [];
  for (const said of state.said) {
    const match = state.allowed.find((a) => a.pattern.test(said));
    if (match) match.seen += 1;
    else undeclared.push(said);
  }
  return { undeclared, unused: state.allowed.filter((a) => a.seen === 0).map((a) => String(a.pattern)) };
}

/**
 * P297 (orchestrator ruling, 2026-11-29): the test files the console.error check does not yet cover. A named, exact list
 * (src/test/__tests__/console-errors.test.ts pins it): every file not on it has zero tolerance. Each entry names what
 * clears it. The act() batches of P297 each remove their files in their FIX commit; before launch the list holds only
 * the Release 0 evidence files (waiting on the owner's r0_register ruling) and newly-reachable-screens-mount (P358).
 */
export const CONSOLE_CHECK_PENDING: Readonly<Record<string, string>> = {
  "app/app/__tests__/release0-journey.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/settings/business/payments-tab.spec.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/templates/__tests__/templates-apply-refusal.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "hooks/__tests__/use-genome-gate.test.ts": "evidence: Release 0 / proof-admission file, unchanged until the owner rules (r0_register AMEND)",
  "app/app/__tests__/newly-reachable-screens-mount.test.tsx": "P358 FU-SCREENS-SURVIVE-UNEXPECTED-DATA: its act() warnings are fixed with the screens' crashes",
  "__tests__/studio-page-scope.test.tsx": "P297 act() batch 1",
  "app/app/command-center/today/__tests__/today-blocks.test.tsx": "P297 act() batch 1",
  "app/app/commerce/__tests__/pending-owed-web.test.tsx": "P297 act() batch 1",
  "app/app/commerce/billing/__tests__/collections-panel-reminder.test.tsx": "P297 act() batch 1",
  "app/app/commerce/components/__tests__/billing-form-notes-open.test.tsx": "P297 act() batch 1",
  "app/app/commerce/products/__tests__/products-page-review-r1.test.tsx": "P297 act() batch 1",
  "app/app/commerce/quotes/__tests__/quotes-panel-mounted.test.tsx": "P297 act() batch 1",
  "app/app/crm/contacts/[contactId]/__tests__/timeline-load-older-repair.test.tsx": "P297 act() batch 1",
  "app/app/crm/contacts/[contactId]/__tests__/timeline-load-older.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/bill-pay-dialog.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expense-detail-actions.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expenses-hub3-repair12.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expenses-hub3-repair13.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expenses-hub3-repair14-detail.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expenses-hub3-repair17.test.tsx": "P297 act() batch 1",
  "app/app/expenses/__tests__/expenses-hub3-repair21.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair22.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair23-detail.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair24-detail.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair24.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair24b.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair25.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair26.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair28-detail.test.tsx": "P297 act() batch 2",
  "app/app/expenses/__tests__/expenses-hub3-repair8.test.tsx": "P297 act() batch 2",
  "app/app/financial-flow/__tests__/ar-queue-refusal.test.tsx": "P297 act() batch 2",
  "app/app/financial-flow/__tests__/payroll-reserve-discard.test.tsx": "P297 act() batch 2",
  "app/app/financial-flow/__tests__/reserve-refetch.test.tsx": "P297 act() batch 2",
  "app/app/marketplace/components/__tests__/inventory-adjust-refusal.test.tsx": "P297 act() batch 2",
  "app/app/onboarding/__tests__/manual-setup-currency.test.tsx": "P297 act() batch 2",
  "app/app/onboarding/__tests__/manual-setup-write-fence.test.tsx": "P297 act() batch 3",
  "app/app/payments/__tests__/payments-manual-refund.test.tsx": "P297 act() batch 3",
  "app/app/reports/components/__tests__/cash-flow-forecast-r1.test.tsx": "P297 act() batch 3",
  "app/app/settings/__tests__/settings-index.test.tsx": "P297 act() batch 3",
  "app/app/settings/__tests__/settings-layout-access.test.tsx": "P297 act() batch 3",
  "app/app/settings/notifications/__tests__/notifications-push-moved.test.tsx": "P297 act() batch 3",
  "app/app/settings/profile/__tests__/account-page.test.tsx": "P297 act() batch 3",
  "app/app/settings/security/__tests__/security-audit-truth.test.tsx": "P297 act() batch 3",
  "app/app/settings/team/__tests__/team-page-states.test.tsx": "P297 act() batch 3",
  "app/app/store/__tests__/trust-copy-true-only-r6.test.tsx": "P297 act() batch 3",
  "app/app/store/components/__tests__/catalog-manager-bulk-running-r6.test.tsx": "P297 act() batch 3",
  "app/app/store/components/__tests__/orders-complete-offline.test.tsx": "P297 act() batch 3",
  "app/book/[slug]/__tests__/booking-reuse-divergence.test.tsx": "P297 act() batch 3",
  "app/book/[slug]/__tests__/booking-reuse-held-slot.test.tsx": "P297 act() batch 3",
  "app/book/[slug]/__tests__/store-checkout-gate.test.tsx": "P297 act() batch 3",
  "app/book/[slug]/__tests__/storefront-booking-invoice-link.test.tsx": "P297 act() batch 4",
  "app/book/[slug]/__tests__/trust-badges-true-only-checkout.test.tsx": "P297 act() batch 4",
  "app/book/[slug]/__tests__/trust-badges-true-only-r1.test.tsx": "P297 act() batch 4",
  "app/book/[slug]/__tests__/trust-badges-true-only.test.tsx": "P297 act() batch 4",
  "app/book/[slug]/components/__tests__/checkout-flow-held-slots.test.tsx": "P297 act() batch 4",
  "components/email/__tests__/compose-template-apply.test.tsx": "P297 act() batch 4",
  "hooks/__tests__/use-app-layout-me-notifications.test.ts": "P297 act() batch 4",
  "hooks/__tests__/use-app-layout-module-levels.test.ts": "P297 act() batch 4",
  "lib/__tests__/business-settings-write-order.test.ts": "P297 act() batch 4",
  "lib/__tests__/business-settings.test.ts": "P297 act() batch 4",
};

/** The entries that may stay on the list at launch (the launch-gate check allows these and nothing else). */
export const CONSOLE_CHECK_LAUNCH_EXCEPTIONS: readonly string[] = [
  "app/app/__tests__/release0-journey.test.tsx",
  "app/app/commerce/templates/__tests__/document-templates-refusal.test.tsx",
  "app/app/settings/business/__tests__/billing-tab-owner-only.test.tsx",
  "app/app/settings/business/payments-tab.spec.tsx",
  "app/app/templates/__tests__/templates-apply-refusal.test.tsx",
  "app/app/whatsapp/__tests__/whatsapp-status-access.test.tsx",
  "hooks/__tests__/use-genome-gate.test.ts",
  "app/app/__tests__/newly-reachable-screens-mount.test.tsx",
];
