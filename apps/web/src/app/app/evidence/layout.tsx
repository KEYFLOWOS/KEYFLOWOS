// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.compliancePack and per-business legacy module "evidence".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function EvidenceLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="compliancePack" moduleKey="evidence" label="Evidence">
      {children}
    </DormantFeatureGate>
  );
}
