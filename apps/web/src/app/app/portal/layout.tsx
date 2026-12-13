// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "portal".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="portal" label="Client Portal">
      {children}
    </DormantFeatureGate>
  );
}
