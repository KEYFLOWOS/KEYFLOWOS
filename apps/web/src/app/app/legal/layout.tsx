// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.compliancePack and per-business legacy module "legal".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="compliancePack" moduleKey="legal" label="Legal">
      {children}
    </DormantFeatureGate>
  );
}
