// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.compliancePack and per-business legacy module "governance".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function GovernanceFlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="compliancePack" moduleKey="governance" label="Governance & Risks">
      {children}
    </DormantFeatureGate>
  );
}
