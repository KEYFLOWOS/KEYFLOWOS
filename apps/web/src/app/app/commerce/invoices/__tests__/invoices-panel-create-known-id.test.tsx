/**
 * P297 (found by the console.error check): the invoices panel put a created invoice in front of its list without
 * looking at what the list already held. When the create answers an invoice the list already has (an idempotent replay
 * of a create whose first answer was lost: the server returns the invoice that key made; or a list read that already
 * brought it in), the list held it twice, and React warned "Encountered two children with the same key". The answer
 * now replaces the row it matches, in front of the list.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => {} }));
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: () => "task_p297", markTaskCompleted: vi.fn() }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("../../components/invoice-drive-uploader", () => ({ InvoiceDriveUploader: () => null, buildTemplateData: () => null }));
vi.mock("../../components/tax-summary-panel", () => ({ TaxSummaryPanel: () => null }));
vi.mock("../../components/dunning-rules", () => ({ DunningRulesPanel: () => null }));
vi.mock("../../components/billing-detail-modal", () => ({ BillingDetailModal: () => null }));
vi.mock("../../components/invoice-mobile-actions", () => ({ InvoiceMobileActions: () => null }));

import InvoicesPanel from "../invoices-panel";
import type { Invoice } from "@/lib/client";

const BIZ = "biz_p297_known";
const CREATE_PATH = `/commerce/businesses/${BIZ}/invoices`;

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status >= 200 && status < 300, status, statusText: "OK", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}
const invoice = (id: string, status: string, total: number): Invoice => ({
  id, invoiceNumber: `INV-${id}`, status, total, currency: "TTD", payments: [],
  issueDate: new Date().toISOString(), dueDate: null, contactId: null, contact: null, items: [],
}) as unknown as Invoice;

/** The list the panel holds, as last committed. */
const shown: { current: Invoice[] } = { current: [] };
function Panel({ initial }: { initial: Invoice[] }) {
  const [invoices, setInvoices] = React.useState<Invoice[]>(initial);
  const [products, setProducts] = React.useState<import("@/lib/client").Product[]>([]);
  React.useEffect(() => { shown.current = invoices; });
  const prefillItems = React.useMemo(() => [{ id: "li_1", productId: "", description: "Consultation", quantity: "1", unitPrice: "100" }], []);
  return (
    <InvoicesPanel
      invoices={invoices} contacts={[]} products={products} businessId={BIZ} loading={false}
      setProducts={setProducts} setInvoices={setInvoices} gmailStatus={null} currency="TTD"
      prefillContactId="ct_p297" prefillItems={prefillItems} prefillToken={1}
    />
  );
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "token-p297");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.localStorage.clear(); });

function serve(answer: Invoice) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "POST" && url.pathname === CREATE_PATH) return jsonResponse(201, answer);
    if (method === "GET" && url.pathname.endsWith("/document-templates")) return jsonResponse(200, { templates: [], branding: {} });
    return jsonResponse(200, {});
  }));
}

describe("P297: a created invoice the list already holds is shown once", () => {
  it("the create answers an invoice already in the list: it is in front once, as answered, and the others keep their order", async () => {
    serve(invoice("inv_known", "DRAFT", 112.5));
    render(<Panel initial={[invoice("inv_a", "SENT", 10), invoice("inv_known", "DRAFT", 99), invoice("inv_b", "PAID", 20)]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Create Invoice$/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^(Create Invoice|Saving\.\.\.)$/ })).toBeNull());
    // P297 R3 (census, 1 run in 5 under load): the form can close a commit before the list does; the list is read
    // once it has committed (the same expectation, not a weaker one)
    await waitFor(() => expect(shown.current.map((i) => i.id)).toEqual(["inv_known", "inv_a", "inv_b"]));
    expect(shown.current[0].total, "the row is the create's answer").toBe(112.5);
  });
  it("control: a new invoice goes in front of the list", async () => {
    serve(invoice("inv_new", "DRAFT", 112.5));
    render(<Panel initial={[invoice("inv_a", "SENT", 10)]} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Create Invoice$/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^(Create Invoice|Saving\.\.\.)$/ })).toBeNull());
    await waitFor(() => expect(shown.current.map((i) => i.id)).toEqual(["inv_new", "inv_a"]));
  });
});
