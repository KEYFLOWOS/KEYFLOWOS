// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "recurring_journals".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function FinanceRecurringJournalsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="recurring_journals" label="Recurring Journals">
      {children}
    </DormantFeatureGate>
  );
}
