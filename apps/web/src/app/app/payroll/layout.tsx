// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "payroll".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function PayrollLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="payroll" label="Payroll">
      {children}
    </DormantFeatureGate>
  );
}
