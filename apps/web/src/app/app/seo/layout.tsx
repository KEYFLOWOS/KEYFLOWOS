// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.webPresencePack and per-business legacy module "seo".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function SeoLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="webPresencePack" moduleKey="seo" label="SEO">
      {children}
    </DormantFeatureGate>
  );
}
