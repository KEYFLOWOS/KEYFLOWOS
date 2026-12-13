// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "budgets".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function BudgetingLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="budgets" label="Budgets">
      {children}
    </DormantFeatureGate>
  );
}
