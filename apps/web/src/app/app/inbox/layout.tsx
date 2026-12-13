// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.inboxPack and per-business legacy module "inbox".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function InboxLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="inboxPack" moduleKey="inbox" label="Inbox">
      {children}
    </DormantFeatureGate>
  );
}
