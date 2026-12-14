// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.webPresencePack and per-business legacy module "presence_pages".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function PresencePagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="webPresencePack" moduleKey="presence_pages" label="Website Pages">
      {children}
    </DormantFeatureGate>
  );
}
