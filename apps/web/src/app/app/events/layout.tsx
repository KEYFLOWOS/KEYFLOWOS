// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.growthPack and per-business legacy module "events".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function EventsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="events" label="Events">
      {children}
    </DormantFeatureGate>
  );
}
