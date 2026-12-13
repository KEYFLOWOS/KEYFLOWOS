// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.inboxPack and per-business legacy module "key_inbox".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function KeyInboxLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="inboxPack" moduleKey="key_inbox" label="KEY Inbox">
      {children}
    </DormantFeatureGate>
  );
}
