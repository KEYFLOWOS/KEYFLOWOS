// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "flow_hubs".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function MarketingFlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="flow_hubs" label="Campaign Plans">
      {children}
    </DormantFeatureGate>
  );
}
