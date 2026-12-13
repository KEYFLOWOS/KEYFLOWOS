// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "projects".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function ChangeOrdersLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="projects" label="Change Orders">
      {children}
    </DormantFeatureGate>
  );
}
