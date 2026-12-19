"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { memberModuleLevelsOf, type ModuleLevels } from "@/lib/nav-config";
import { getStoredBusinessId } from "@/lib/workspace";
import {
  fetchStoreOrders,
  updateStoreOrderStatus,
  refundStoreOrder,
  completeStoreOrderOffline,
  orderHasMoney,
  type StoreOrder,
} from "@/lib/api/store";
import { canCompleteOffline } from "./fulfillment-panel";
import { MoneyWithheldNote } from "./money-withheld";
import { formatCurrency } from "@/lib/currency";
import {
  Search,
  Filter,
  Package,
  Clock,
  CheckCircle2,
  Truck,
  XCircle,
  RotateCcw,
  ChevronRight,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { SideSheet } from "@/components/ui/side-sheet";

type OrderStatus = "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded";

interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  /** null when the server withheld the item's price (no revenue read). */
  total: number | null;
}

interface Order {
  id: string;
  ref: string;
  customerName: string;
  customerEmail: string;
  date: string;
  items: OrderItem[];
  /**
   * FU-STORE-ORDERS-MONEY-SCOPE (D-100, D-234): null, with moneyWithheld set, when the server served
   * the order without its money and payment fields (a member without revenue read).
   */
  total: number | null;
  /**
   * SWP-STORE-OPS-WEB (BUG-105): the currency the order's amounts are stored in (MarketplaceOrder.currency, which
   * checkout stamps from the ordered products' currency), so a stored amount never prints under another code. Absent
   * with the money when it is withheld.
   */
  currency: string | undefined;
  moneyWithheld: boolean;
  status: OrderStatus;
  paymentMethod: string;
  /** The stored values the Complete offline rule reads (G6PUB-RC1-2). */
  apiStatus: string;
  type: string;
  paymentStatus: string;
  rawPaymentMethod: string | null;
  /**
   * MarketplaceOrder keeps no status history — there is no audit table and no
   * status-change log. The panel used to render a full invented timeline
   * ("pending 10:30 → confirmed 10:35 → shipped …"). These are the two
   * timestamps the row actually carries.
   */
  placedAt: string;
  lastUpdatedAt: string;
}

/** The server stores uppercase; this panel renders lowercase. */
const STATUS_TO_API: Record<OrderStatus, string> = {
  pending: "PENDING",
  confirmed: "CONFIRMED",
  processing: "PROCESSING",
  shipped: "SHIPPED",
  delivered: "DELIVERED",
  cancelled: "CANCELLED",
  refunded: "REFUNDED",
};

const KNOWN_STATUSES = new Set<string>(Object.keys(STATUS_TO_API));

/**
 * Anything unrecognised becomes "pending" rather than crashing a lookup —
 * MarketplaceOrder.status defaults to "placed" and is a free string column, so
 * values outside this union genuinely occur.
 */
function statusFromApi(raw: string): OrderStatus {
  const lower = (raw ?? "").toLowerCase();
  if (KNOWN_STATUSES.has(lower)) return lower as OrderStatus;
  if (lower === "placed") return "pending";
  if (lower === "completed") return "delivered";
  return "pending";
}

function fromApi(o: StoreOrder): Order {
  const hasMoney = orderHasMoney(o);
  return {
    id: o.id,
    ref: o.orderNumber,
    customerName: o.customerName,
    customerEmail: o.customerEmail ?? "",
    date: o.createdAt,
    items: (o.items ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      total: hasMoney && typeof i.total === "number" ? i.total : null,
    })),
    total: hasMoney ? o.total : null,
    currency: hasMoney ? o.currency : undefined,
    moneyWithheld: !hasMoney,
    status: statusFromApi(o.status),
    paymentMethod: o.paymentMethod ?? "—",
    apiStatus: o.status ?? "",
    type: o.type ?? "",
    paymentStatus: o.paymentStatus ?? "",
    rawPaymentMethod: o.paymentMethod ?? null,
    placedAt: o.createdAt,
    lastUpdatedAt: o.updatedAt,
  };
}

const STATUS_ICON: Record<OrderStatus, React.ElementType> = {
  pending: Clock,
  confirmed: CheckCircle2,
  processing: Package,
  shipped: Truck,
  delivered: CheckCircle2,
  cancelled: XCircle,
  refunded: RotateCcw,
};

const STATUS_FLOW: OrderStatus[] = ["pending", "confirmed", "processing", "shipped", "delivered"];


