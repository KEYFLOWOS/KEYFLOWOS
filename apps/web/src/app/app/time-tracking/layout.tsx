// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.agencyPack and per-business legacy module "time_tracking".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function TimeTrackingLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="time_tracking" label="Time Tracking">
      {children}
    </DormantFeatureGate>
  );
}
