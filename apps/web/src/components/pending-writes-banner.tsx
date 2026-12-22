"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import {
  checkPendingWrites,
  dismissPendingWrites,
  formatPendingWriteNotice,
  type ReportedPendingWrite,
} from "@/lib/pending-writes";

export interface PendingWritesBannerProps {
  businessId: string | null;
  /** Optional current-list names by resource id; used only to name an affected item when present. */
  itemNamesById?: ReadonlyMap<string, string>;
}

/**
 * Plain-text notice shown when a previous tab closed or reloaded while an allow-listed
 * write was still in flight (FU-PRODUCT-FORM-LEAVE-WHILE-SAVING Option D, SEC-PFL-5).
 */
export function PendingWritesBanner({ businessId, itemNamesById }: PendingWritesBannerProps) {
  const [state, setState] = useState<{ businessId: string | null; entries: ReportedPendingWrite[] }>({
    businessId: null,
    entries: [],
  });

  useEffect(() => {
    if (!businessId) return;
    let active = true;
    void checkPendingWrites(businessId).then((entries) => {
      if (active) {
        setState({ businessId, entries });
      }
    });
    return () => {
      active = false;
    };
  }, [businessId]);

  const reported = useMemo(
    () => (businessId && state.businessId === businessId ? state.entries : []),
    [businessId, state],
  );

  const handleDismiss = useCallback(() => {
    dismissPendingWrites(reported);
    setState({ businessId, entries: [] });
  }, [businessId, reported]);

  const message = useMemo(
    () => (reported.length > 0 ? formatPendingWriteNotice(reported, itemNamesById) : ""),
    [reported, itemNamesById],
  );

  if (reported.length === 0) return null;

  return (
    <div
      role="status"
      aria-label="Interrupted save notice"
      className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm"
    >
      <p className="flex-1">{message}</p>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss interrupted save notice"
        className="p-1 rounded-lg hover:bg-muted/50"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