const STATUS_FILTERS: { value: OrderStatus | "all"; label: string }[] = [
  { value: "all", label: "All Orders" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "refunded", label: "Refunded" },
];

function OrderDetailSheet({
  order,
  onClose,
  onStatusUpdate,
  onCompleteOffline,
  canUpdateStatus,
  canWriteMoney,
}: {
  order: Order;
  onClose: () => void;
  onStatusUpdate: (orderId: string, newStatus: OrderStatus) => void;
  onCompleteOffline: (orderId: string) => void;
  canUpdateStatus: boolean;
  canWriteMoney: boolean;
}) {
  // A row served without money (no revenue read) or a member without revenue write offers no
  // payment action (FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE, SALES-ORDERS-TAB review N1).
  const offlinePayable = canWriteMoney && !order.moneyWithheld && canCompleteOffline({
    status: order.apiStatus,
    type: order.type,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.rawPaymentMethod,
  });
  const currentIdx = STATUS_FLOW.indexOf(order.status);
  const nextStatus = currentIdx >= 0 && currentIdx < STATUS_FLOW.length - 1 ? STATUS_FLOW[currentIdx + 1] : null;

  return (
    <SideSheet open title={`Order ${order.ref}`} subtitle={order.customerName} onClose={onClose} width="lg">
      <div className="space-y-5 p-1">
        <div className="flex items-center justify-between">
          <StatusBadge status={order.status} variant="filled" size="md" dot />
          <span className="text-xs text-muted-foreground">{new Date(order.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
        </div>

        <div className="rounded-xl p-4 space-y-2" style={{ background: "hsl(var(--kf-muted)/0.08)", border: "1px solid hsl(var(--kf-border)/0.3)" }}>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Customer</h4>
          <p className="text-sm font-medium">{order.customerName}</p>
          <p className="text-xs text-muted-foreground">{order.customerEmail}</p>
          {!order.moneyWithheld && (
            <p className="text-xs text-muted-foreground">Payment: {order.paymentMethod}{order.paymentStatus ? ` · ${order.paymentStatus}` : ""}</p>
          )}
        </div>

        {/*
          Trial-N recheck G6PUB-RC1-2 (V1-33): every unpaid CASH, MANUAL or
          BANK_TRANSFER (CHECKOUT-GETTING-PAID) storefront order in this list
          can be completed offline. The server
          records its invoice, payment and posting, with the signed-in member
          (revenue write) as the recorder.
        */}
        {offlinePayable && (
          <button
            onClick={() => onCompleteOffline(order.id)}
            className="w-full text-sm font-medium px-4 py-2.5 rounded-lg transition-colors min-h-[44px]"
            style={{ background: "hsl(var(--kf-success))", color: "hsl(var(--kf-success-foreground, 0 0% 100%))" }}
          >
            <CheckCircle2 className="w-3.5 h-3.5 inline mr-1.5" />Complete offline
          </button>
        )}

        <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(var(--kf-muted)/0.08)", border: "1px solid hsl(var(--kf-border)/0.3)" }}>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Items</h4>
          <div className="space-y-2">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between text-sm">
                <div>
                  <span className="font-medium">{item.name}</span>
                  <span className="text-muted-foreground ml-1">× {item.quantity}</span>
                </div>
                {item.total != null && <span className="font-semibold">{formatCurrency(item.total, order.currency)}</span>}
              </div>
            ))}
          </div>
          {order.total == null ? (
            <div className="pt-2" style={{ borderTop: "1px solid hsl(var(--kf-border)/0.3)" }}>
              <MoneyWithheldNote />
            </div>
          ) : (
            <div className="pt-2 flex items-center justify-between font-bold text-sm" style={{ borderTop: "1px solid hsl(var(--kf-border)/0.3)" }}>
              <span>Total</span>
              <span>{formatCurrency(order.total, order.currency)}</span>
            </div>
          )}
        </div>

        <div className="rounded-xl p-4 space-y-3" style={{ background: "hsl(var(--kf-muted)/0.08)", border: "1px solid hsl(var(--kf-border)/0.3)" }}>
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Timeline</h4>
          <div className="space-y-2">
            {/*
              A per-status timeline needs a status-change log, and there is no
              such table. Showing placed/last-updated is what the order row can
              actually support; the invented five-step history it replaced was
              indistinguishable from a real one.
            */}
            {[
              { icon: Clock, label: "Placed", at: order.placedAt },
              { icon: STATUS_ICON[order.status], label: order.status, at: order.lastUpdatedAt },
            ].map((entry, idx) => {
              const Icon = entry.icon;
              return (
                <div key={idx} className="flex items-center gap-3">
                  <Icon className="w-4 h-4 flex-shrink-0" style={{ color: "hsl(var(--kf-accent1))" }} />
                  <div className="flex-1">
                    <span className="text-xs font-medium capitalize">{entry.label.replace("_", " ")}</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground">{new Date(entry.at).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                </div>
              );
            })}
          </div>
        </div>

        {canUpdateStatus && nextStatus && order.status !== "cancelled" && order.status !== "refunded" && (
          <div className="flex gap-2">
            <button
              onClick={() => onStatusUpdate(order.id, nextStatus)}
              className="flex-1 text-sm font-medium px-4 py-2.5 rounded-lg transition-colors min-h-[44px]"
              style={{ background: "hsl(var(--kf-accent1))", color: "hsl(var(--kf-accent1-foreground, 0 0% 100%))" }}
            >
              Mark as {nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1)}
            </button>
            {order.status !== "delivered" && (
              <button
                onClick={() => onStatusUpdate(order.id, "cancelled")}
                className="text-sm font-medium px-4 py-2.5 rounded-lg transition-colors min-h-[44px] border"
                style={{ borderColor: "hsl(var(--kf-error)/0.3)", color: "hsl(var(--kf-error))" }}
              >
                Cancel
              </button>
            )}
          </div>
        )}
        {canWriteMoney && !order.moneyWithheld && order.status === "delivered" && (
          <button
            onClick={() => onStatusUpdate(order.id, "refunded")}
            className="w-full text-sm font-medium px-4 py-2.5 rounded-lg transition-colors min-h-[44px] border"
            style={{ borderColor: "hsl(var(--kf-warning)/0.3)", color: "hsl(var(--kf-warning))" }}
          >
            <RotateCcw className="w-3.5 h-3.5 inline mr-1.5" />Issue Refund
          </button>
        )}
      </div>
    </SideSheet>
  );
}

