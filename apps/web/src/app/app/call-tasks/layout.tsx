// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "call_tasks".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function CallTasksLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="call_tasks" label="Call Tasks">
      {children}
    </DormantFeatureGate>
  );
}
