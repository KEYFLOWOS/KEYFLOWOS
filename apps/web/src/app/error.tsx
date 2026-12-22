"use client";

import { RouteErrorFallback } from "@/components/ui/route-fallbacks";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteErrorFallback section="KEYFLOWOS" error={error} reset={reset} homeHref="/" homeLabel="Home" />;
}
