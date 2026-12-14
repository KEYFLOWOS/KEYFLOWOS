// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "key_flows".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function KeyFlowsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="key_flows" label="Role Flows">
      {children}
    </DormantFeatureGate>
  );
}
