import type { VoidDraftCard, VoidLiveQueryRequest } from "@/lib/key-void/void-command-engine";
import { fetchExpenseSummary } from "@/lib/client/expenses-ai-chat";
import { fetchBookings, fetchContacts, fetchInvoices, fetchProducts } from "@/lib/client/crm-contacts";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { formatCurrencyShort, getCurrencySymbol } from "@/lib/currency";
import { ensureWorkspace, getStoredBusinessId, getStoredToken } from "@/lib/workspace";
import type { LyricTurn } from "./void-speech.helpers";

export interface VoidQueryCallbacks {
  onAppendTurn: (turn: LyricTurn) => void;
  onSpeak: (reply: string) => void;
  onPushDraft: (draft: VoidDraftCard) => void;
}

/**
 * Pure async live Postgres query & workspace snapshot runner extracted from `KeyVoidLyricsOS` (Wave 14).
 */
export async function executeVoidLiveQuery(
  query: VoidLiveQueryRequest,
  cb: VoidQueryCallbacks,
): Promise<void> {
  const token = getStoredToken();
  if (!token) {
    const reply = "Sign in once to pull your live Postgres numbers right here with KEY.";
    cb.onAppendTurn({
      id: `k-q-auth-${Date.now()}`,
      role: "key",
      text: reply,
      tier: "code",
      portalLinks: [{ label: "Sign In to KEYFLOWOS", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
      timestamp: Date.now(),
    });
    return;
  }

  const t0 = Date.now();
  try {
    let businessId = getStoredBusinessId();
    if (!businessId) businessId = await ensureWorkspace();
    if (!businessId) throw new Error("No active workspace selected.");

    const bizRes = await getBusinessById(businessId).catch(() => ({ data: null }));
    const workspaceCurrency = (bizRes?.data?.currency || "USD").toUpperCase();
    const currencySymbol = getCurrencySymbol(workspaceCurrency);
    const fmtMoney = (n: number) => formatCurrencyShort(Math.round(n), workspaceCurrency).replace(/\.00$/, "");

    if (query.kind === "mark_invoice_paid_lookup" || query.kind === "overdue_reminder_chain") {
      const [invRes, ctRes] = await Promise.all([
        fetchInvoices(businessId),
        fetchContacts(businessId),
      ]);
      const all = invRes.data ?? [];
      const unpaid = all.filter((inv) => {
        const s = (inv.status ?? "").toUpperCase();
        return s !== "PAID" && s !== "VOID" && s !== "CANCELLED";
      });
      if (unpaid.length === 0) {
        const reply = "Great news — you have zero unpaid invoices right now.";
        cb.onAppendTurn({
          id: `k-q-none-${Date.now()}`,
          role: "key",
          text: reply,
          tier: "postgres",
          engineLabel: "Postgres · live · $0",
          latencyMs: Date.now() - t0,
          portalLinks: [{ label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" }],
          timestamp: Date.now(),
        });
        cb.onSpeak(reply);
        return;
      }

      const contacts = ctRes.data?.contacts ?? [];
      const needle = (query.search ?? "").toLowerCase();
      const chosen =
        (needle
          ? unpaid.find((inv) => {
              const num = (inv.invoiceNumber ?? "").toLowerCase();
              const ct = contacts.find((c) => c.id === inv.contactId);
              const cname = `${ct?.firstName ?? ""} ${ct?.lastName ?? ""} ${ct?.displayName ?? ""}`.toLowerCase();
              return num.includes(needle) || inv.id.toLowerCase().includes(needle) || cname.includes(needle);
            })
          : null) ?? unpaid.sort((a, b) => Number(b.total ?? 0) - Number(a.total ?? 0))[0];

      const ct = contacts.find((c) => c.id === chosen.contactId);
      const clientName =
        `${ct?.firstName ?? ""} ${ct?.lastName ?? ""}`.trim() || ct?.displayName || ct?.email || "Customer";
      const invLabel = chosen.invoiceNumber ? `Invoice #${chosen.invoiceNumber}` : `Invoice ${chosen.id.slice(0, 6)}`;
      const amtNum = query.amount ?? Number(chosen.total ?? 0);

      if (query.kind === "mark_invoice_paid_lookup") {
        const method = query.method
          ? query.method.charAt(0).toUpperCase() + query.method.slice(1).toLowerCase()
          : "Bank Transfer";
        const draft: VoidDraftCard = {
          id: `draft-paid-${chosen.id}-${Date.now()}`,
          kind: "mark_paid",
          title: `Record Payment · ${invLabel}`,
          subtitle: "Interrupt to change method (cash, card, WiPay) or tap Approve to mark paid in Postgres",
          status: "ready",
          fields: [
            { key: "invoice", label: "Invoice", value: invLabel, justUpdated: true },
            { key: "client", label: "Customer", value: clientName, justUpdated: true },
            { key: "amount", label: "Amount", value: fmtMoney(amtNum), justUpdated: true },
            { key: "method", label: "Payment Method", value: method, justUpdated: true },
          ],
          primaryActionLabel: "Approve & Mark Paid",
          portalLink: {
            label: `Open ${invLabel}`,
            href: `/app/commerce/invoices/${encodeURIComponent(chosen.id)}`,
            tone: "amber",
          },
          meta: { invoiceId: chosen.id },
        };
        cb.onPushDraft(draft);
        const reply = `Found ${invLabel} for ${clientName} (${fmtMoney(amtNum)}). Say a different payment method or tap Approve to record payment.`;
        cb.onAppendTurn({
          id: `k-q-mp-${Date.now()}`,
          role: "key",
          text: reply,
          tier: "postgres",
          engineLabel: "Postgres · chained · $0",
          latencyMs: Date.now() - t0,
          portalLinks: [draft.portalLink!],
          timestamp: Date.now(),
        });
        cb.onSpeak(reply);
        return;
      }

      const phone = ct?.phone || "No phone on file (will open WhatsApp picker)";
      const msg = `Hi ${clientName}, just a quick reminder regarding ${invLabel} for ${fmtMoney(amtNum)}. Let me know if you need any details to settle it — thank you!`;
      const draft: VoidDraftCard = {
        id: `draft-wa-${chosen.id}-${Date.now()}`,
        kind: "whatsapp_reminder",
        title: `WhatsApp Reminder · ${clientName}`,
        subtitle: "Chained from Postgres — say 'make it friendlier' or 'make it firmer', or tap Approve to log & open WhatsApp",
        status: "ready",
        fields: [
          { key: "client", label: "Customer", value: clientName, justUpdated: true },
          { key: "invoice", label: "Invoice", value: invLabel, justUpdated: true },
          { key: "amount", label: "Balance", value: fmtMoney(amtNum), justUpdated: true },
          { key: "phone", label: "WhatsApp", value: phone, justUpdated: true },
          { key: "message", label: "Message", value: msg, justUpdated: true },
        ],
        primaryActionLabel: "Approve, Log CRM & Open WhatsApp",
        portalLink: {
          label: `Open ${invLabel}`,
          href: `/app/commerce/invoices/${encodeURIComponent(chosen.id)}`,
          tone: "teal",
        },
        meta: {
          invoiceId: chosen.id,
          contactId: ct?.id ?? "",
          phone: ct?.phone ?? "",
        },
      };
      cb.onPushDraft(draft);
      const reply = `Chained ${invLabel} for ${clientName} (${fmtMoney(amtNum)}) and drafted your WhatsApp reminder. Say 'make it friendlier' or tap Approve to send.`;
      cb.onAppendTurn({
        id: `k-q-wa-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · 2-step chain · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [draft.portalLink!],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "unpaid_invoices") {
      const invRes = await fetchInvoices(businessId);
      const all = invRes.data ?? [];
      const unpaid = all.filter((inv) => {
        const s = (inv.status ?? "").toUpperCase();
        return s !== "PAID" && s !== "VOID" && s !== "CANCELLED";
      });
      const totalDue = unpaid.reduce((sum, inv) => sum + Number(inv.total ?? 0), 0);
      const reply =
        unpaid.length > 0
          ? `You have ${unpaid.length} unpaid invoice${unpaid.length === 1 ? "" : "s"} totaling ${fmtMoney(totalDue)}. Tap Mark Paid or Remind right below.`
          : "You have zero unpaid invoices right now — everything is settled.";
      cb.onAppendTurn({
        id: `k-q-inv-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        liveCard: {
          title: "Unpaid Invoices",
          badge: `${unpaid.length} open`,
          stats: [
            { label: "Outstanding", value: fmtMoney(totalDue), tone: "amber" },
            { label: "Total Invoices", value: String(all.length), tone: "teal" },
          ],
          rows: unpaid.slice(0, 4).map((inv) => {
            const ref = inv.invoiceNumber || inv.id.slice(0, 6);
            return {
              title: inv.invoiceNumber ? `Invoice #${inv.invoiceNumber}` : `Invoice ${inv.id.slice(0, 6)}`,
              subtitle: `${inv.status ?? "OPEN"}${inv.dueDate ? ` · Due ${inv.dueDate.slice(0, 10)}` : ""}`,
              value: fmtMoney(Number(inv.total ?? 0)),
              href: `/app/commerce/invoices/${encodeURIComponent(inv.id)}`,
              runPrompt: `Mark invoice #${ref} paid`,
              runLabel: "Mark Paid",
              secondaryPrompt: `Remind unpaid invoice #${ref} on WhatsApp`,
              secondaryLabel: "Remind",
            };
          }),
        },
        portalLinks: [{ label: "Open All Invoices", href: "/app/commerce/invoices", tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "money_summary") {
      const [invRes, expRes] = await Promise.all([
        fetchInvoices(businessId),
        fetchExpenseSummary(businessId, "30d"),
      ]);
      const all = invRes.data ?? [];
      const paid = all
        .filter((i) => (i.status ?? "").toUpperCase() === "PAID")
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const unpaidRows = all.filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()));
      const unpaid = unpaidRows.reduce((s, i) => s + Number(i.total ?? 0), 0);
      const exp30 = Number(expRes.data?.total ?? 0);
      const reply = `Live pulse: ${fmtMoney(paid)} collected, ${fmtMoney(unpaid)} unpaid, and ${fmtMoney(exp30)} in 30-day expenses.`;
      cb.onAppendTurn({
        id: `k-q-mon-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        cashflowMicroApp: {
          paidTotal: paid,
          unpaidTotal: unpaid,
          expenses30d: exp30,
          unpaidCount: unpaidRows.length,
          currency: currencySymbol,
        },
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "customers") {
      const ctRes = await fetchContacts(businessId, query.search ? { search: query.search } : undefined);
      const contacts = ctRes.data?.contacts ?? [];
      const totalCount =
        ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
          ? (ctRes.data as { total: number }).total
          : contacts.length;
      const reply =
        totalCount > 0
          ? query.search
            ? `Found ${totalCount} contact${totalCount === 1 ? "" : "s"} matching "${query.search}".`
            : `You have ${totalCount} contact${totalCount === 1 ? "" : "s"} in your CRM. Tap Invoice or WhatsApp next to anyone right here.`
          : query.search
            ? `No contacts matched "${query.search}" in your CRM.`
            : "You currently have 0 contacts in your CRM — say 'Add customer Maya Singh' to create your first one right here.";
      cb.onAppendTurn({
        id: `k-q-ct-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        contactDeckMicroApp: {
          totalCount,
          contacts: contacts.slice(0, 5).map((c) => ({
            id: c.id,
            name: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Customer",
            subtitle: c.email || c.phone || c.status || "Contact",
            phone: c.phone ?? undefined,
          })),
        },
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "products") {
      const prodRes = await fetchProducts(businessId);
      const products = prodRes.data ?? [];
      const reply =
        products.length > 0
          ? `You have ${products.length} product${products.length === 1 ? "" : "s"} and service${products.length === 1 ? "" : "s"} in your catalog.`
          : "You currently have 0 products or services in your catalog — open Products & Catalog to add your first offering.";
      cb.onAppendTurn({
        id: `k-q-pr-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        liveCard: {
          title: "Products & Services",
          badge: `${products.length} listed`,
          rows: products.slice(0, 4).map((p) => ({
            title: p.name,
            subtitle: p.category || "Offering",
            value: typeof p.price === "number" ? fmtMoney(p.price) : undefined,
            href: "/app/store?tab=catalog",
          })),
        },
        portalLinks: [{ label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "business_overview") {
      const [ctRes, invRes, expRes, bkRes, prodRes] = await Promise.all([
        fetchContacts(businessId),
        fetchInvoices(businessId),
        fetchExpenseSummary(businessId, "30d"),
        fetchBookings(businessId),
        fetchProducts(businessId),
      ]);
      const contacts = ctRes.data?.contacts ?? [];
      const contactCount =
        ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
          ? (ctRes.data as { total: number }).total
          : contacts.length;
      const invoices = invRes.data ?? [];
      const unpaidCount = invoices.filter(
        (i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()),
      ).length;
      const unpaidTotal = invoices
        .filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()))
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const exp30 = Number(expRes.data?.total ?? 0);
      const bookingCount = (bkRes.data ?? []).length;
      const productCount = (prodRes.data ?? []).length;

      const reply = `Live business pulse: ${contactCount} contact${contactCount === 1 ? "" : "s"}, ${unpaidCount} unpaid invoice${unpaidCount === 1 ? "" : "s"} (${fmtMoney(unpaidTotal)}), ${fmtMoney(exp30)} in 30-day expenses, ${bookingCount} booking${bookingCount === 1 ? "" : "s"}, and ${productCount} product${productCount === 1 ? "" : "s"}.`;
      cb.onAppendTurn({
        id: `k-q-ov-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        liveCard: {
          title: "Live Business Overview",
          badge: "Real-time Postgres",
          stats: [
            { label: "Contacts", value: String(contactCount), tone: "teal" },
            { label: "Unpaid", value: fmtMoney(unpaidTotal), tone: "amber" },
            { label: "30d Expenses", value: fmtMoney(exp30), tone: "amber" },
          ],
        },
        portalLinks: [
          { label: "Open Today", href: "/app/command-center", tone: "amber" },
          { label: "Open Customers", href: "/app/crm/contacts", tone: "teal" },
          { label: "Open Money", href: "/app/money", tone: "amber" },
        ],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (query.kind === "bookings") {
      const bkRes = await fetchBookings(businessId);
      const bookings = bkRes.data ?? [];
      const reply =
        bookings.length > 0
          ? `You have ${bookings.length} booking${bookings.length === 1 ? "" : "s"} in your schedule.`
          : "No bookings on the calendar yet — open Bookings or share your storefront link to accept bookings.";
      cb.onAppendTurn({
        id: `k-q-bk-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · live · $0",
        latencyMs: Date.now() - t0,
        liveCard: {
          title: "Bookings & Schedule",
          badge: `${bookings.length} scheduled`,
          rows: bookings.slice(0, 4).map((b) => ({
            title: b.service?.name || "Appointment",
            subtitle: `${b.status ?? "BOOKED"}${b.startTime ? ` · ${b.startTime.slice(0, 16).replace("T", " ")}` : ""}`,
            href: "/app/bookings",
          })),
        },
        portalLinks: [
          { label: "Open Bookings", href: "/app/bookings", tone: "teal" },
          { label: "Open Calendar", href: "/app/schedule/calendar", tone: "amber" },
        ],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not read workspace data";
    cb.onAppendTurn({
      id: `k-q-err-${Date.now()}`,
      role: "key",
      text: `Couldn’t pull live data yet: ${msg}`,
      tier: "code",
      portalLinks: [{ label: "Open Today", href: "/app/command-center", tone: "amber" }],
      timestamp: Date.now(),
    });
  }
}

export async function fetchVoidWorkspaceSnapshot(): Promise<Record<string, unknown>> {
  const token = getStoredToken();
  if (!token) return { signedIn: false };
  try {
    let businessId = getStoredBusinessId();
    if (!businessId) businessId = await ensureWorkspace();
    if (!businessId) return { signedIn: false };

    const [ctRes, invRes, expRes, bkRes, prodRes] = await Promise.all([
      fetchContacts(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
      fetchExpenseSummary(businessId, "30d").catch(() => ({ data: null })),
      fetchBookings(businessId).catch(() => ({ data: null })),
      fetchProducts(businessId).catch(() => ({ data: null })),
    ]);

    const contacts = ctRes.data?.contacts ?? [];
    const contactCount =
      ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
        ? (ctRes.data as { total: number }).total
        : contacts.length;
    const recentContacts = contacts
      .slice(0, 5)
      .map((c) => `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Contact");

    const invoices = invRes.data ?? [];
    const unpaidList = invoices.filter(
      (i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()),
    );
    const paidTotal = invoices
      .filter((i) => (i.status ?? "").toUpperCase() === "PAID")
      .reduce((s, i) => s + Number(i.total ?? 0), 0);
    const unpaidTotal = unpaidList.reduce((s, i) => s + Number(i.total ?? 0), 0);

    return {
      signedIn: true,
      contactCount,
      recentContacts,
      invoiceCount: invoices.length,
      unpaidInvoiceCount: unpaidList.length,
      unpaidTotal,
      paidTotal,
      expense30dTotal: Number(expRes.data?.total ?? 0),
      bookingCount: (bkRes.data ?? []).length,
      productCount: (prodRes.data ?? []).length,
    };
  } catch {
    return { signedIn: false };
  }
}
