"use client";

import { useState, useCallback } from "react";
import { Tab } from "../components/commerce-types";

/**
 * The Sales page's tab state. FU-S3-02: the browser-made revenue pulse (PAID invoice totals, all time, under a "this
 * month" chip) is gone; the chip reads the server's monthlyPaid through useCommerceStatsRead.
 */
export function useCommerceOverview() {
  const [tab, setTab] = useState<Tab>("invoices");

  const handleTabChange = useCallback((t: string) => setTab(t as Tab), []);

  return {
    tab,
    setTab,
    handleTabChange,
  };
}

export type UseCommerceOverviewReturn = ReturnType<typeof useCommerceOverview>;
