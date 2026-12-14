// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "accounting_periods".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function FinanceAccountingPeriodsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="accounting_periods" label="Accounting Periods">
      {children}
    </DormantFeatureGate>
  );
}
