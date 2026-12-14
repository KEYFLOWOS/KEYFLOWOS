// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.growthPack and per-business legacy module "content".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function ContentOpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="content" label="Content Operations">
      {children}
    </DormantFeatureGate>
  );
}
