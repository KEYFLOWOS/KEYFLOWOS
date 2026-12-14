// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.compliancePack and per-business legacy module "structure".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function StructureLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="compliancePack" moduleKey="structure" label="Org Structure">
      {children}
    </DormantFeatureGate>
  );
}
