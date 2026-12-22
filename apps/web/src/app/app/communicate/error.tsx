"use client";

import { RouteErrorFallback } from "@/components/ui/route-fallbacks";

export default function SectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteErrorFallback section="Communicate" error={error} reset={reset} />;
}
