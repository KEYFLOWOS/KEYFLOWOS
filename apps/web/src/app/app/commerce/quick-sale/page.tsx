"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Banknote, Landmark, Loader2, Minus, Monitor, Plus, QrCode, ScanBarcode, ShoppingBag } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { useLegacyModule } from "@/lib/api/legacy-modules";
import { fetchAllProducts, type Product } from "@/lib/client";
import { formatCurrency } from "@/lib/currency";
import { computeDocumentAmounts, lineAmount } from "@/lib/finance/document-amounts";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import { BUSINESS_CHANGED_EVENT, getCachedBusiness, getStoredBusinessId } from "@/lib/workspace";
import { ContactSelect } from "@/components/contacts/contact-select";
import { BarcodeScannerModal } from "@/components/mobile/barcode-scanner-modal";
import {
  createDualScreenChannel,
  playPosTone,
  requestScreenWakeLock,
  triggerHaptic,
  useHidBarcodeScanner,
} from "@/lib/phone-bridge/device-runtime";

/**
 * + New > Quick sale (QUICK-SALE-WEB, journey L; owner rulings D-155 'quicksale', D-160, D-164 'taxorder', D-153
 * 'whatsapp'): a counter sale on one phone-first screen.
 *
 * Pick items and quantities (each quantity field is labelled with its item; + and - beside it), take Cash or Bank
 * transfer, name a customer or not, and press Complete sale once. That press is the one write, POST
 * /marketplace/businesses/:b/quick-sales (QUICK-SALE-SERVER): the server prices the items, records the PAID order,
 * invoice and payment, posts the ledger, takes the stock down and posts the COGS, all in one transaction, and answers
 * the receipt's token. This screen sends product ids, quantities, the method and the customer only: never a price, a
 * total or a discount (D-164: no discount on a quick sale). The total shown before the press is the items at their
 * list prices; the receipt shows the server's.
 *
 * One press, one sale: the button is disabled while the write is out, and every attempt at the same sale carries the
 * same idempotency key (a new one only once a sale completes or the basket changes), so a retry after a failure or a
 * lost answer is the server's replay, never a second sale.
 *
 * The receipt link is the invoice's token page, /pay/link/<token> (a paid invoice shows there as paid and takes no
 * money): shared by WhatsApp through the one helper (lib/whatsapp.ts; WhatsApp's own chooser, no number guessed for
 * the bearer link) and shown as a QR code (the qrcode dependency).
 *
 * The store gate (D-263 'wedge', D-300 'store-gate'; WEDGE-HIDE-STORE): only a business whose legacy answer names
 * `store` is offered a quick sale. Fail closed: until that answer is in, and when it does not name the store (or its
 * read failed), this screen shows no form and reads nothing (no products, no customers).
 *
 * Correctness review round 1 (B1, N1 to N4):
 *  - The figures before the press are the sale's (B1). The server charges the business's default tax rate
 *    (QuickSaleService: computeDocumentAmounts over Business.defaultTaxRate, none read as 0). The screen reads that
 *    rate where the recurring schedules read it (GET /identity/businesses/:b; every member can read defaultTaxRate,
 *    while recording a sale takes revenue write) and computes subtotal, tax and total with the web mirror of the
 *    server's maths (lib/finance/document-amounts.ts, pinned to money.ts). When the rate is absent or unreadable
 *    (missing from the response, or the read failed) the figure is named "Subtotal before tax" and the screen says
 *    the business's tax is added when the sale is recorded. The receipt shows the server's subtotal, tax and total.
 *  - The form belongs to the business selected now (N1): it is keyed by it, so a switch (this tab or another) starts a
 *    new form for the new business and nothing is listed or sent for the one the screen opened with.
 *  - A write lost in transit says to check the connection (N3).
 *  - Quantities are whole units (N4; CreateQuickSaleDto takes integers): anything else stays in its field, is named as
 *    the problem, and blocks the sale; nothing is rounded or cut.
 *  - One currency per sale (N2; the server refuses a mixed basket): the screen says so before any write.
 */

type Method = "cash" | "bank_transfer";

const METHODS: Array<{ key: Method; label: string; icon: typeof Banknote }> = [
  { key: "cash", label: "Cash", icon: Banknote },
  { key: "bank_transfer", label: "Bank transfer", icon: Landmark },
];

