"use client";

import { ModuleErrorBoundary } from "@/components/ui/module-error-boundary";

export default function TemporalFlowError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ModuleErrorBoundary error={error} reset={reset} moduleName="Time Flow" />;
}
