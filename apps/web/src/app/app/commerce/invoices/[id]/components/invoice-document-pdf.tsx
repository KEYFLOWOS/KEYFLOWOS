"use client";

import { visibleVatNumber } from "@/lib/finance/vat-display";
import { Invoice } from "@/lib/client";
import { formatAmount } from "../../../utils/commerce-utils";
import { lastTableEnd } from "@/lib/pdf-table";

export const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  DRAFT: { label: "Draft", color: "text-slate-700", bg: "bg-slate-100" },
  SENT: { label: "Sent", color: "text-amber-700", bg: "bg-amber-50" },
  PAID: { label: "Paid", color: "text-emerald-700", bg: "bg-emerald-50" },
  PARTIALLY_PAID: { label: "Part-paid", color: "text-sky-700", bg: "bg-sky-50" },
  OVERDUE: { label: "Overdue", color: "text-red-700", bg: "bg-red-50" },
  VOID: { label: "Void", color: "text-gray-500", bg: "bg-gray-100" },
};

export function InfoCard({ icon: Icon, label, value, highlight }: { icon: React.ElementType; label: string; value: string; highlight?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-1.5 mb-1"><Icon className="w-3.5 h-3.5 text-muted-foreground/60" /><span className="text-[10px] font-semibold text-muted-foreground uppercase">{label}</span></div>
      <p className={`text-sm font-semibold truncate ${highlight ?? ""}`}>{value}</p>
    </div>
  );
}

