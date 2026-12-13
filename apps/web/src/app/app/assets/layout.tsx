// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "assets".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function AssetsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="assets" label="Asset Library">
      {children}
    </DormantFeatureGate>
  );
}
