// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "key_voice".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function KeyVoiceSessionsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="key_voice" label="KEY Voice Sessions">
      {children}
    </DormantFeatureGate>
  );
}
