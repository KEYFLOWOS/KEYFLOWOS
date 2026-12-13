// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "sales_team".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function SalesTeamLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="sales_team" label="Sales Team">
      {children}
    </DormantFeatureGate>
  );
}