/** A counter sale is of goods: products and packages, not services or deposits. */
const SOLD_AT_COUNTER = new Set(["PRODUCT", "PACKAGE"]);

type Figure = number | string | null;

interface QuickSaleAnswer {
  order: { id: string; orderNumber: string; subtotal?: Figure; taxAmount?: Figure; total?: Figure; currency?: string | null };
  invoice?: { subtotal?: Figure; taxAmount?: Figure; total?: Figure; currency?: string | null } | null;
  payment?: { amount?: number | string | null; method?: string | null } | null;
  receiptToken: string;
}

function newKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `qs-${crypto.randomUUID()}`;
  return `qs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const MAX_QUANTITY = 1_000_000; // CreateQuickSaleDto @Max
const WHOLE_UNITS_MESSAGE = "Whole units only, like 1 or 2.";
const TOO_MANY_MESSAGE = "That quantity is too large.";

/** What was typed in a quantity field: blank or 0 is not picked; a whole number is that many; anything else is refused. */
function readQuantity(raw: string): { quantity: number; error: string | null } {
  const text = raw.trim();
  if (text === "") return { quantity: 0, error: null };
  if (!/^\d+$/.test(text)) return { quantity: 0, error: WHOLE_UNITS_MESSAGE };
  const n = Number(text);
  if (n > MAX_QUANTITY) return { quantity: 0, error: TOO_MANY_MESSAGE };
  return { quantity: n, error: null };
}

/** The business's default tax rate as the server will apply it: known (none set is 0), or not readable here. */
type TaxRate = { known: true; rate: number } | { known: false };

function subscribeToSelection(onChange: () => void): () => void {
  window.addEventListener(BUSINESS_CHANGED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(BUSINESS_CHANGED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const LOST_MESSAGE = "The sale was not confirmed. Check your connection and try again: it will not be recorded twice.";

const target = "min-h-11 min-w-11"; // 44px targets (the repo's standard; WCAG 2.5.8 asks 24px)

export default function QuickSalePage() {
  const store = useLegacyModule("store");
  const allowed = store.known && store.has;
  // The business selected now, followed across a switch (N1): the form is keyed by it,
  // except while a sale is in flight (or showing its receipt after a mid-send switch)
  // so a business switch never unmounts an in-flight write or drops its receipt (FU-QSW-SWITCH-MIDSEND).
  const businessId = useSyncExternalStore(subscribeToSelection, getStoredBusinessId, () => null);
  const [lockedBusinessId, setLockedBusinessId] = useState<string | null>(null);
  const formBusinessId = lockedBusinessId ?? businessId;
  const switchedAway = Boolean(lockedBusinessId && businessId && lockedBusinessId !== businessId);

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-32 pt-4 sm:pt-6">
      <div className="mb-4 flex items-center gap-2">
        <ShoppingBag className="h-5 w-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">Quick sale</h1>
      </div>
      {!lockedBusinessId && !store.known ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
        </div>
      ) : !lockedBusinessId && !allowed ? (
        <div className="rounded-xl border border-border p-4 text-sm">
          <p>Quick sale is not available for this business.</p>
          <Link href="/app/commerce" className="mt-2 inline-block underline">
            Back to Sales
          </Link>
        </div>
      ) : formBusinessId ? (
        <QuickSaleForm
          key={formBusinessId}
          businessId={formBusinessId}
          switchedAway={switchedAway}
          onLockBusiness={setLockedBusinessId}
        />
      ) : null}
    </div>
  );
}

function QuickSaleForm({
  businessId,
  switchedAway,
  onLockBusiness,
}: {
  businessId: string;
  switchedAway: boolean;
  onLockBusiness: (id: string | null) => void;
}) {
  const [taxRate, setTaxRate] = useState<TaxRate>({ known: false });
  const [businessName, setBusinessName] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<Method>("cash");
  const [contactId, setContactId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sale, setSale] = useState<QuickSaleAnswer | null>(null);
  const [estimatedTotalAtSubmit, setEstimatedTotalAtSubmit] = useState<number | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const keyRef = useRef<string>(newKey());
  const inFlight = useRef(false);
  const dualChannelRef = useRef<ReturnType<typeof createDualScreenChannel> | null>(null);

  useEffect(() => {
    const ch = createDualScreenChannel();
    dualChannelRef.current = ch;
    return () => {
      ch.close();
      dualChannelRef.current = null;
    };
  }, []);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!businessId) return;
    let live = true;
    fetchAllProducts(businessId)
      .then((res) => {
        if (!live) return;
        if (res.error || !res.data) {
          setLoadError("We couldn't load your items.");
          return;
        }
        setLoadError(null);
        setProducts(res.data.filter((p) => p.isActive !== false && SOLD_AT_COUNTER.has(String(p.category ?? "").toUpperCase())));
      })
      .catch(() => live && setLoadError("We couldn't load your items."));
    return () => {
      live = false;
    };
  }, [businessId, attempt]);

  // The business's default tax rate (B1) and authoritative name (N3): read from GET /identity/businesses/:b.
  // When defaultTaxRate is absent or unreadable, the rate is treated as unknown (not 0) and "Subtotal before tax" is shown.
  useEffect(() => {
    let live = true;
    apiGet<Record<string, unknown>>(`/identity/businesses/${encodeURIComponent(businessId)}`)
      .then((res) => {
        if (!live || res.error || !res.data) return;
        if (typeof res.data.name === "string" && res.data.name.trim()) {
          setBusinessName(res.data.name.trim());
        }
        if (!Object.prototype.hasOwnProperty.call(res.data, "defaultTaxRate")) return;
        const raw = res.data.defaultTaxRate;
        if (raw === null) setTaxRate({ known: true, rate: 0 });
        else if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) setTaxRate({ known: true, rate: raw });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [businessId]);

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!products) return [];
    return q ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q)) : products;
  }, [products, search]);

  const shownIds = useMemo(() => new Set(shown.map((p) => p.id)), [shown]);
  const hiddenQuantityErrors = useMemo(
    () =>
      (products ?? []).filter(
        (p) => !shownIds.has(p.id) && readQuantity(quantities[p.id] ?? "").error !== null,
      ),
    [products, shownIds, quantities],
  );

  const picked = useMemo(
    () =>
      (products ?? [])
        .map((p) => ({ product: p, quantity: readQuantity(quantities[p.id] ?? "").quantity }))
        .filter((line) => line.quantity > 0),
    [products, quantities],
  );
  const quantityRefused = Object.values(quantities).some((raw) => readQuantity(raw).error !== null);
  const currencies = new Set(picked.map((line) => line.product.currency));
  const mixedCurrencies = currencies.size > 1;
  const cachedBiz = getCachedBusiness();
  const currency = picked[0]?.product.currency ?? products?.[0]?.currency ?? (cachedBiz?.id === businessId ? cachedBiz.currency : undefined) ?? "TTD";
  // The server's maths over the lines (D-13 cents; tax on the subtotal, no discount on a quick sale, D-164).
  const amounts = computeDocumentAmounts({
    lines: picked.map((line) => lineAmount(line.quantity, Number(line.product.price))),
    taxRate: taxRate.known ? taxRate.rate : 0,
  });
  const canComplete = picked.length > 0 && !quantityRefused && !mixedCurrencies && !submitting;

  // Broadcast live basket changes to a paired customer-facing monitor/tablet (/app/display).
  useEffect(() => {
    const ch = dualChannelRef.current;
    if (!ch || sale) return;
    if (picked.length === 0) {
      ch.publish({ type: "CLEAR_DISPLAY", businessId });
      return;
    }
    ch.publish({
      type: "BASKET_UPDATE",
      businessId,
      currency,
      total: amounts.total,
      items: picked.map((line) => ({
        name: line.product.name,
        quantity: line.quantity,
        lineTotal: lineAmount(line.quantity, Number(line.product.price)),
      })),
    });
  }, [businessId, picked, currency, amounts.total, sale]);

  /** Any change to the sale is another sale: it gets its own key. */
  const changed = useCallback(() => {
    keyRef.current = newKey();
    setError(null);
  }, []);

  const setQuantity = useCallback(
    (productId: string, value: string) => {
      changed();
      setQuantities((prev) => ({ ...prev, [productId]: value }));
    },
    [changed],
  );
  const step = useCallback(
    (productId: string, by: number) => {
      setQuantities((prev) => {
        const next = readQuantity(prev[productId] ?? "").quantity + by;
        return { ...prev, [productId]: next > 0 ? String(next) : "" };
      });
      changed();
    },
    [changed],
  );

  const handleScannedCode = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim().toLowerCase();
      if (!code || !products) return;
      const exact = products.find(
        (p) => (p.sku ?? "").trim().toLowerCase() === code || p.id.toLowerCase() === code,
      );
      if (exact) {
        step(exact.id, 1);
        triggerHaptic("light");
        playPosTone("scan");
      } else {
        setSearch(rawCode.trim());
      }
    },
    [products, step],
  );

  useHidBarcodeScanner({
    enabled: !sale && !scannerOpen && Boolean(products?.length),
    onScan: handleScannedCode,
  });

  const complete = async () => {
    if (inFlight.current || !canComplete) return;
    inFlight.current = true;
    onLockBusiness(businessId);
    const estimateBeforeSend = taxRate.known ? amounts.total : null;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiPost<QuickSaleAnswer>({
        path: `/marketplace/businesses/${encodeURIComponent(businessId)}/quick-sales`,
        body: {
          items: picked.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
          paymentMethod: method,
          ...(contactId ? { contactId } : {}),
          idempotencyKey: keyRef.current,
        },
      });
      if (res.error && res.status === undefined) {
        // Nothing came back (the request did not reach the server, or its answer was lost): the retry carries the
        // same key, so it can only record this sale once.
        setError(LOST_MESSAGE);
        return;
      }
      if (res.error || !res.data?.order || !res.data.receiptToken) {
        onLockBusiness(null);
        setError(res.error || "The sale was not recorded. Try again.");
        return;
      }
      triggerHaptic("medium");
      playPosTone("paid");
      const receiptLink = `${window.location.origin}/pay/link/${encodeURIComponent(res.data.receiptToken)}`;
      const recordedTotal = Number(res.data.invoice?.total ?? res.data.order.total ?? res.data.payment?.amount ?? amounts.total);
      const recordedCurrency = res.data.invoice?.currency ?? res.data.order.currency ?? currency;
      dualChannelRef.current?.publish({
        type: "PAYMENT_QR",
        businessId,
        paymentUrl: receiptLink,
        amount: recordedTotal,
        currency: recordedCurrency,
      });
      dualChannelRef.current?.publish({
        type: "KITCHEN_ORDER",
        businessId,
        orderNumber: res.data.order.orderNumber,
        items: picked.map((line) => ({ name: line.product.name, quantity: line.quantity })),
      });
      setEstimatedTotalAtSubmit(estimateBeforeSend);
      setSale(res.data);
    } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setError(LOST_MESSAGE);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const startOver = () => {
    keyRef.current = newKey();
    onLockBusiness(null);
    setSale(null);
    setEstimatedTotalAtSubmit(null);
    setQuantities({});
    setSearch("");
    setContactId("");
    setMethod("cash");
    setError(null);
    dualChannelRef.current?.publish({ type: "CLEAR_DISPLAY", businessId });
  };

  if (sale) {
    return (
      <Receipt
        sale={sale}
        businessId={businessId}
        businessName={businessName}
        fallbackCurrency={currency}
        estimatedTotal={estimatedTotalAtSubmit}
        switchedAway={switchedAway}
        onNewSale={startOver}
      />
    );
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="qs-items">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="qs-items" className="text-sm font-medium">
            Items
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="quick-sale-scan-btn"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card hover:bg-muted px-2.5 min-h-[36px] text-xs font-medium transition-colors"
            >
              <ScanBarcode className="h-3.5 w-3.5 text-primary" aria-hidden />
              Scan SKU
            </button>
            <Link
              href="/app/display"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="quick-sale-display-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card hover:bg-muted px-2.5 min-h-[36px] text-xs font-medium transition-colors"
            >
              <Monitor className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              Display
            </Link>
          </div>
        </div>
        <input
          type="search"
          aria-label="Find an item"
          placeholder="Find an item"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`kf-input w-full text-sm ${target}`}
        />
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDetected={handleScannedCode}
          title="Scan Item Barcode / QR"
        />
        {loadError ? (
          <p role="alert" className="mt-3 text-sm text-red-500">
            {loadError}{" "}
            <button type="button" onClick={retryLoad} className="underline">
              Retry
            </button>
          </p>
        ) : !products ? (
          <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading items…
          </div>
        ) : products.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No products to sell yet. <Link href="/app/commerce/products" className="underline">Add a product</Link>
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
            {shown.map((p) => {
              const value = quantities[p.id] ?? "";
              const refusal = readQuantity(value).error;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{formatCurrency(Number(p.price), p.currency)}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove one ${p.name}`}
                    onClick={() => step(p.id, -1)}
                    disabled={!value}
                    className={`flex items-center justify-center rounded-lg border border-border disabled:opacity-40 ${target}`}
                  >
                    <Minus className="h-4 w-4" aria-hidden />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    aria-label={`Quantity of ${p.name}`}
                    aria-invalid={refusal ? true : undefined}
                    aria-describedby={refusal ? `qs-qty-error-${p.id}` : undefined}
                    placeholder="0"
                    value={value}
                    onChange={(e) => setQuantity(p.id, e.target.value)}
                    className={`kf-input w-16 text-center text-sm ${target}`}
                  />
                  <button
                    type="button"
                    aria-label={`Add one ${p.name}`}
                    onClick={() => step(p.id, 1)}
                    className={`flex items-center justify-center rounded-lg border border-border ${target}`}
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                  </button>
                  {refusal && (
                    <p id={`qs-qty-error-${p.id}`} className="w-full text-xs text-red-500">
                      {refusal}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="qs-method">
        <h2 id="qs-method" className="mb-2 text-sm font-medium">
          Payment
        </h2>
        <div role="radiogroup" aria-labelledby="qs-method" className="grid grid-cols-2 gap-2">
          {METHODS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={method === key}
              onClick={() => {
                if (method !== key) changed();
                setMethod(key);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl border px-3 text-sm ${target} ${
                method === key ? "border-primary bg-primary/10 font-medium" : "border-border"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="qs-customer">
        <h2 id="qs-customer" className="mb-2 text-sm font-medium">
          Customer <span className="font-normal text-muted-foreground">(optional)</span>
        </h2>
        <ContactSelect
          value={contactId}
          onChange={(id) => {
            changed();
            setContactId(id);
          }}
          placeholder="Customer (optional)"
        />
      </section>

      <div className="space-y-2 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">
          {picked.length === 0 ? "Nothing picked yet" : `${picked.reduce((n, l) => n + l.quantity, 0)} item(s)`}
        </p>
        {mixedCurrencies ? (
          <p role="alert" className="text-sm text-red-500">
            These items are priced in different currencies ({[...currencies].join(", ")}). Sell one currency per sale.
          </p>
        ) : (
          <dl data-testid="quick-sale-summary" className="space-y-1 text-sm">
            {taxRate.known ? (
              <>
                <div className="flex items-baseline justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd>{formatCurrency(amounts.subtotal, currency)}</dd>
                </div>
                {taxRate.rate > 0 && (
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted-foreground">Tax ({taxRate.rate}%)</dt>
                    <dd>{formatCurrency(amounts.taxAmount, currency)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between text-base font-semibold">
                  <dt>Total</dt>
                  <dd>{formatCurrency(amounts.total, currency)}</dd>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline justify-between text-base font-semibold">
                  <dt>Subtotal before tax</dt>
                  <dd>{formatCurrency(amounts.subtotal, currency)}</dd>
                </div>
                <p className="text-xs text-muted-foreground">Tax at your business rate is added when the sale is recorded.</p>
              </>
            )}
          </dl>
        )}
        {hiddenQuantityErrors.length > 0 && (
          <p role="alert" className="text-sm text-red-500">
            {hiddenQuantityErrors.map((p) => p.name).join(", ")}{" "}
            {hiddenQuantityErrors.length === 1 ? "has an invalid quantity hidden by your search." : "have invalid quantities hidden by your search."}{" "}
            <button type="button" onClick={() => setSearch("")} className="underline">
              Clear search
            </button>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void complete()}
          disabled={!canComplete}
          className={`flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 ${target}`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Complete sale
        </button>
      </div>
    </div>
  );
}

function Receipt({
  sale,
  businessId,
  businessName: authoritativeBusinessName,
  fallbackCurrency,
  estimatedTotal,
  switchedAway,
  onNewSale,
}: {
  sale: QuickSaleAnswer;
  businessId: string;
  businessName: string | null;
  fallbackCurrency: string;
  estimatedTotal: number | null;
  switchedAway: boolean;
  onNewSale: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/pay/link/${encodeURIComponent(sale.receiptToken)}`;
  const currency = sale.invoice?.currency ?? sale.order.currency ?? fallbackCurrency;
  const total = Number(sale.invoice?.total ?? sale.order.total ?? sale.payment?.amount ?? 0);
  // The server's own figures (what the sale recorded), never the screen's estimate.
  const subtotal = Number(sale.invoice?.subtotal ?? sale.order.subtotal ?? total);
  const tax = Number(sale.invoice?.taxAmount ?? sale.order.taxAmount ?? 0);
  const totalChangedFromEstimate =
    estimatedTotal !== null && Math.round(total * 100) !== Math.round(estimatedTotal * 100);
  // Security N3: never read a cached business belonging to another businessId.
  const cached = getCachedBusiness();
  const businessName = authoritativeBusinessName ?? (cached?.id === businessId ? cached.name : undefined);
  const whatsApp = buildWhatsAppLink({
    text: `Your receipt${businessName ? ` from ${businessName}` : ""}, ${formatCurrency(total, currency)}:`,
    link,
    country: ownBusinessCountry(),
  });

  useEffect(() => {
    if (!qrOpen) return;
    let active = true;
    let handle: { release: () => Promise<void> } | null = null;
    void requestScreenWakeLock().then((wl) => {
      if (!active) {
        void wl?.release();
      } else {
        handle = wl;
      }
    });
    return () => {
      active = false;
      void handle?.release();
    };
  }, [qrOpen]);

  useEffect(() => {
    if (!qrOpen || qr) return;
    let live = true;
    QRCode.toDataURL(link, { width: 220, margin: 2, errorCorrectionLevel: "M" })
      .then((url) => live && setQr(url))
      .catch(() => live && setQr(""));
    return () => {
      live = false;
    };
  }, [qrOpen, qr, link]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div role="status" aria-live="polite" className="rounded-xl border border-border p-4">
        <p className="text-base font-semibold">Sale complete</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Order {sale.order.orderNumber} · {formatCurrency(total, currency)} paid by{" "}
          {sale.payment?.method === "bank_transfer" ? "bank transfer" : "cash"}
        </p>
        {totalChangedFromEstimate && (
          <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
            Total changed before recording (estimated {formatCurrency(estimatedTotal, currency)}; recorded {formatCurrency(total, currency)} at the business&apos;s current tax rate).
          </p>
        )}
        {switchedAway && (
          <p className="mt-2 text-xs text-muted-foreground">
            Your active business switched while this sale was recording. This receipt belongs to the original business.
          </p>
        )}
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex items-baseline justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd>{formatCurrency(subtotal, currency)}</dd>
          </div>
          {tax > 0 && (
            <div className="flex items-baseline justify-between">
              <dt className="text-muted-foreground">Tax</dt>
              <dd>{formatCurrency(tax, currency)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between font-semibold">
            <dt>Total</dt>
            <dd>{formatCurrency(total, currency)}</dd>
          </div>
        </dl>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <a
          href={whatsApp}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center justify-center rounded-xl border border-border px-3 text-sm ${target}`}
        >
          Share receipt on WhatsApp
        </a>
        <button
          type="button"
          onClick={() => setQrOpen((open) => !open)}
          aria-expanded={qrOpen}
          className={`flex items-center justify-center gap-2 rounded-xl border border-border px-3 text-sm ${target}`}
        >
          <QrCode className="h-4 w-4" aria-hidden />
          {qrOpen ? "Hide QR code" : "Show QR code"}
        </button>
        <button type="button" onClick={() => void copy()} className={`rounded-xl border border-border px-3 text-sm ${target}`}>
          {copied ? "Link copied" : "Copy receipt link"}
        </button>
      </div>
      {qrOpen && (
        <div className="flex justify-center">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL drawn here, not an asset to optimise
            <img src={qr} alt="QR code of the receipt link" width={220} height={220} className="rounded-lg bg-white p-2" />
          ) : qr === "" ? (
            <p className="text-sm text-muted-foreground">The QR code could not be drawn. Share the link instead.</p>
          ) : (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Drawing the QR code" />
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onNewSale}
        className={`w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground ${target}`}
      >
        New sale
      </button>
    </div>
  );
}
