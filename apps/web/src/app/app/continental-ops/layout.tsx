// @keyflow:dormant — NAV-B-HIDE (D-152): gated by featureFlags.financePack and per-business legacy module lookup.
import { V1_HIDDEN_MODULES, type V1HiddenModuleKey } from "@keyflow/shared";
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

const DELIVERY_OPS_MODULE_KEY = V1_HIDDEN_MODULES.find((m) =>
  m.tables.some((t) => t.table === "delivery_notes"),
)?.key as V1HiddenModuleKey | undefined;

export default function SupplyDeliveryOpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <DormantFeatureGate flag="financePack" moduleKey={DELIVERY_OPS_MODULE_KEY} label="Supply & Delivery Ops">
      {children}
    </DormantFeatureGate>
  );
}
