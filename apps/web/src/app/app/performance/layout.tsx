// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "performance".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function PerformanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="performance" label="Team Performance">
      {children}
    </DormantFeatureGate>
  );
}
