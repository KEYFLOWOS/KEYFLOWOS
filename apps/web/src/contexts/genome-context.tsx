"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getStoredBusinessId } from "@/lib/workspace";
import { getGenome, type GenomeIntegrityResult } from "@/lib/api/business-genome";

interface GenomeContextValue {
  genome: GenomeIntegrityResult | null;
  loading: boolean;
  error: string | null;
  hasLoaded: boolean;
  refresh: () => Promise<void>;
}

const GenomeContext = createContext<GenomeContextValue | null>(null);

export function GenomeProvider({ children }: { children: ReactNode }) {
  const businessId = getStoredBusinessId();
  const [prevBusinessId, setPrevBusinessId] = useState(businessId);
  const [state, setState] = useState<{
    forBusinessId: string | null;
    genome: GenomeIntegrityResult | null;
    loading: boolean;
    error: string | null;
    hasLoaded: boolean;
  }>({
    forBusinessId: businessId,
    genome: null,
    loading: false,
    error: null,
    hasLoaded: false,
  });
  const reqSeqRef = useRef(0);
  const inFlightRef = useRef<{ businessId: string; seq: number } | null>(null);

  if (businessId !== prevBusinessId) {
    setPrevBusinessId(businessId);
    setState({
      forBusinessId: businessId,
      genome: null,
      loading: false,
      error: null,
      hasLoaded: false,
    });
  }

  // Invalidate any in-flight genome fetch when the active business changes.
  useEffect(() => {
    return () => {
      reqSeqRef.current += 1;
      inFlightRef.current = null;
    };
  }, [businessId]);

  const refresh = useCallback(async () => {
    if (!businessId) return;
    if (inFlightRef.current?.businessId === businessId) return;

    const seq = ++reqSeqRef.current;
    inFlightRef.current = { businessId, seq };
    setState((prev) => ({
      forBusinessId: businessId,
      genome: prev.forBusinessId === businessId ? prev.genome : null,
      loading: true,
      error: null,
      hasLoaded: prev.forBusinessId === businessId ? prev.hasLoaded : false,
    }));

    try {
      const { data, error: apiError } = await getGenome(businessId);
      if (reqSeqRef.current !== seq) return;
      setState({
        forBusinessId: businessId,
        genome: data ?? null,
        error: apiError || (!data ? "Failed to load Business Genome" : null),
        loading: false,
        hasLoaded: true,
      });
    } catch (err) {
      if (reqSeqRef.current !== seq) return;
      setState({
        forBusinessId: businessId,
        genome: null,
        error: err instanceof Error ? err.message : "Network error",
        loading: false,
        hasLoaded: true,
      });
    } finally {
      if (inFlightRef.current?.seq === seq) {
        inFlightRef.current = null;
      }
    }
  }, [businessId]);

  const isCurrent = state.forBusinessId === businessId;
  const value = useMemo<GenomeContextValue>(
    () => ({
      genome: isCurrent ? state.genome : null,
      loading: isCurrent ? state.loading : false,
      error: isCurrent ? state.error : null,
      hasLoaded: isCurrent ? state.hasLoaded : false,
      refresh,
    }),
    [isCurrent, state, refresh],
  );

  return <GenomeContext.Provider value={value}>{children}</GenomeContext.Provider>;
}

export function useGenome(): GenomeContextValue {
  const ctx = useContext(GenomeContext);
  if (!ctx) {
    throw new Error("useGenome must be used within a GenomeProvider");
  }

  const { hasLoaded, loading, refresh } = ctx;
  useEffect(() => {
    if (!hasLoaded && !loading) {
      void refresh();
    }
  }, [hasLoaded, loading, refresh]);

  return ctx;
}
