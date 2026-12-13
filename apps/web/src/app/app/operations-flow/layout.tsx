// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "operations".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function OperationsFlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="operations" label="SOPs & Operations">
      {children}
    </DormantFeatureGate>
  );
}
