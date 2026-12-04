"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { fetchContactDetail } from "@/lib/client";
import { BUSINESS_CHANGED_EVENT } from "@/lib/workspace";
import { withSavedContact } from "@/components/contacts/contact-edit";
import type { ContactDetail } from "@/lib/client";

interface ContactDetailContextValue {
  contact: ContactDetail["contact"] | null;
  detail: ContactDetail | null;
  loading: boolean;
  error: string | null;
  /**
   * Read the customer again, after an edit or a status change (FU-CONTACT-EDIT-DOOR). The customer already shown
   * stays on screen while the read is in flight: `loading` is true only until a customer has been read once. The
   * answer settles when that read has answered or failed. A re-read answered "no such customer" or "no access"
   * (the selected business changed) takes the customer off the screen: `contact` is null and `error` says why.
   */
  refresh: () => Promise<void>;
  /** Show the customer a save answered with, at once, ahead of the re-read (and in its place, should it fail). */
  applySaved: (saved: Record<string, unknown>) => void;
}

/** The localStorage key workspace.ts keeps the selected business under (its BUSINESS_ID_KEY, not exported). */
const BUSINESS_ID_KEY = "kf_business_id";

/** A read answered that this member has no such customer to see: not found, or no access (not a failure to retry). */
function answeredGone(res: { error?: string | null; status?: number }): boolean {
  if (res.status === 403 || res.status === 404) return true;
  return typeof res.error === "string" && /\b(not found|no access|not a member|forbidden|insufficient permissions?)\b/i.test(res.error);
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

  /** The callers waiting for the read in flight to settle (refresh's answer). */
  const waitingRef = useRef<Array<() => void>>([]);
  const refresh = useCallback(
    () => new Promise<void>((resolve) => {
      waitingRef.current.push(resolve);
      setRefreshToken((t) => t + 1);
    }),
    [],
  );

  const applySaved = useCallback((saved: Record<string, unknown>) => {
    setDetail((shown) => (shown?.contact && shown.contact.id === saved.id ? { ...shown, contact: withSavedContact(shown.contact, saved) } : shown));
  }, []);

  // The read names the selected business. When it changes, in this tab (BUSINESS_CHANGED_EVENT) or in another
  // (`storage` on the business key), the customer on screen belongs to the business before: read again.
  useEffect(() => {
    const onChange = () => void refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === BUSINESS_ID_KEY) onChange();
    };
    window.addEventListener(BUSINESS_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(BUSINESS_CHANGED_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [refresh]);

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
          // A re-read answered "not found" or "no access": the customer shown is not this business's to show.
          if (rereads && answeredGone(res as { error?: string | null; status?: number })) {
            shownIdRef.current = null;
            setDetail(null);
          }
        }
      })
      .catch(() => {
        if (!disposed) setError("Failed to load contact");
      })
      .finally(() => {
        if (disposed) return;
        setLoading(false);
        waitingRef.current.splice(0).forEach((settled) => settled());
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
    applySaved,
  };

  return <ContactDetailContext.Provider value={value}>{children}</ContactDetailContext.Provider>;
}
