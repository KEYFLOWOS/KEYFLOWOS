// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.growthPack and per-business legacy module "settings_insights".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function SettingsInsightsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="settings_insights" label="Insights">
      {children}
    </DormantFeatureGate>
  );
}
