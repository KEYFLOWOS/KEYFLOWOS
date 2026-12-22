"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { RefreshCcw, ExternalLink, Trash2, AlertCircle, Search, Copy, Plug } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { type PaymentsGatewayId, type PaymentsGatewayStatus, type PaymentsTransaction, type PaymentsLink } from "@/lib/client";

/** "bank_transfer" -> "Bank transfer". */
export function claimMethodLabel(method: string): string {
  const words = (method || "").replace(/[_-]+/g, " ").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Payment";
}

export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function providerBadge(p: string) {
  const colors: Record<string, string> = {
    stripe: "bg-violet-100 text-violet-800",
    paypal: "bg-blue-100 text-blue-800",
    wipay: "bg-emerald-100 text-emerald-800",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${colors[p] ?? "bg-gray-100 text-gray-700"}`}>
      {p}
    </span>
  );
}

export function LinksTab({
  links,
  gateways,
  onRevoke,
}: {
  links: PaymentsLink[];
  gateways: PaymentsGatewayStatus[];
  onRevoke: (link: PaymentsLink) => void;
}) {
  const noSupportedGateway = gateways.length === 0;
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    } catch (__nfErr) { console.warn(`[page] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      toast.error("Could not copy link");
    }
  };
  return (
    <div className="space-y-4">
      {noSupportedGateway && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5" />
            <div>No connected gateway supports payment links. Connect Stripe or PayPal to enable this feature.</div>
          </div>
          <Link href="/app/key-connect" className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-1 text-xs text-amber-800 hover:bg-amber-100">
            <Plug className="h-3 w-3" /> Open Connect
          </Link>
        </div>
      )}
      {gateways.some((g) => g.connected && g.id === "paypal") && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          PayPal one-off links can be created here, but PayPal&apos;s API does not return a list of previously created order links — only links created in this session or those tracked elsewhere will appear above. Manage older links from the PayPal dashboard.
        </div>
      )}
      {links.length === 0 ? (
        <EmptyState
          icon={ExternalLink}
          title="No payment links"
          description="Create a payment link to accept one-off payments without an invoice."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
<table className="min-w-full w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {links.map((l) => (
                <tr key={`${l.provider}-${l.id}`} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-700">{new Date(l.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3">{providerBadge(l.provider)}</td>
                  <td className="px-4 py-3 text-gray-700">{l.description}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatMoney(l.amount, l.currency)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <a href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-violet-600 hover:underline">
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => copyLink(l.url)}
                        className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-violet-700"
                        title="Copy link"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${l.active ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-600"}`}>
                      {l.active ? "Active" : "Revoked"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {l.active && (
                      <button
                        onClick={() => onRevoke(l)}
                        className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" /> Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        </div>
      )}
    </div>
  );
}

export function RefundsTab({ refunds, onIssue }: { refunds: PaymentsTransaction[]; onIssue: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={onIssue}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700"
        >
          <RefreshCcw className="h-4 w-4" /> Issue refund
        </button>
      </div>
      {refunds.length === 0 ? (
        <EmptyState
          icon={RefreshCcw}
          title="No refunds yet"
          description="Use 'Issue refund' to refund a successful charge."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
<table className="min-w-full w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Refund id</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {refunds.map((r) => (
                <tr key={`${r.provider}-${r.id}`}>
                  <td className="px-4 py-3 text-gray-700">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3">{providerBadge(r.provider)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-700">{r.id}</td>
                  <td className="px-4 py-3 text-right font-medium text-rose-600">{formatMoney(r.amount, r.currency)}</td>
                  <td className="px-4 py-3">
                    <span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
</div>
        </div>
      )}
    </div>
  );
}

export function PaymentLinkModal({
  gateways,
  onClose,
  onCreate,
}: {
  gateways: PaymentsGatewayStatus[];
  onClose: () => void;
  onCreate: (body: { gateway: PaymentsGatewayId; amount: number; currency: string; description: string; customerEmail?: string }) => Promise<boolean>;
}) {
  const [gateway, setGateway] = useState<PaymentsGatewayId>(gateways[0]?.id ?? "stripe");
  const [amount, setAmount] = useState("0.00");
  const [currency, setCurrency] = useState("USD");
  const [description, setDescription] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  return (
    <Modal title="New payment link" onClose={onClose}>
      {gateways.length === 0 ? (
        <p className="text-sm text-gray-600">No connected gateway supports payment links.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            await onCreate({
              gateway,
              amount: parseFloat(amount),
              currency,
              description,
              customerEmail: customerEmail || undefined,
            });
            setSubmitting(false);
          }}
          className="space-y-3"
        >
          <Field label="Gateway">
            <select value={gateway} onChange={(e) => setGateway(e.target.value as PaymentsGatewayId)} className="input">
              {gateways.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount">
              <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="input" required />
            </Field>
            <Field label="Currency">
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="input">
                {["USD", "TTD", "EUR", "GBP", "CAD"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description">
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="input" required placeholder="What is this for?" />
          </Field>
          <Field label="Customer email (optional)">
            <input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="input" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700 disabled:opacity-50">
              {submitting ? "Creating…" : "Create link"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function RefundModal({
  transactions,
  gateways,
  onClose,
  onSubmit,
}: {
  transactions: PaymentsTransaction[];
  gateways: PaymentsGatewayStatus[];
  onClose: () => void;
  onSubmit: (body: { gateway: PaymentsGatewayId; chargeId: string; amount?: number; reason?: string }) => Promise<boolean>;
}) {
  const refundable = transactions.filter((t) => gateways.some((g) => g.id === t.provider));
  const [searchTerm, setSearchTerm] = useState("");
  const [chargeId, setChargeId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const matches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return refundable.slice(0, 25);
    return refundable.filter((t) => {
      if (t.id.toLowerCase().includes(q)) return true;
      if (t.customerEmail?.toLowerCase().includes(q)) return true;
      if (t.customerName?.toLowerCase().includes(q)) return true;
      if (String(t.amount).includes(q)) return true;
      if (t.invoiceId?.toLowerCase().includes(q)) return true;
      return false;
    }).slice(0, 25);
  }, [searchTerm, refundable]);

  const selected = refundable.find((t) => t.id === chargeId) ?? null;

  return (
    <Modal title="Issue refund" onClose={onClose}>
      {refundable.length === 0 ? (
        <p className="text-sm text-gray-600">No refundable charges available from connected gateways.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selected) {
              toast.error("Select a charge to refund");
              return;
            }
            setSubmitting(true);
            await onSubmit({
              gateway: selected.provider,
              chargeId: selected.id,
              amount: amount ? parseFloat(amount) : undefined,
              reason: reason || undefined,
            });
            setSubmitting(false);
          }}
          className="space-y-3"
        >
          <Field label="Find a charge to refund (id, email, customer, or amount)">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setChargeId(null); }}
                placeholder="ch_…, jane@acme.com, 49.99…"
                className="input pl-9"
                autoFocus
              />
            </div>
          </Field>
          {!selected && (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
              {matches.length === 0 ? (
                <div className="p-3 text-xs text-gray-500">No matching charges.</div>
              ) : matches.map((t) => (
                <button
                  type="button"
                  key={`${t.provider}-${t.id}`}
                  onClick={() => setChargeId(t.id)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs hover:bg-violet-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {providerBadge(t.provider)}
                      <span className="truncate font-medium text-gray-900">{t.customerName ?? t.customerEmail ?? t.id}</span>
                    </div>
                    <div className="truncate text-[11px] text-gray-500">{t.id} · {new Date(t.createdAt).toLocaleDateString()}</div>
                  </div>
                  <div className="shrink-0 font-semibold">{formatMoney(t.amount, t.currency)}</div>
                </button>
              ))}
            </div>
          )}
          {selected && (
            <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-gray-900">{selected.customerName ?? selected.customerEmail ?? selected.id}</div>
                  <div className="text-[11px] text-gray-600">{selected.provider.toUpperCase()} · {selected.id}</div>
                </div>
                <button type="button" onClick={() => setChargeId(null)} className="text-violet-700 hover:underline">Change</button>
              </div>
            </div>
          )}
          <Field label={`Refund amount (leave blank for full ${selected ? formatMoney(selected.amount, selected.currency) : ""})`}>
            <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="input" />
          </Field>
          <Field label="Reason (optional)">
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" placeholder="Customer request, duplicate, fraud…" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-200 px-3 py-2 text-sm hover:bg-gray-50">Cancel</button>
            <button type="submit" disabled={submitting || !selected} className="rounded-lg bg-rose-600 px-3 py-2 text-sm text-white hover:bg-rose-700 disabled:opacity-50">
              {submitting ? "Refunding…" : "Issue refund"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-700">{label}</span>
      {children}
      <style jsx>{`
        :global(.input) {
          width: 100%;
          border-radius: 0.5rem;
          border: 1px solid #e5e7eb;
          background: white;
          padding: 0.5rem 0.75rem;
          font-size: 0.875rem;
        }
        :global(.input:focus) {
          outline: none;
          border-color: #a78bfa;
        }
      `}</style>
    </label>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-gray-100 py-1.5">
      <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="text-right text-gray-900">{children}</dd>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[var(--kf-z-modal)] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