export function ActionButton({ icon: Icon, label, onClick, loading, primary }: { icon: React.ElementType; label: string; onClick: () => void; loading?: boolean; primary?: boolean }) {
  return (
    <button onClick={onClick} disabled={loading} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 ${primary ? "bg-[hsl(var(--kf-accent1))]/5 text-[hsl(var(--kf-accent1))] hover:bg-[hsl(var(--kf-accent1))]/10" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
      <Icon className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />{label}
    </button>
  );
}

export function DropdownItem({ icon: Icon, label, onClick, show, loading, destructive }: { icon: React.ElementType; label: string; onClick: () => void; show: boolean; loading?: boolean; destructive?: boolean }) {
  if (!show) return null;
  return (
    <button onClick={onClick} className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs transition-colors ${destructive ? "text-red-600 hover:bg-red-50" : "text-foreground/80 hover:bg-muted"}`}>
      <Icon className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />{label}
    </button>
  );
}

/**
 * SWP-INV-DETAIL (BUG-051): the invoice as this page shows it (its number, status, dates, customer, lines, totals,
 * what was paid and what is still due: the server's figures), one projection for the print sheet and the PDF.
 * VAT-BASICS adds the business's VAT number to it.
 */
export interface InvoiceDocument {
  number: string;
  status: string;
  issueDate: string;
  dueDate: string;
  vatNumber: string | null;
  billTo: { name: string; email: string | null } | null;
  lines: Array<{ description: string; quantity: number; unitPrice: number; total: number }>;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  paid: number;
  balanceDue: number;
  currency: string;
  notes: string | null;
}

export function invoiceDocumentOf(invoice: Invoice, paidAmount: number, remaining: number): InvoiceDocument {
  const lines = (invoice.items ?? []).map((item) => ({
    description: item.description || "Unnamed item",
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    total: Number(item.total ?? Number(item.quantity) * Number(item.unitPrice)),
  }));
  const name = invoice.contact ? `${invoice.contact.firstName ?? ""} ${invoice.contact.lastName ?? ""}`.trim() || invoice.contact.email || "" : "";
  return {
    number: invoice.invoiceNumber ?? invoice.id.slice(0, 8),
    status: STATUS_META[invoice.status]?.label ?? invoice.status,
    issueDate: invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString() : "—",
    dueDate: invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : "—",
    vatNumber: visibleVatNumber(invoice.business?.vatNumber, invoice.taxAmount),
    billTo: invoice.contact ? { name: name || "Unnamed", email: invoice.contact.email ?? null } : null,
    lines,
    subtotal: Number(invoice.subtotal ?? lines.reduce((sum, l) => sum + l.total, 0)),
    taxRate: Number(invoice.taxRate ?? 0),
    taxAmount: Number(invoice.taxAmount ?? 0),
    discountAmount: Number(invoice.discountAmount ?? 0),
    total: Number(invoice.total),
    paid: paidAmount,
    balanceDue: remaining,
    currency: invoice.currency,
    notes: invoice.notes ?? null,
  };
}

/** The totals of an invoice document, in the order the sheet and the PDF list them. */
export function invoiceDocumentTotals(doc: InvoiceDocument): Array<{ label: string; value: string; strong?: boolean }> {
  const rows: Array<{ label: string; value: string; strong?: boolean }> = [{ label: "Subtotal", value: formatAmount(doc.subtotal, doc.currency) }];
  if (doc.taxRate > 0) rows.push({ label: `Tax (${doc.taxRate}%)`, value: formatAmount(doc.taxAmount, doc.currency) });
  if (doc.discountAmount > 0) rows.push({ label: "Discount", value: `-${formatAmount(doc.discountAmount, doc.currency)}` });
  rows.push({ label: "Total", value: formatAmount(doc.total, doc.currency), strong: true });
  rows.push({ label: "Paid", value: formatAmount(doc.paid, doc.currency) });
  rows.push({ label: "Balance due", value: formatAmount(doc.balanceDue, doc.currency), strong: true });
  return rows;
}

/** The printed invoice: placed under <body> while the browser prints (print.css shows it alone). */
export function InvoicePrintSheet({ doc }: { doc: InvoiceDocument }) {
  return (
    <div className="kf-invoice-print" data-invoice-print="">
      <div className="kf-invoice-print__head">
        <div>
          <p className="kf-invoice-print__title">Invoice</p>
          <p className="kf-invoice-print__number">{doc.number}</p>
        </div>
        <dl className="kf-invoice-print__meta">
          <div><dt>Status</dt><dd>{doc.status}</dd></div>
          <div><dt>Issue date</dt><dd>{doc.issueDate}</dd></div>
          <div><dt>Due date</dt><dd>{doc.dueDate}</dd></div>
          {doc.vatNumber && <div><dt>VAT No.</dt><dd>{doc.vatNumber}</dd></div>}
        </dl>
      </div>
      <div className="kf-invoice-print__billto">
        <p className="kf-invoice-print__label">Bill to</p>
        {doc.billTo ? (
          <>
            <p className="kf-invoice-print__strong">{doc.billTo.name}</p>
            {doc.billTo.email && <p>{doc.billTo.email}</p>}
          </>
        ) : <p>No contact assigned</p>}
      </div>
      <table className="kf-invoice-print__lines">
        <thead>
          <tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr>
        </thead>
        <tbody>
          {doc.lines.map((line, idx) => (
            <tr key={idx}>
              <td>{line.description}</td>
              <td>{line.quantity}</td>
              <td>{formatAmount(line.unitPrice, doc.currency)}</td>
              <td>{formatAmount(line.total, doc.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="kf-invoice-print__totals">
        <tbody>
          {invoiceDocumentTotals(doc).map((row) => (
            <tr key={row.label} className={row.strong ? "kf-invoice-print__strong" : undefined}><th>{row.label}</th><td>{row.value}</td></tr>
          ))}
        </tbody>
      </table>
      {doc.notes && (
        <div className="kf-invoice-print__notes">
          <p className="kf-invoice-print__label">Notes</p>
          <p>{doc.notes}</p>
        </div>
      )}
    </div>
  );
}

/** The characters WinAnsiEncoding holds beyond Latin-1 (jspdf writes them as single bytes). */
export const WIN_ANSI_EXTRAS = "\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178";

/**
 * Review MINOR-4: every string written to the PDF. jspdf's standard fonts are WinAnsi; a string holding any other
 * character is written as 2-byte text, which they show as gibberish (fr-FR's U+202F thousands separator made every
 * amount unreadable). Spaces of any width are written as a space, and any other character outside WinAnsi as "?".
 */
export function pdfText(s: string): string {
  return Array.from(s.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000\t]/g, " "), (c) => {
    const code = c.codePointAt(0) ?? 0;
    if (c === "\n" || (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff) || WIN_ANSI_EXTRAS.includes(c)) return c;
    return "?";
  }).join("");
}

/** The invoice document as a one-invoice A4 PDF (jspdf and jspdf-autotable, loaded when asked for). */
export async function invoicePdfBlob(doc: InvoiceDocument): Promise<Blob> {
  const [{ default: JsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const pdf = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  // Review MINOR-4: every string goes through pdfText.
  const text = pdfText;
  const margin = 18;
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const right = pageW - margin;
  let y = 48;
  /** A new page when the next block of this height would run past the bottom margin. */
  const room = (height: number) => { if (y + height > pageH - margin) { pdf.addPage(); y = margin + 6; } };

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(22);
  pdf.text(text("Invoice"), margin, 26);
  pdf.setFontSize(12);
  pdf.text(text(doc.number), margin, 33);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  const meta: Array<[string, string]> = [["Status", doc.status], ["Issue date", doc.issueDate], ["Due date", doc.dueDate]];
  if (doc.vatNumber) meta.push(["VAT No.", doc.vatNumber]);
  meta.forEach(([label, value], i) => {
    pdf.setTextColor(110);
    pdf.text(text(label), right - 60, 22 + i * 6);
    pdf.setTextColor(20);
    pdf.text(text(value), right, 22 + i * 6, { align: "right" });
  });

  pdf.setTextColor(110);
  pdf.text(text("Bill to"), margin, y);
  pdf.setTextColor(20);
  if (doc.billTo) {
    pdf.setFont("helvetica", "bold");
    pdf.text(text(doc.billTo.name), margin, y + 6);
    pdf.setFont("helvetica", "normal");
    if (doc.billTo.email) pdf.text(text(doc.billTo.email), margin, y + 11);
  } else {
    pdf.text(text("No contact assigned"), margin, y + 6);
  }
  y += 20;

  autoTable(pdf, {
    startY: y,
    head: [["Description", "Qty", "Unit price", "Amount"].map(text)],
    body: doc.lines.map((line) => [line.description, String(line.quantity), formatAmount(line.unitPrice, doc.currency), formatAmount(line.total, doc.currency)].map(text)),
    margin: { left: margin, right: margin },
    styles: { fontSize: 10, cellPadding: 2.5, textColor: 20 },
    headStyles: { fillColor: [241, 245, 249], textColor: 60, fontStyle: "bold" },
    columnStyles: { 1: { halign: "right", cellWidth: 18 }, 2: { halign: "right", cellWidth: 36 }, 3: { halign: "right", cellWidth: 36 } },
    theme: "plain",
  });
  y = (lastTableEnd(pdf) ?? y) + 8;

  const totals = invoiceDocumentTotals(doc);
  room(totals.length * 6);
  for (const row of totals) {
    pdf.setFont("helvetica", row.strong ? "bold" : "normal");
    pdf.text(text(row.label), right - 70, y);
    pdf.text(text(row.value), right, y, { align: "right" });
    y += 6;
  }

  if (doc.notes) {
    const noteLines = pdf.splitTextToSize(text(doc.notes), right - margin) as string[];
    y += 6;
    room(6 + noteLines.length * 5);
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(110);
    pdf.text(text("Notes"), margin, y);
    pdf.setTextColor(20);
    pdf.text(noteLines, margin, y + 6);
  }

  return pdf.output("blob");
}
