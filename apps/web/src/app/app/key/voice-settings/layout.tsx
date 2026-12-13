// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.automationPack and per-business legacy module "key_voice".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function KeyVoiceSettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="key_voice" label="KEY Voice Settings">
      {children}
    </DormantFeatureGate>
  );
}
