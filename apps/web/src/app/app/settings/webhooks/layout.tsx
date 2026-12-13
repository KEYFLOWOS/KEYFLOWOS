// @keyflow:dormant — HIDE-DEV-WEBHOOKS (devhooks ruling): gated by featureFlags.webhooks until V1.5.
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function WebhooksSettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="webhooks" label="Webhooks">
      {children}
    </DormantFeatureGate>
  );
}
