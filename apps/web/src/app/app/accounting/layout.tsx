// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "accounting_sync".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function AccountingLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="accounting_sync" label="Accounting Sync">
      {children}
    </DormantFeatureGate>
  );
}
