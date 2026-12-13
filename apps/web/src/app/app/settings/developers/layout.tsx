// @keyflow:dormant — HIDE-DEV-WEBHOOKS (devhooks ruling): gated by featureFlags.api_keys until V1.5.
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function DevelopersSettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="api_keys" label="Developers">
      {children}
    </DormantFeatureGate>
  );
}
