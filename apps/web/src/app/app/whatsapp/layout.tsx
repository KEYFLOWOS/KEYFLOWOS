// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.inboxPack and per-business legacy module "whatsapp".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function WhatsappLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="inboxPack" moduleKey="whatsapp" label="WhatsApp">
      {children}
    </DormantFeatureGate>
  );
}
