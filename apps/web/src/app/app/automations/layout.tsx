// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "automations".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function AutomationsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="automations" label="Automations">
      {children}
    </DormantFeatureGate>
  );
}
