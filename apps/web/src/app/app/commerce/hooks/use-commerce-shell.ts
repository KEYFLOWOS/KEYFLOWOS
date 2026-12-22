"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  fetchProducts,
  fetchInvoices,
  fetchContacts,
  listQuotes,
  Product,
  Invoice,
  Contact,
  Quote,
} from "@/lib/client";
import { apiGet } from "@/lib/api";
import { readState as classifyReadState, scopeRefusalOf, type ReadState } from "@/lib/failure-kit";
import { refreshWorkspace, getStoredBusinessId } from "@/lib/workspace";
import { getAllProductImages } from "@/lib/image-store";
import { useCommerceIntegrations } from "./use-commerce-integrations";

export interface UseCommerceShellOptions {
  /** FU-SALES-REFUSED-PAGE: skip revenue list reads when member's revenue level is known to be none. */
  skipRevenueReads?: boolean;
}

export interface CommerceListReadStates {
  products: ReadState;
  invoices: ReadState;
  contacts: ReadState;
  quotes: ReadState;
}

function deriveContactsFromDocuments(quotes: Quote[], invoices: Invoice[]): Contact[] {
  const byId = new Map<string, Contact>();
  const add = (c: { id?: string; firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null } | null | undefined, fallbackId?: string | null) => {
    const id = c?.id ?? fallbackId ?? null;
    if (!id || byId.has(id)) return;
    byId.set(id, {
      id,
      firstName: c?.firstName ?? null,
      lastName: c?.lastName ?? null,
      email: c?.email ?? null,
      phone: c?.phone ?? null,
    } as Contact);
  };
  for (const q of quotes) add(q.contact, q.contactId);
  for (const inv of invoices) add(inv.contact, inv.contactId);
  return [...byId.values()];
}

