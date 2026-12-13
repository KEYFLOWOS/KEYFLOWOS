// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.agencyPack and per-business legacy module "data_inbox".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function DataInboxLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="agencyPack" moduleKey="data_inbox" label="Data Inbox">
      {children}
    </DormantFeatureGate>
  );
}
