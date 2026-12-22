"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { getStoredBusinessId } from "@/lib/workspace";
import { fetchStoreOrders, orderHasMoney, orderMoneyWithheld, type StoreOrder } from "@/lib/api/store";
import { MoneyWithheldNote } from "./money-withheld";
import {
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  Crown,
  Star,
  ShoppingBag,
  UserPlus,
  UserCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";

interface CustomerOrder {
  ref: string;
  date: string;
  /** null when the server withheld the order's money (no revenue read). */
  total: number | null;
  status: string;
  items: string[];
}

interface Customer {
  id: string;
  name: string;
  email: string;
  totalOrders: number;
  /** null when any of the customer's orders came without its money: never a partial sum. */
  totalSpent: number | null;
  lastOrderDate: string;
  isRepeat: boolean;
  orders: CustomerOrder[];
}


/**
 * There is no customer table behind the storefront.
 *
 * MarketplaceOrder carries customerName/customerEmail as plain columns — a
 * guest checkout never creates a Contact — so "customers" here means "the
 * distinct people who have ordered", grouped from the orders themselves. That
 * is what the fabricated DEMO_CUSTOMERS was pretending to be a table of.
 *
 * Grouping key is the email, lowercased. Orders with no email cannot be
 * attributed to a repeat buyer, so each becomes its own single-order entry
 * rather than being merged under a shared blank key — merging them would invent
 * a customer with everyone else's spend.
 */
function groupIntoCustomers(orders: StoreOrder[]): Customer[] {
  const byEmail = new Map<string, Customer>();

  for (const o of orders) {
    const email = (o.customerEmail ?? "").trim().toLowerCase();
    const key = email || `order:${o.id}`;

    const total = orderHasMoney(o) ? o.total : null;
    const entry: CustomerOrder = {
      ref: o.orderNumber,
      date: o.createdAt,
      total,
      status: (o.status ?? "").toLowerCase(),
      items: (o.items ?? []).map((i) => i.name),
    };

    const existing = byEmail.get(key);
    if (existing) {
      existing.totalOrders += 1;
      existing.totalSpent = existing.totalSpent == null || total == null ? null : existing.totalSpent + total;
      existing.orders.push(entry);
      if (o.createdAt > existing.lastOrderDate) existing.lastOrderDate = o.createdAt;
      existing.isRepeat = existing.totalOrders > 1;
      continue;
    }

    byEmail.set(key, {
      id: key,
      name: o.customerName,
      email: o.customerEmail ?? "",
      totalOrders: 1,
      totalSpent: total,
      lastOrderDate: o.createdAt,
      isRepeat: false,
      orders: [entry],
    });
  }

  for (const c of byEmail.values()) {
    c.orders.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  return [...byEmail.values()];
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: React.ElementType; color: string }) {
  return (
    <div className="rounded-xl p-3.5" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
      <div className="flex items-center gap-2 mb-1">
        <Icon className="w-3.5 h-3.5" style={{ color: `hsl(${color})` }} />
        <span className="text-[10px] text-muted-foreground">{label}</span>
      </div>
      <p className="text-lg font-bold">{value}</p>
    </div>
  );
}

export function CustomersPanel() {
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"spent" | "orders" | "recent">("spent");

  const [customers, setCustomers] = useState<Customer[]>([]);
  /**
   * FU-STORE-ORDERS-MONEY-SCOPE (D-100, D-234): the server served the orders without money (a member
   * without revenue read). No spend, no average order value and no ranking by spend are shown then.
   */
  const [moneyWithheld, setMoneyWithheld] = useState(false);
  const [loading, setLoading] = useState(true);

  const businessId = getStoredBusinessId() ?? "";

  const load = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    const { data, error } = await fetchStoreOrders(businessId, { pageSize: 100 });
    if (error) toast.error(error);
    const rows = data?.data ?? [];
    setMoneyWithheld(rows.some(orderMoneyWithheld));
    setCustomers(groupIntoCustomers(rows));
    setLoading(false);
  }, [businessId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets loading false on its early return, before any await
    void load();
  }, [load]);

  const repeatCount = customers.filter((c) => c.isRepeat).length;
  const newCount = customers.length - repeatCount;
  const avgOrderValue = moneyWithheld
    ? null
    : customers.reduce((s, c) => s + (c.totalSpent ?? 0), 0) / Math.max(customers.reduce((s, c) => s + c.totalOrders, 0), 1);
  const effectiveSort = moneyWithheld && sortBy === "spent" ? "recent" : sortBy;

  // FU-L-070 (FU-WEB-MONEY-HONESTY, D-392): compute monthly AOV history from the loaded orders
  // instead of padding with a hardcoded 6-month series.
  const monthlyAovTrend = useMemo(() => {
    if (moneyWithheld) return [];
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const c of customers) {
      for (const o of c.orders) {
        if (o.total == null || !o.date) continue;
        const d = new Date(o.date);
        if (Number.isNaN(d.getTime())) continue;
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
        const prev = buckets.get(key) ?? { sum: 0, count: 0 };
        prev.sum += o.total;
        prev.count += 1;
        buckets.set(key, prev);
      }
    }
    return [...buckets.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([key, { sum, count }]) => {
        const [y, m] = key.split("-").map(Number);
        const label = new Date(Date.UTC(y!, (m ?? 1) - 1, 1)).toLocaleDateString("en-US", {
          month: "short",
          year: "2-digit",
          timeZone: "UTC",
        });
        return { key, label, avg: sum / count };
      });
  }, [customers, moneyWithheld]);

  const filtered = useMemo(() => {
    let result = customers;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q));
    }
    return [...result].sort((a, b) => {
      if (effectiveSort === "spent") return (b.totalSpent ?? 0) - (a.totalSpent ?? 0);
      if (effectiveSort === "orders") return b.totalOrders - a.totalOrders;
      return new Date(b.lastOrderDate).getTime() - new Date(a.lastOrderDate).getTime();
    });
  }, [customers, search, effectiveSort]);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <StatCard label="Total Customers" value={customers.length} icon={Users} color="var(--kf-accent1)" />
        <StatCard label="Repeat Buyers" value={repeatCount} icon={UserCheck} color="var(--kf-success)" />
        <StatCard label="New Customers" value={newCount} icon={UserPlus} color="var(--kf-info)" />
        {avgOrderValue != null && (
          <StatCard label="Avg Order Value" value={`$${avgOrderValue.toFixed(2)}`} icon={ShoppingBag} color="var(--kf-warning)" />
        )}
      </div>

      {moneyWithheld && <MoneyWithheldNote />}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl p-4" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
          <h4 className="text-xs font-semibold mb-3">New vs Returning Ratio</h4>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: "hsl(var(--kf-muted)/0.15)" }}>
              <div className="h-full rounded-full" style={{ width: `${customers.length > 0 ? (repeatCount / customers.length) * 100 : 0}%`, background: "hsl(var(--kf-success))" }} />
            </div>
            <span className="text-[10px] font-medium whitespace-nowrap">
              <span style={{ color: "hsl(var(--kf-success))" }}>{repeatCount} returning</span>
              <span className="text-muted-foreground"> / </span>
              <span style={{ color: "hsl(var(--kf-info))" }}>{newCount} new</span>
            </span>
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">
            {customers.length > 0 ? `${((repeatCount / customers.length) * 100).toFixed(0)}% repeat buyer rate` : "No customer data"}
          </p>
        </div>

        {avgOrderValue != null && (
        <div className="rounded-xl p-4" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
          <h4 className="text-xs font-semibold mb-3">AOV Trend</h4>
          {monthlyAovTrend.length >= 2 ? (
            <>
              <div className="flex items-end gap-px h-12">
                {monthlyAovTrend.map((pt, i) => {
                  const maxVal = Math.max(...monthlyAovTrend.map((p) => p.avg), 1);
                  const isLatest = i === monthlyAovTrend.length - 1;
                  return (
                    <div
                      key={pt.key}
                      className="flex-1 rounded-t-sm"
                      style={{
                        height: `${(pt.avg / maxVal) * 100}%`,
                        background: isLatest ? "hsl(var(--kf-accent1))" : "hsl(var(--kf-accent1)/0.25)",
                      }}
                      title={`${pt.label}: $${pt.avg.toFixed(2)}`}
                    />
                  );
                })}
              </div>
              <div className="flex justify-between mt-1.5">
                <span className="text-[9px] text-muted-foreground">{monthlyAovTrend[0]?.label}</span>
                <span className="text-[9px] text-muted-foreground">{monthlyAovTrend[monthlyAovTrend.length - 1]?.label}</span>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-muted-foreground py-3">
              Monthly AOV trend appears once orders span 2 or more months.
            </p>
          )}
        </div>
        )}
      </div>

      {!moneyWithheld && (
      <div className="rounded-xl p-4" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
        <h4 className="text-xs font-semibold mb-3">Top Customers by Spend</h4>
        <div className="space-y-2">
          {[...customers].sort((a, b) => (b.totalSpent ?? 0) - (a.totalSpent ?? 0)).slice(0, 5).map((c, idx) => {
            const topSpend = customers.reduce((max, cu) => Math.max(max, cu.totalSpent ?? 0), 1);
            const spent = c.totalSpent ?? 0;
            return (
              <div key={c.id} className="flex items-center gap-3">
                <span className="text-[10px] text-muted-foreground w-4 text-right">{idx + 1}</span>
                <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: "hsl(var(--kf-accent1)/0.1)", color: "hsl(var(--kf-accent1))" }}>
                  {c.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium truncate">{c.name}</span>
                    {c.isRepeat && <Star className="w-2.5 h-2.5 flex-shrink-0" style={{ color: "hsl(var(--kf-success))" }} />}
                  </div>
                  <div className="h-1.5 rounded-full mt-1 overflow-hidden" style={{ background: "hsl(var(--kf-muted)/0.12)" }}>
                    <div className="h-full rounded-full" style={{ width: `${(spent / topSpend) * 100}%`, background: "hsl(var(--kf-accent1)/0.6)" }} />
                  </div>
                </div>
                <span className="text-xs font-bold flex-shrink-0">${spent.toFixed(2)}</span>
              </div>
            );
          })}
        </div>
      </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers..."
            aria-label="Search customers"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs bg-transparent min-h-[44px]"
            style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}
          />
        </div>
        <div className="flex items-center gap-1">
          {(moneyWithheld ? (["orders", "recent"] as const) : (["spent", "orders", "recent"] as const)).map((key) => (
            <button
              key={key}
              onClick={() => setSortBy(key)}
              aria-pressed={effectiveSort === key}
              className="px-2.5 py-2 rounded-lg text-[10px] font-medium transition-colors min-h-[36px]"
              style={{
                background: effectiveSort === key ? "hsl(var(--kf-accent1)/0.1)" : "transparent",
                color: effectiveSort === key ? "hsl(var(--kf-accent1))" : "hsl(var(--kf-muted-foreground))",
              }}
            >
              {key === "spent" ? "Top Spenders" : key === "orders" ? "Most Orders" : "Recent"}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {loading ? (
          <div className="rounded-xl p-8 text-center" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
            <p className="text-sm text-muted-foreground">Loading customers…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl p-8 text-center" style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}>
            <Users className="w-8 h-8 mx-auto mb-2 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">No customers found</p>
          </div>
        ) : (
          filtered.map((customer, idx) => {
            const isExpanded = expandedId === customer.id;
            return (
              <motion.div
                key={customer.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                className="rounded-xl overflow-hidden"
                style={{ background: "hsl(var(--kf-card))", border: "1px solid hsl(var(--kf-border)/0.5)" }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                  className="w-full p-3.5 flex items-center gap-3 text-left transition-colors hover:bg-[hsl(var(--kf-muted)/0.06)]"
                >
                  <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold" style={{ background: "hsl(var(--kf-accent1)/0.1)", color: "hsl(var(--kf-accent1))" }}>
                    {customer.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-xs font-bold truncate">{customer.name}</span>
                      {customer.isRepeat && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold" style={{ background: "hsl(var(--kf-success)/0.1)", color: "hsl(var(--kf-success))" }}>
                          <Star className="w-2.5 h-2.5" />Repeat
                        </span>
                      )}
                      {idx === 0 && effectiveSort === "spent" && (
                        <Crown className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-warning))" }} />
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{customer.email}</span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0 mr-2">
                    {customer.totalSpent != null && <p className="text-sm font-bold">${customer.totalSpent.toFixed(2)}</p>}
                    <p className="text-[10px] text-muted-foreground">{customer.totalOrders} order{customer.totalOrders !== 1 ? "s" : ""}</p>
                  </div>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
                </button>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-4 space-y-2" style={{ borderTop: "1px solid hsl(var(--kf-border)/0.2)" }}>
                        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider pt-3">Order History</p>
                        {customer.orders.map((order) => (
                          <div key={order.ref} className="flex items-center justify-between py-2 px-3 rounded-lg" style={{ background: "hsl(var(--kf-muted)/0.06)" }}>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium">{order.ref}</span>
                                <StatusBadge status={order.status} variant="filled" size="sm" />
                              </div>
                              <p className="text-[10px] text-muted-foreground mt-0.5">{order.items.join(", ")}</p>
                            </div>
                            <div className="text-right">
                              {order.total != null && <p className="text-xs font-semibold">${order.total.toFixed(2)}</p>}
                              <p className="text-[10px] text-muted-foreground">{new Date(order.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })
        )}
      </div>
    </motion.div>
  );
}
