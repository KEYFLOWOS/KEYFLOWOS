"use client";

import { useEffect, useState } from "react";
import { Cpu, Cloud } from "lucide-react";
import { Badge } from "@/components/ui-v2/badge";
import { fetchAiFabricStatus, type AiFabricStatusResponse } from "@/lib/api/ai-fabric";
import { getStoredBusinessId } from "@/lib/workspace";

/**
 * Compact header status indicator in KEY Chat (phone & desktop) surfacing
 * whether inference is running on a $0 federated local/private node (e.g. founder
 * laptop Ollama over WireGuard) or currently in automatic cloud fallback.
 *
 * Renders nothing on default cloud-only setups or when unauthenticated.
 */
export function KeyFabricStatusBadge() {
  const [status, setStatus] = useState<AiFabricStatusResponse | null>(null);

  useEffect(() => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;
    let cancelled = false;
    fetchAiFabricStatus(businessId)
      .then(({ data }) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!status || !status.configured || status.mode === "CLOUD_ONLY") {
    return null;
  }

  if (status.mode === "FEDERATED_ZERO_DOLLAR" && status.activeLocalNodes > 0) {
    const nodeLabel =
      status.activeLocalNodes === 1
        ? "1 local node online"
        : `${status.activeLocalNodes} local nodes online`;
    return (
      <Badge
        color="mint"
        data-testid="key-fabric-status-badge"
        title={`Federated $0 local inference active (${nodeLabel}; policy: ${status.overflowPolicy ?? "LOCAL_ONLY_FAIL_CLOSED"})`}
        aria-label={`Local zero-dollar AI active: ${nodeLabel}`}
        className="inline-flex items-center gap-1.5"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
        <Cpu className="h-3 w-3" aria-hidden="true" />
        <span>Local $0</span>
      </Badge>
    );
  }

  if (status.mode === "DIRECT_OLLAMA") {
    const modelSuffix = status.defaultOllamaModel ? ` (${status.defaultOllamaModel})` : "";
    return (
      <Badge
        color="mint"
        data-testid="key-fabric-status-badge"
        title={`Local Ollama $0 inference configured${modelSuffix}`}
        aria-label={`Local Ollama zero-dollar AI configured${modelSuffix}`}
        className="inline-flex items-center gap-1.5"
      >
        <Cpu className="h-3 w-3" aria-hidden="true" />
        <span>Local $0</span>
      </Badge>
    );
  }

  return (
    <Badge
      color="gold"
      data-testid="key-fabric-status-badge"
      title={`Local nodes offline or sleeping — automatic cloud fallback (${status.overflowPolicy ?? "BOUNDED_CLOUD_OVERFLOW"})`}
      aria-label="Local AI nodes sleeping, using cloud fallback"
      className="inline-flex items-center gap-1.5"
    >
      <Cloud className="h-3 w-3" aria-hidden="true" />
      <span>Cloud Fallback</span>
    </Badge>
  );
}
