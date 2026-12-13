// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "sequences".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function CrmSequencesLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="sequences" label="Sequences">
      {children}
    </DormantFeatureGate>
  );
}
