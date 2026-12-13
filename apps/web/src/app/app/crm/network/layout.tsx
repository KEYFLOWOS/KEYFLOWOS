// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "crm_network".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function CrmNetworkLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="crm_network" label="Relationship Map">
      {children}
    </DormantFeatureGate>
  );
}
