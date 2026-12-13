// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "continental_ops".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function ContinentalOpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="continental_ops" label="Continental Operations">
      {children}
    </DormantFeatureGate>
  );
}