const BUSINESS_CHANGED_EVENT = "kf:business-changed";

export function OrdersPanel() {
  const [businessId, setBusinessId] = useState<string>(() => getStoredBusinessId() ?? "");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [memberLevels, setMemberLevels] = useState<ModuleLevels>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [serverSearch, setServerSearch] = useState<{ q: string; orders: Order[] } | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const activeBizRef = useRef(businessId);
  const loadSeqRef = useRef(0);

  // FU-SOT-STALE-ROWS-ON-SWITCH: follow business switches (same-tab or another browser tab),
  // clear the previous business's rows and open detail sheet immediately, and drop late answers.
  useEffect(() => {
    const syncBusiness = () => {
      const next = getStoredBusinessId() ?? "";
      if (next !== activeBizRef.current) {
        activeBizRef.current = next;
        loadSeqRef.current += 1;
        setBusinessId(next);
        setOrders([]);
        setSelectedOrder(null);
        setServerSearch(null);
        setLoadError(null);
        setMemberLevels(null);
        setLoading(Boolean(next));
      }
    };
    window.addEventListener(BUSINESS_CHANGED_EVENT, syncBusiness);
    window.addEventListener("storage", syncBusiness);
    return () => {
      window.removeEventListener(BUSINESS_CHANGED_EVENT, syncBusiness);
      window.removeEventListener("storage", syncBusiness);
    };
  }, []);

  /**
   * The latest 100 orders; the status and date filters run over them here. A
   * text search asks the server (below), so it reaches every order.
   */
  const load = useCallback(async () => {
    const bid = businessId;
    const seq = ++loadSeqRef.current;
    activeBizRef.current = bid;
    if (!bid) {
      setOrders([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    const { data, error } = await fetchStoreOrders(bid, { pageSize: 100 });
    if (seq !== loadSeqRef.current || activeBizRef.current !== bid) return;
    if (error) {
      toast.error(error);
      setLoadError(error);
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoadError(null);
    setOrders((data?.data ?? []).map(fromApi));
    setLoading(false);
  }, [businessId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() resets state synchronously before awaiting
    void load();
  }, [load]);

  // FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE: read the signed-in member's module levels for this
  // business so write actions are offered only when permitted. Unknown (null) hides nothing
  // and the server enforces on click.
  useEffect(() => {
    if (!businessId) return;
    const bid = businessId;
    let cancelled = false;
    void apiGet(`/identity/businesses/${encodeURIComponent(bid)}/my-access`)
      .then((res) => (res && !res.error ? memberModuleLevelsOf(res.data) : null))
      .catch(() => null)
      .then((levels) => {
        if (cancelled || activeBizRef.current !== bid) return;
        setMemberLevels(levels);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const canUpdateStatus =
    memberLevels === null || memberLevels.storefront === "write" || memberLevels.storefront === "admin";
  const canWriteMoney =
    memberLevels === null || memberLevels.revenue === "write" || memberLevels.revenue === "admin";

  /**
   * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-3): a search asks the server
   * (the orders route's own `search`: customer name, email or order number),
   * so an order outside the latest 100 is found, and an unpaid cash order
   * there can be completed offline. Debounced; the latest answer for the
   * current text wins. Until it answers, the loaded orders are filtered here.
   */
  const query = search.trim();
  useEffect(() => {
    if (!query || !businessId) return;
    const bid = businessId;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchStoreOrders(bid, { search: query, pageSize: 100 })
        .then(({ data, error }) => {
          if (cancelled || activeBizRef.current !== bid) return;
          if (error) {
            toast.error(error);
            return;
          }
          setServerSearch({ q: query, orders: (data?.data ?? []).map(fromApi) });
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, businessId]);
  const serverHits = query && serverSearch?.q === query ? serverSearch.orders : null;

  const filtered = useMemo(() => {
    let result = serverHits ?? orders;
    if (statusFilter !== "all") result = result.filter((o) => o.status === statusFilter);
    if (dateFrom) result = result.filter((o) => o.date >= dateFrom);
    if (dateTo) result = result.filter((o) => o.date <= dateTo + "T23:59:59Z");
    if (query && !serverHits) {
      const q = query.toLowerCase();
      result = result.filter((o) => o.customerName.toLowerCase().includes(q) || o.ref.toLowerCase().includes(q) || o.customerEmail.toLowerCase().includes(q));
    }
    return [...result].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [orders, serverHits, query, statusFilter, dateFrom, dateTo]);

  /** An order the server answered replaces its row in the loaded list and in the search answer. */
  const replaceOrder = useCallback((orderId: string, updated: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    setServerSearch((prev) => (prev ? { ...prev, orders: prev.orders.map((o) => (o.id === orderId ? updated : o)) } : prev));
  }, []);

  const handleStatusUpdate = useCallback(async (orderId: string, newStatus: OrderStatus) => {
    if (!businessId) return;

    // Refund is its own endpoint, not a status write — it also flips
    // paymentStatus and emits store_order.refunded (store-order.service.ts:763).
    // Routing it through the status update would move the label and refund
    // nobody.
    const { data, error } = newStatus === "refunded"
      ? await refundStoreOrder(businessId, orderId)
      : await updateStoreOrderStatus(businessId, orderId, STATUS_TO_API[newStatus]);

    if (error) {
      toast.error(error);
      return;
    }

    const updated = data ? fromApi(data) : null;
    if (!updated) {
      await load();
      return;
    }

    // Render what came back, not what was requested. The server decides the
    // resulting status; assuming it matched the request is how a screen ends up
    // showing a state the database never reached.
    replaceOrder(orderId, updated);
    setSelectedOrder((prev) => (prev && prev.id === orderId ? updated : prev));
    toast.success(`Order ${updated.ref} is now ${updated.status}`);
  }, [businessId, load, replaceOrder]);

  const handleCompleteOffline = useCallback(async (orderId: string) => {
    if (!businessId) return;
    const { data, error } = await completeStoreOrderOffline(businessId, orderId);
    if (error || !data) {
      toast.error(error || "Could not record the payment. Please try again.");
      return;
    }
    // Render the order the server answered (paid, its status kept or CONFIRMED).
    const updated = fromApi(data);
    replaceOrder(orderId, updated);
    setSelectedOrder((prev) => (prev && prev.id === orderId ? updated : prev));
    toast.success(`Payment recorded for ${updated.ref}`);
  }, [businessId, replaceOrder]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders.length };
    for (const o of orders) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [orders]);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search orders..."
            aria-label="Search orders"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-transparent min-h-[44px]"
            style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}
          />
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium min-h-[44px] transition-colors"
          style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}
        >
          <Filter className="w-3.5 h-3.5" />
          Filter
          {statusFilter !== "all" && <span className="w-1.5 h-1.5 rounded-full" style={{ background: "hsl(var(--kf-accent1))" }} />}
        </button>
      </div>

      {showFilters && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setStatusFilter(f.value)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors min-h-[36px]"
                style={{
                  background: statusFilter === f.value ? "hsl(var(--kf-accent1))" : "hsl(var(--kf-muted)/0.1)",
                  color: statusFilter === f.value ? "hsl(var(--kf-accent1-foreground, 0 0% 100%))" : "hsl(var(--kf-foreground)/0.7)",
                }}
              >
                {f.label} {counts[f.value] != null ? `(${counts[f.value]})` : ""}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              <label htmlFor="order-date-from" className="text-[10px] text-muted-foreground">From</label>
              <input id="order-date-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1.5 rounded-lg text-[11px] min-h-[36px]" style={{ background: "hsl(var(--kf-muted)/0.1)", border: "1px solid hsl(var(--kf-border)/0.4)" }} />
            </div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="order-date-to" className="text-[10px] text-muted-foreground">To</label>
              <input id="order-date-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1.5 rounded-lg text-[11px] min-h-[36px]" style={{ background: "hsl(var(--kf-muted)/0.1)", border: "1px solid hsl(var(--kf-border)/0.4)" }} />
            </div>
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(""); setDateTo(""); }} className="text-[10px] font-medium px-2 py-1 rounded-md" style={{ color: "hsl(var(--kf-accent1))" }}>Clear dates</button>
            )}
          </div>
        </motion.div>
      )}

      {orders.some((o) => o.moneyWithheld) && <MoneyWithheldNote />}

      <div className="space-y-2" role={!loading && !loadError && filtered.length > 0 ? "list" : undefined}>
        {loading ? (
          <div className="rounded-xl p-8 text-center" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
            <p className="text-sm text-muted-foreground">Loading orders…</p>
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-xl p-8 text-center space-y-2" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-error)/0.4)" }}>
            <XCircle className="w-8 h-8 mx-auto" style={{ color: "hsl(var(--kf-error))" }} />
            <p className="text-sm font-medium">Could not load orders</p>
            <p className="text-xs text-muted-foreground">{loadError}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium min-h-[36px]"
              style={{ background: "hsl(var(--kf-accent1))", color: "hsl(var(--kf-accent1-foreground, 0 0% 100%))" }}
            >
              Retry
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl p-8 text-center" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
            <Package className="w-8 h-8 mx-auto mb-2 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">No orders found</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Orders will appear here once customers start purchasing</p>
          </div>
        ) : (
          filtered.map((order, idx) => (
            // SALES-ORDERS-TAB (journey G7): each order is one list item, the one block that holds its number,
            // customer, items and total. Inside it, the column that names the order is a span, so no inner block
            // holds the number and the items without the total.
            <div key={order.id} role="listitem">
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
              onClick={() => setSelectedOrder(order)}
              className="w-full rounded-xl p-3.5 flex items-center gap-3 text-left transition-all hover:scale-[1.005] hover:border-[hsl(var(--kf-accent1)_/_0.3)]"
              style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}
            >
              <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--kf-accent1)/0.08)" }}>
                <Package className="w-4 h-4" style={{ color: "hsl(var(--kf-accent1))" }} />
              </span>
              <span className="block flex-1 min-w-0">
                <span className="flex items-center gap-2 mb-0.5">
                  <span className="text-xs font-bold">{order.ref}</span>
                  <StatusBadge status={order.status} variant="filled" size="sm" />
                </span>
                <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span>{order.customerName}</span>
                  <span>·</span>
                  <span>{order.items.length} item{order.items.length !== 1 ? "s" : ""}</span>
                  <span>·</span>
                  <span>{new Date(order.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                </span>
                {/* SALES-ORDERS-TAB (journey G7): the row names what was ordered, not only how many lines. */}
                {order.items.length > 0 && (
                  <span className="block text-[11px] text-muted-foreground truncate">
                    {order.items.map((item) => `${item.name} × ${item.quantity}`).join(", ")}
                  </span>
                )}
              </span>
              {order.total != null && (
                <span className="block text-right flex-shrink-0">
                  <span className="block text-sm font-bold">{formatCurrency(order.total, order.currency)}</span>
                  <span className="block text-[10px] text-muted-foreground">{order.paymentMethod}</span>
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-muted-foreground/30 flex-shrink-0" />
            </motion.button>
            </div>
          ))
        )}
      </div>

      {selectedOrder && (
        <OrderDetailSheet
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onStatusUpdate={handleStatusUpdate}
          onCompleteOffline={handleCompleteOffline}
          canUpdateStatus={canUpdateStatus}
          canWriteMoney={canWriteMoney}
        />
      )}
    </motion.div>
  );
}
