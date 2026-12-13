// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.compliancePack and per-business legacy module "contracts".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function ContractsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="compliancePack" moduleKey="contracts" label="Contracts">
      {children}
    </DormantFeatureGate>
  );
}
