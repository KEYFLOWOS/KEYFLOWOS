"use client";

import { useEffect, useRef, useState } from "react";
import { fetchLineServices, type Service } from "@/lib/client";
import { pickerServices } from "./use-line-item-handlers";

/**
 * CATALOG-GAPS (FU-L-064, journey B3): the business's bookable services for a document's line picker (the owner's
 * services read, fetchLineServices; store listings left out: pickerServices). A failed read lists none: the picker offers the
 * products and a typed line, as before.
 */
export function useLineServices(businessId: string | null | undefined): Service[] {
  const [state, setState] = useState<{ businessId: string | null; services: Service[] }>({ businessId: null, services: [] });
  const shown = useRef(false);
  useEffect(() => {
    if (!businessId) return;
    let live = true;
    void fetchLineServices(businessId).then((res) => {
      if (!live) return;
      const services = pickerServices((res.data ?? []) as Service[]);
      // Nothing to show and nothing shown: no render (the picker lists products only, as it did).
      if (services.length === 0 && !shown.current) return;
      shown.current = services.length > 0;
      setState({ businessId, services });
    });
    return () => {
      live = false;
    };
  }, [businessId]);
  // Another business's services are never shown while this one's are read.
  return state.businessId === businessId ? state.services : [];
}
