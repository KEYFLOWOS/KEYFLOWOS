// @keyflow:dormant — NAV-B-HIDE-2 (D-152): gated by featureFlags.growthPack and per-business legacy module "market".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="market" label="Market Strategy">
      {children}
    </DormantFeatureGate>
  );
}
