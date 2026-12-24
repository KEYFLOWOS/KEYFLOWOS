"use client";

import { DormantFeatureGate } from "@/components/dormant-feature-gate";
import { KeyWorkerPageContent } from "./key-worker-page-content";

export default function KeyWorkerPage() {
  return (
    <DormantFeatureGate flag="automationPack" moduleKey="key_extras" label="KEY Worker">
      <KeyWorkerPageContent />
    </DormantFeatureGate>
  );
}
