"use client";

/**
 * BIZ-SWITCHER (v1 launch track, step 5, web — owner ruling D-10):
 * Small business switcher inside the account menu for owners and accountants
 * with more than one business membership. Hidden when the member has 0 or 1
 * business. Switches the active workspace through lib/workspace.ts
 * (`selectBusiness`), which clears prior tenant caches, writes kf_business_id,
 * and dispatches kf:business-changed so every mounted hub reloads cleanly.
 */
import { useEffect, useState } from "react";
import { Building2, Check } from "lucide-react";
import {
  getStoredBusinessId,
  listMyBusinesses,
  selectBusiness,
  type CachedBusiness,
} from "@/lib/workspace";

export interface BusinessSwitcherProps {
  /** Called right after switching to a different business (e.g. close menu & refresh). */
  onSwitched?: (business: CachedBusiness) => void;
  /** Optional preloaded list (primarily for tests); when omitted, reads listMyBusinesses(). */
  businesses?: CachedBusiness[];
}

export function BusinessSwitcher({ onSwitched, businesses: preloaded }: BusinessSwitcherProps) {
  const [fetchedBusinesses, setFetchedBusinesses] = useState<CachedBusiness[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => getStoredBusinessId());
  const businesses = preloaded ?? fetchedBusinesses;

  useEffect(() => {
    if (preloaded) {
      return;
    }
    let cancelled = false;
    void listMyBusinesses().then((rows) => {
      if (!cancelled && Array.isArray(rows)) {
        setFetchedBusinesses(rows);
        setActiveId(getStoredBusinessId());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [preloaded]);

  if (businesses.length < 2) {
    return null;
  }

  const handleSelect = (biz: CachedBusiness) => {
    if (biz.id === activeId) {
      return;
    }
    selectBusiness(biz.id);
    setActiveId(biz.id);
    onSwitched?.(biz);
  };

  return (
    <div
      className="border-b border-border py-1"
      role="group"
      aria-label="Switch business"
    >
      <div className="px-3 py-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Building2 className="w-3 h-3" />
        <span>Switch business</span>
      </div>
      <div className="max-h-40 overflow-y-auto">
        {businesses.map((biz) => {
          const isCurrent = biz.id === activeId;
          return (
            <button
              key={biz.id}
              type="button"
              role="menuitemradio"
              aria-checked={isCurrent}
              onClick={() => handleSelect(biz)}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-foreground/85 hover:bg-muted transition-colors w-full text-left min-h-[36px]"
            >
              <span className="truncate font-medium">{biz.name || biz.id}</span>
              {isCurrent && (
                <Check className="w-3.5 h-3.5 text-[hsl(var(--kf-accent1))] shrink-0" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
