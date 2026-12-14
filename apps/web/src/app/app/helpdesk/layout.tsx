// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.salesPack and per-business legacy module "helpdesk".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function HelpdeskLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="salesPack" moduleKey="helpdesk" label="Support">
      {children}
    </DormantFeatureGate>
  );
}
