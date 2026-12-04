"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { fetchContactDetail } from "@/lib/client";
import type { ContactDetail } from "@/lib/client";

interface ContactDetailContextValue {
  contact: ContactDetail["contact"] | null;
  detail: ContactDetail | null;
  loading: boolean;
  error: string | null;
  /**
   * Read the customer again, after an edit or a status change (FU-CONTACT-EDIT-DOOR). The customer already shown
   * stays on screen while the read is in flight: `loading` is true only until a customer has been read once.
   */
  refresh: () => void;
}

const ContactDetailContext = createContext<ContactDetailContextValue | null>(null);

export function useContactDetailContext(): ContactDetailContextValue {
  const ctx = useContext(ContactDetailContext);
  if (!ctx) throw new Error("useContactDetailContext must be used inside ContactDetailProvider");
  return ctx;
}

export function ContactDetailProvider({ contactId, children }: { contactId: string; children: React.ReactNode }) {
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const refresh = useCallback(() => setRefreshToken((t) => t + 1), []);

  /** The contact id whose record is on screen: a re-read of it is silent, a read of another is a fresh load. */
  const shownIdRef = useRef<string | null>(null);

  useEffect(() => {
    let disposed = false;
    const rereads = shownIdRef.current === contactId;
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!rereads) {
      setLoading(true);
      setDetail(null);
    }
    setError(null);
    fetchContactDetail(contactId)
      .then((res) => {
        if (disposed) return;
        if (res.data) {
          shownIdRef.current = contactId;
          setDetail(res.data);
        } else {
          setError(res.error ?? "Failed to load contact");
        }
      })
      .catch(() => {
        if (!disposed) setError("Failed to load contact");
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      disposed = true;
    };
  }, [contactId, refreshToken]);

  const value: ContactDetailContextValue = {
    contact: detail?.contact ?? null,
    detail,
    loading,
    error,
    refresh,
  };

  return <ContactDetailContext.Provider value={value}>{children}</ContactDetailContext.Provider>;
}
