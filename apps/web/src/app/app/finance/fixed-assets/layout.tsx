// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "fixed_assets".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function FinanceFixedAssetsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="fixed_assets" label="Fixed Assets">
      {children}
    </DormantFeatureGate>
  );
}
