"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Banknote, Landmark, Loader2, Minus, Plus, QrCode, ShoppingBag } from "lucide-react";
import { apiPost } from "@/lib/api";
import { useLegacyModule } from "@/lib/api/legacy-modules";
import { fetchAllProducts, type Product } from "@/lib/client";
import { formatCurrency } from "@/lib/currency";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import { getCachedBusiness, getStoredBusinessId } from "@/lib/workspace";
import { ContactSelect } from "@/components/contacts/contact-select";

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
 */

type Method = "cash" | "bank_transfer";

const METHODS: Array<{ key: Method; label: string; icon: typeof Banknote }> = [
  { key: "cash", label: "Cash", icon: Banknote },
  { key: "bank_transfer", label: "Bank transfer", icon: Landmark },
];

/** A counter sale is of goods: products and packages, not services or deposits. */
const SOLD_AT_COUNTER = new Set(["PRODUCT", "PACKAGE"]);

interface QuickSaleAnswer {
  order: { id: string; orderNumber: string; total?: number | string | null; currency?: string | null };
  invoice?: { total?: number | string | null; currency?: string | null } | null;
  payment?: { amount?: number | string | null; method?: string | null } | null;
  receiptToken: string;
}

function newKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `qs-${crypto.randomUUID()}`;
  return `qs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** A whole quantity from what was typed: empty (or 0, or not a number) drops the item. */
function quantityOf(raw: string): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000) : 0;
}

const target = "min-h-11 min-w-11"; // 44px targets (the repo's standard; WCAG 2.5.8 asks 24px)

export default function QuickSalePage() {
  const store = useLegacyModule("store");
  const allowed = store.known && store.has;

  return (
    <div className="mx-auto w-full max-w-xl px-4 pb-32 pt-4 sm:pt-6">
      <div className="mb-4 flex items-center gap-2">
        <ShoppingBag className="h-5 w-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">Quick sale</h1>
      </div>
      {!store.known ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
        </div>
      ) : !allowed ? (
        <div className="rounded-xl border border-border p-4 text-sm">
          <p>Quick sale is not available for this business.</p>
          <Link href="/app/commerce" className="mt-2 inline-block underline">
            Back to Sales
          </Link>
        </div>
      ) : (
        <QuickSaleForm />
      )}
    </div>
  );
}

function QuickSaleForm() {
  const [businessId] = useState(() => getStoredBusinessId());
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<Method>("cash");
  const [contactId, setContactId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sale, setSale] = useState<QuickSaleAnswer | null>(null);
  const keyRef = useRef<string>(newKey());
  const inFlight = useRef(false);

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

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!products) return [];
    return q ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q)) : products;
  }, [products, search]);

  const picked = useMemo(
    () =>
      (products ?? [])
        .map((p) => ({ product: p, quantity: quantityOf(quantities[p.id] ?? "") }))
        .filter((line) => line.quantity > 0),
    [products, quantities],
  );
  const currency = picked[0]?.product.currency ?? products?.[0]?.currency ?? getCachedBusiness()?.currency ?? "TTD";
  const listTotal = picked.reduce((sum, line) => sum + Math.round(Number(line.product.price) * 100) * line.quantity, 0) / 100;

  /** Any change to the sale is another sale: it gets its own key. */
  const changed = () => {
    keyRef.current = newKey();
    setError(null);
  };

  const setQuantity = (productId: string, value: string) => {
    changed();
    setQuantities((prev) => ({ ...prev, [productId]: value }));
  };
  const step = (productId: string, by: number) => {
    const next = quantityOf(quantities[productId] ?? "") + by;
    setQuantity(productId, next > 0 ? String(next) : "");
  };

  const complete = async () => {
    if (!businessId || inFlight.current || picked.length === 0) return;
    inFlight.current = true;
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
      if (res.error || !res.data?.order || !res.data.receiptToken) {
        setError(res.error || "The sale was not recorded. Try again.");
        return;
      }
      setSale(res.data);
    } catch {
      setError("The sale was not recorded. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const startOver = () => {
    keyRef.current = newKey();
    setSale(null);
    setQuantities({});
    setSearch("");
    setContactId("");
    setMethod("cash");
    setError(null);
  };

  if (sale) return <Receipt sale={sale} fallbackCurrency={currency} onNewSale={startOver} />;

  return (
    <div className="space-y-5">
      <section aria-labelledby="qs-items">
        <h2 id="qs-items" className="mb-2 text-sm font-medium">
          Items
        </h2>
        <input
          type="search"
          aria-label="Find an item"
          placeholder="Find an item"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`kf-input w-full text-sm ${target}`}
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
              return (
                <li key={p.id} className="flex items-center gap-2 px-3 py-2">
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
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-muted-foreground">
            {picked.length === 0 ? "Nothing picked yet" : `${picked.reduce((n, l) => n + l.quantity, 0)} item(s)`}
          </span>
          <span className="text-base font-semibold">{formatCurrency(listTotal, currency)}</span>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void complete()}
          disabled={picked.length === 0 || submitting}
          className={`flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 ${target}`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Complete sale
        </button>
      </div>
    </div>
  );
}

function Receipt({ sale, fallbackCurrency, onNewSale }: { sale: QuickSaleAnswer; fallbackCurrency: string; onNewSale: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/pay/link/${encodeURIComponent(sale.receiptToken)}`;
  const currency = sale.invoice?.currency ?? sale.order.currency ?? fallbackCurrency;
  const total = Number(sale.invoice?.total ?? sale.order.total ?? sale.payment?.amount ?? 0);
  const businessName = getCachedBusiness()?.name;
  const whatsApp = buildWhatsAppLink({
    text: `Your receipt${businessName ? ` from ${businessName}` : ""}, ${formatCurrency(total, currency)}:`,
    link,
    country: ownBusinessCountry(),
  });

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
    } catch {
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
