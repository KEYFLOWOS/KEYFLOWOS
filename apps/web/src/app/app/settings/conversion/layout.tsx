// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.growthPack and per-business legacy module "referrals".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function SettingsConversionLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="referrals" label="Referrals & Conversion">
      {children}
    </DormantFeatureGate>
  );
}
