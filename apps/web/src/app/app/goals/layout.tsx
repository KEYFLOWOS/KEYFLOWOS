// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.growthPack and per-business legacy module "goals".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function GoalsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="goals" label="Goals">
      {children}
    </DormantFeatureGate>
  );
}
