// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.growthPack and per-business legacy module "intelligence".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function IntelligenceLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="intelligence" label="Business Insights">
      {children}
    </DormantFeatureGate>
  );
}
