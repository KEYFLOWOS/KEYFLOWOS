// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "retainers".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function RetainersLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="retainers" label="Retainers">
      {children}
    </DormantFeatureGate>
  );
}
