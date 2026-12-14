// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module "exchange_rates".
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

export default function FinanceExchangeRatesLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey="exchange_rates" label="Exchange Rates">
      {children}
    </DormantFeatureGate>
  );
}
