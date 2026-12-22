"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { fetchContacts } from "@/lib/client";

interface Contact {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  status?: string;
  tags?: string[];
}

interface UseContactSearchOptions {
  businessId: string | null;
  initialContacts?: Contact[];
  debounceMs?: number;
}

export function useContactSearch({
  businessId,
  initialContacts,
  debounceMs = 300,
}: UseContactSearchOptions) {
  const [remoteResults, setRemoteResults] = useState<Contact[]>([]);
  const [search, setSearch] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const localResults = useMemo(() => {
    if (!initialContacts) return null;
    const q = search.toLowerCase().trim();
    if (!q) return initialContacts;
    return initialContacts.filter((c) => {
      const name = [c.firstName, c.lastName].filter(Boolean).join(" ").toLowerCase();
      const email = (c.email ?? "").toLowerCase();
      const phone = (c.phone ?? "").toLowerCase();
      return name.includes(q) || email.includes(q) || phone.includes(q);
    });
  }, [initialContacts, search]);

  useEffect(() => {
    if (initialContacts || !businessId) return;

    const seq = ++reqSeqRef.current;
    const run = async () => {
      try {
        const res = await fetchContacts(businessId, {
          search: search.trim() || undefined,
          take: 20,
        });
        if (reqSeqRef.current !== seq) return;
        setRemoteResults((res.data?.contacts as Contact[]) ?? []);
      } catch (__nfErr) { console.warn(`[use-contact-search] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
        /* silent */
      } finally {
        if (reqSeqRef.current === seq) {
          setLoadedBusinessId(businessId);
          setSearchLoading(false);
        }
      }
    };

    if (!search.trim()) {
      void run();
      return () => {
        reqSeqRef.current += 1;
      };
    }

    const timer = setTimeout(() => {
      setSearchLoading(true);
      void run();
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      reqSeqRef.current += 1;
    };
  }, [businessId, initialContacts, search, debounceMs]);

  const results = localResults ?? remoteResults;
  const loading =
    !initialContacts &&
    Boolean(businessId) &&
    (searchLoading || loadedBusinessId !== businessId);

  return { results, search, setSearch, loading };
}
