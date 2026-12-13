// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "crm_intelligence".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function CrmIntelligenceLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="crm_intelligence" label="Customer Insights">
      {children}
    </DormantFeatureGate>
  );
}