export function useCommerceShell(options?: UseCommerceShellOptions) {
  const skipRevenueReads = Boolean(options?.skipRevenueReads);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessCurrency, setBusinessCurrency] = useState<string>("TTD");
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsPermissionDenied, setContactsPermissionDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readStates, setReadStates] = useState<CommerceListReadStates | null>(null);
  const [readState, setReadState] = useState<ReadState | null>(null);
  const [cachedImages, setCachedImages] = useState<Record<string, string>>({});

  const integrations = useCommerceIntegrations(skipRevenueReads ? null : businessId);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const initWorkspace = async () => {
      const fresh = await refreshWorkspace();
      if (fresh) { setBusinessId(fresh); setWorkspaceLoading(false); return; }
      const stored = getStoredBusinessId();
      if (stored) { setBusinessId(stored); setWorkspaceLoading(false); return; }
      setWorkspaceError("Could not find your workspace. Please sign in again.");
      setWorkspaceLoading(false);
    };
    void initWorkspace();
  }, []);

  useEffect(() => {
    if (!businessId) return;
    if (skipRevenueReads) {
      requestIdRef.current += 1;
      return;
    }
    const currentRequestId = ++requestIdRef.current;
    const load = async () => {
      setLoading(true);
      setError(null);
      setReadState(null);
      setContactsPermissionDenied(false);
      try {
        // MOUNT-QUOTES (D-153): no Gmail probe on load. Nothing on the Sales
        // page read the status (the invoices list and detail fetch their
        // own), and a quote shared by WhatsApp or Copy link needs no email
        // provider, so the page must not ask for one (journey D3).
        const [productsRes, invoicesRes, contactsRes, quotesRes, bizRes] = await Promise.all([
          fetchProducts(businessId),
          fetchInvoices(businessId),
          fetchContacts(businessId),
          listQuotes(businessId),
          apiGet<{ metaData: Record<string, unknown> }>(`/identity/businesses/${businessId}`),
        ]);
        // Ignore stale responses
        if (currentRequestId !== requestIdRef.current || !mountedRef.current) return;

        const loadedInvoices = invoicesRes.data ?? [];
        const loadedQuotes = quotesRes.data ?? [];
        // FU-QES-QUOTES-TAB-CRM-SCOPE: a member with revenue access and no CRM read scope gets 403
        // from /crm/.../contacts. Do not block the Sales/Quotes tabs with a CRM refusal; surface
        // only the contact summaries already returned on the member's quotes and invoices.
        const crmDenied = scopeRefusalOf(contactsRes)?.module === "crm";
        setContactsPermissionDenied(crmDenied);
        setProducts((productsRes.data ?? []).map((p) => ({ ...p, currency: p.currency ?? "TTD" } as Product)));
        setInvoices(loadedInvoices);
        setContacts(crmDenied ? deriveContactsFromDocuments(loadedQuotes, loadedInvoices) : (contactsRes.data?.contacts ?? []));
        setQuotes(loadedQuotes);
        if (bizRes.data) {
          const biz = bizRes.data as Record<string, unknown>;
          if (typeof biz.currency === "string" && biz.currency) {
            setBusinessCurrency(biz.currency);
          }
          const meta = biz.metaData as Record<string, unknown> | undefined;
          if (meta) {
            integrations.setPaymentGateways({
              wipay: Boolean(meta.wipayApiKey || meta.wipayAccountNumber),
              paypal: Boolean(meta.paypalClientId && meta.paypalClientSecret),
            });
          }
        }
        const states: CommerceListReadStates = {
          products: classifyReadState(productsRes, { what: "products" }),
          invoices: classifyReadState(invoicesRes, { what: "invoices" }),
          contacts: classifyReadState(contactsRes, { what: "contacts" }),
          quotes: classifyReadState(quotesRes, { what: "quotes" }),
        };
        setReadStates(states);
        const ordered = [
          states.products,
          states.invoices,
          ...(crmDenied ? [] : [states.contacts]),
          states.quotes,
        ];
        const noAccess = ordered.find((s) => s.kind === "no-access");
        const failed = ordered.find((s) => s.kind === "failed");
        setReadState(noAccess ?? failed ?? { kind: "ok" });

        const firstBlockingError =
          productsRes.error ||
          invoicesRes.error ||
          (crmDenied ? null : contactsRes.error) ||
          quotesRes.error ||
          null;
        if (firstBlockingError) setError(firstBlockingError);
        try {
          const imgs = await getAllProductImages();
          if (currentRequestId === requestIdRef.current && mountedRef.current) {
            setCachedImages(imgs);
          }
        } catch (__nfErr) { console.warn(`[use-commerce-shell] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
          // silently ignore image fetch failures
        }
      } catch (err) {
        if (currentRequestId !== requestIdRef.current || !mountedRef.current) return;
        const msg = err instanceof Error ? err.message : "Failed to load data";
        setError(msg);
        setReadState({ kind: "failed", message: `Couldn't load the sales records: ${msg}` });
      } finally {
        if (currentRequestId === requestIdRef.current && mountedRef.current) {
          setLoading(false);
        }
      }
    };
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, skipRevenueReads]);

  useEffect(() => {
    if (!businessId || skipRevenueReads) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && businessId && mountedRef.current) {
        const reload = async () => {
          try {
            const productsRes = await fetchProducts(businessId);
            if (mountedRef.current) {
              setProducts((productsRes.data ?? []).map((p) => ({ ...p, currency: p.currency ?? "TTD" } as Product)));
            }
          } catch (__nfErr) { console.warn(`[use-commerce-shell] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
            // ignore visibility reload errors
          }
        };
        void reload();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [businessId, skipRevenueReads]);

  const refreshProducts = useCallback(async () => {
    if (!businessId || skipRevenueReads) return;
    try {
      const res = await fetchProducts(businessId);
      if (mountedRef.current) {
        setProducts((res.data ?? []).map((p) => ({ ...p, currency: p.currency ?? "TTD" } as Product)));
      }
    } catch (__nfErr) { console.warn(`[use-commerce-shell] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      // ignore refresh errors
    }
  }, [businessId, skipRevenueReads]);

  return {
    businessId,
    businessCurrency,
    workspaceLoading,
    workspaceError,
    products,
    setProducts,
    invoices,
    setInvoices,
    quotes,
    setQuotes,
    contacts,
    contactsPermissionDenied,
    loading: skipRevenueReads ? false : loading,
    error: skipRevenueReads ? null : error,
    readStates: skipRevenueReads ? null : readStates,
    readState: skipRevenueReads ? null : readState,
    cachedImages,
    setCachedImages,
    refreshProducts,
    integrations,
  };
}

export type UseCommerceShellReturn = ReturnType<typeof useCommerceShell>;
