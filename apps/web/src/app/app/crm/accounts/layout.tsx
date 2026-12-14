// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "advanced_crm".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function CrmAccountsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="advanced_crm" label="Companies">
      {children}
    </DormantFeatureGate>
  );
}
