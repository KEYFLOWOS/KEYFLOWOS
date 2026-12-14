// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.procurement and per-business legacy module "procurement".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function ProcurementLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="procurement" moduleKey="procurement" label="Procurement">
      {children}
    </DormantFeatureGate>
  );
}
