// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "key_extras".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function KeyModesLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="key_extras" label="KEY Modes">
      {children}
    </DormantFeatureGate>
  );
}
