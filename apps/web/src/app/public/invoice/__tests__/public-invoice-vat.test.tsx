/**
 * VAT-BASICS, web half (V1-66; owner ruling D-165 'vat': a VAT number that prints on invoices, receipts and PDFs when
 * tax is charged; journey E step E4).
 *
 * The server half is on main: the owner-only profile PATCH takes `vatNumber` (trimmed, "" or null clears it), and
 * every customer-facing projection carries `business.vatNumber` only when the document charges tax
 * (`visibleVatNumber`, commerce/invoice-email.types.ts): the public invoice view, its receipt and the public quote
 * view. The operator's invoice read serves the business's stored number whatever the invoice charges, so the
 * owner's page applies the same rule itself: shown, printed and written to the PDF only when tax was charged.
 *
 * Mounted on the real pages and the real api client; only `fetch`, the Next router hooks and (for the owner's page)
 * the invoice reads are stubbed.
 *
 *   VAT-W01  RED-BEFORE  the customer's invoice page shows the VAT number its taxed payload carries
 *   VAT-W02  control     an untaxed payload carries no number and the page shows none
 *   VAT-W03  RED-BEFORE  the receipt of a paid taxed invoice shows it
 *   VAT-W04  RED-BEFORE  the customer's quote page shows it for a taxed quote; none for an untaxed one
 *   VAT-W05  RED-BEFORE  Business profile has a labelled VAT registration number field holding the stored number
 *   VAT-W06  RED-BEFORE  saving an edited number sends it trimmed; clearing it sends null; an untouched field is not sent
 *   VAT-W07  RED-BEFORE  the owner's taxed invoice page, its print sheet and its PDF carry the number
 *   VAT-W08  control     the owner's untaxed invoice page, print sheet and PDF carry none, though the business has one
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import type { Invoice } from "@/lib/client";

const VAT = "VAT-TT-12345";
const TOKEN = "Vt8kQ2xLr5mN0cZp4wHy7sJd3aUe9fBg";
const QUOTE_TOKEN = "tok_vat_quote";

const route = vi.hoisted(() => ({ token: "", id: "inv_vat" }));
const getInvoice = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }));

vi.mock("sonner", () => ({ toast, Toaster: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ token: route.token, id: route.id }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/app/_lib/PresenceTracker", () => ({ PresenceTracker: () => null }));
vi.mock("@/app/_lib/presence-sdk", () => ({ pickBusinessId: () => null }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => {} }));
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: () => "task_vat", markTaskCompleted: vi.fn() }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace")>();
  return {
    ...actual,
    refreshWorkspace: async () => "biz_vat",
    getStoredBusinessId: () => "biz_vat",
    getCachedBusiness: () => ({ id: "biz_vat", name: "Harbour Studio", currency: "TTD", country: "TT" }),
  };
});
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    getInvoice: (...args: unknown[]) => getInvoice(...args),
    getInvoiceTimeline: async () => ({ data: { entries: [] }, error: null }),
    listInvoicePayments: async () => ({ data: [], error: null }),
    fetchContacts: async () => ({ data: { contacts: [] }, error: null }),
    fetchProducts: async () => ({ data: [], error: null }),
    getGmailStatus: async () => ({ data: { connected: false, email: null }, error: null }),
  };
});

import PublicInvoicePage from "../[token]/page";
import PublicQuotePage from "../../../quote/[token]/page";
import MyBusinessSection from "../../../app/profile/components/my-business-section";
import InvoiceDetailPage from "../../../app/commerce/invoices/[id]/page";

type Sent = { method: string; path: string; body: Record<string, unknown> | null };

/** fetch answering each path from `routes` (a 404 otherwise); records every request. */
function serve(routes: Record<string, unknown>): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      sent.push({
        method: (init?.method ?? "GET").toUpperCase(),
        path: pathname,
        body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null,
      });
      const hit = Object.keys(routes).find((p) => pathname.endsWith(p));
      const status = hit ? 200 : 404;
      return new Response(JSON.stringify(hit ? routes[hit] : { message: "Not Found" }), {
        status,
        statusText: status === 200 ? "OK" : "Not Found",
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return sent;
}

const BUSINESS = { name: "Harbour Studio", logoUrl: null, primaryColor: "#F97316", email: "hello@harbour.example", phone: null };

/** The public token view as the server serves it: `vatNumber` present only on a taxed invoice. */
function tokenView(taxed: boolean, status = "SENT") {
  return {
    ok: true,
    token: TOKEN,
    invoice: {
      id: "inv_pub",
      invoiceNumber: taxed ? "INV-TAXED" : "INV-PLAIN",
      status,
      total: taxed ? 1125 : 1000,
      currency: "TTD",
      issueDate: "2026-11-20T00:00:00.000Z",
      dueDate: "2026-12-20T00:00:00.000Z",
      notes: null,
      items: [{ description: "Studio hire", quantity: 1, unitPrice: 1000, total: 1000 }],
      contact: { firstName: "Ada", lastName: "Customer" },
      business: taxed ? { ...BUSINESS, vatNumber: VAT } : { ...BUSINESS },
    },
    balance: status === "PAID" ? { amountPaid: taxed ? 1125 : 1000, amountDue: 0, paidAt: "2026-11-25T00:00:00.000Z" } : { amountPaid: 0, amountDue: taxed ? 1125 : 1000, paidAt: null },
    totals: { subtotal: 1000, taxRate: taxed ? 12.5 : 0, taxAmount: taxed ? 125 : 0, discountAmount: 0, total: taxed ? 1125 : 1000, currency: "TTD" },
  };
}

const bodyText = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

beforeEach(() => {
  window.localStorage.clear();
  getInvoice.mockReset();
  for (const fn of [toast, toast.success, toast.error, toast.info, toast.warning, toast.message]) fn.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VAT-BASICS: the customer's invoice page and receipt", () => {
  it("VAT-W01 RED-BEFORE: a taxed invoice's page shows the business's VAT registration number", async () => {
    route.token = TOKEN;
    serve({ [`/commerce/public/invoice-link/${TOKEN}`]: tokenView(true) });
    render(<PublicInvoicePage />);
    const vat = await screen.findByTestId("public-invoice-vat-number");
    expect(vat).toHaveTextContent(VAT);
    expect(vat).toHaveTextContent(/VAT registration number/i);
  });

  it("VAT-W02 control: an untaxed invoice's payload carries no number and the page shows none", async () => {
    route.token = TOKEN;
    serve({ [`/commerce/public/invoice-link/${TOKEN}`]: tokenView(false) });
    render(<PublicInvoicePage />);
    expect(await screen.findByText("#INV-PLAIN")).toBeInTheDocument();
    expect(screen.queryByTestId("public-invoice-vat-number")).toBeNull();
    expect(bodyText()).not.toMatch(/VAT registration/i);
  });

  it("VAT-W03 RED-BEFORE: the receipt of a paid taxed invoice shows the number the receipt carries", async () => {
    route.token = TOKEN;
    serve({
      [`/commerce/public/invoice-link/${TOKEN}`]: tokenView(true, "PAID"),
      [`/commerce/public/invoice-link/${TOKEN}/receipt`]: {
        invoiceNumber: "INV-TAXED", status: "PAID", currency: "TTD", total: 1125, amountPaid: 1125, amountDue: 0,
        paidAt: "2026-11-25T00:00:00.000Z", issuedAt: "2026-11-20T00:00:00.000Z",
        business: { ...BUSINESS, vatNumber: VAT },
      },
    });
    render(<PublicInvoicePage />);
    fireEvent.click(await screen.findByTestId("public-invoice-receipt-button"));
    const receipt = await screen.findByTestId("public-receipt");
    expect(await screen.findByTestId("public-receipt-vat-number")).toHaveTextContent(VAT);
    expect(receipt).toContainElement(screen.getByTestId("public-receipt-vat-number"));
  });

  it("VAT-W03b control: a receipt without a number shows no VAT line", async () => {
    route.token = TOKEN;
    serve({
      [`/commerce/public/invoice-link/${TOKEN}`]: tokenView(false, "PAID"),
      [`/commerce/public/invoice-link/${TOKEN}/receipt`]: {
        invoiceNumber: "INV-PLAIN", status: "PAID", currency: "TTD", total: 1000, amountPaid: 1000, amountDue: 0,
        paidAt: "2026-11-25T00:00:00.000Z", business: { ...BUSINESS },
      },
    });
    render(<PublicInvoicePage />);
    fireEvent.click(await screen.findByTestId("public-invoice-receipt-button"));
    await screen.findByTestId("public-receipt");
    expect(screen.queryByTestId("public-receipt-vat-number")).toBeNull();
    expect(bodyText()).not.toMatch(/VAT registration/i);
  });
});

describe("VAT-BASICS: the customer's quote page", () => {
  function quote(taxed: boolean) {
    return {
      id: "q_vat", quoteNumber: taxed ? "QT-TAXED" : "QT-PLAIN", status: "SENT", lifecycleStep: "SENT", currency: "TTD",
      subtotal: 1000, taxRate: taxed ? 12.5 : 0, taxAmount: taxed ? 125 : 0, discountAmount: 0, total: taxed ? 1125 : 1000,
      issueDate: "2026-11-20T10:00:00.000Z", expiryDate: "2099-12-20T10:00:00.000Z", businessId: "biz_vat", termsVersion: "tv_vat",
      createdAt: "2026-11-20T10:00:00.000Z", contact: { firstName: "Ada", lastName: "Customer" },
      items: [{ id: "i1", description: "Studio hire", quantity: 1, unitPrice: 1000, total: 1000 }],
      business: taxed ? { id: "biz_vat", name: "Harbour Studio", logoUrl: null, primaryColor: null, vatNumber: VAT } : { id: "biz_vat", name: "Harbour Studio", logoUrl: null, primaryColor: null },
    };
  }

  it("VAT-W04 RED-BEFORE: a taxed quote shows the number; an untaxed one shows none", async () => {
    route.token = QUOTE_TOKEN;
    serve({ [`/commerce/public/quotes/${QUOTE_TOKEN}`]: quote(true) });
    render(<PublicQuotePage />);
    expect(await screen.findByTestId("public-quote-vat-number")).toHaveTextContent(VAT);
    cleanup();
    vi.unstubAllGlobals();

    serve({ [`/commerce/public/quotes/${QUOTE_TOKEN}`]: quote(false) });
    render(<PublicQuotePage />);
    expect(await screen.findByText(/QT-PLAIN/)).toBeInTheDocument();
    expect(screen.queryByTestId("public-quote-vat-number")).toBeNull();
    expect(bodyText()).not.toMatch(/VAT registration/i);
  });
});

describe("VAT-BASICS: Business profile's VAT registration number (owner-only PATCH)", () => {
  const BIZ = "biz_vat";
  const PATCH_PATH = `/identity/businesses/${BIZ}`;

  function mount(vatNumber: string | null) {
    const onStatus = vi.fn();
    render(
      <MyBusinessSection
        businessId={BIZ}
        businessData={{ name: "Harbour Studio", tagline: "Sound rooms", description: "A studio.", teamSize: "solo", businessHours: null, vatNumber }}
        businessLoading={false}
        onStatus={onStatus}
      />,
    );
    return { onStatus };
  }

  const field = () => screen.getByLabelText(/vat (registration )?number/i) as HTMLInputElement;
  const patches = (sent: Sent[]) => sent.filter((s) => s.method === "PATCH" && s.path.endsWith(PATCH_PATH));

  it("VAT-W05 RED-BEFORE: the form has a labelled VAT registration number field, open on arrival, holding the stored number", async () => {
    serve({});
    mount(VAT);
    await waitFor(() => expect(field().value).toBe(VAT));
    // It sits in Business Identity, the section open on arrival.
    expect(field()).toBeVisible();
  });

  it("VAT-W06 RED-BEFORE: an edited number is saved trimmed; a cleared one is saved as null; an untouched one is not sent", async () => {
    const sent = serve({ [PATCH_PATH]: { id: BIZ } });
    const { onStatus } = mount(null);
    await waitFor(() => expect(field().value).toBe(""));

    fireEvent.change(field(), { target: { value: `  ${VAT}  ` } });
    fireEvent.click(screen.getByRole("button", { name: /save business info/i }));
    await waitFor(() => expect(patches(sent)).toHaveLength(1));
    expect(patches(sent)[0]!.body?.vatNumber).toBe(VAT);
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith({ type: "success", message: "Business info updated" }));

    // Saved: the next save without touching it sends no vatNumber.
    fireEvent.change(screen.getByPlaceholderText("A short tagline for your business"), { target: { value: "Sound rooms, by the hour" } });
    fireEvent.click(screen.getByRole("button", { name: /save business info/i }));
    await waitFor(() => expect(patches(sent)).toHaveLength(2));
    expect("vatNumber" in (patches(sent)[1]!.body ?? {})).toBe(false);

    fireEvent.change(field(), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /save business info/i }));
    await waitFor(() => expect(patches(sent)).toHaveLength(3));
    expect(patches(sent)[2]!.body).toHaveProperty("vatNumber", null);
  });
});

describe("VAT-BASICS: the owner's invoice page, print sheet and PDF", () => {
  function ownerInvoice(taxed: boolean): Invoice {
    return {
      id: "inv_vat",
      invoiceNumber: taxed ? "INV-OWN-TAXED" : "INV-OWN-PLAIN",
      status: "SENT",
      subtotal: 1000,
      taxRate: taxed ? 12.5 : 0,
      taxAmount: taxed ? 125 : 0,
      discountAmount: 0,
      total: taxed ? 1125 : 1000,
      currency: "TTD",
      notes: null,
      issueDate: "2026-11-20T10:00:00.000Z",
      dueDate: "2026-12-20T10:00:00.000Z",
      contactId: "ct_vat",
      contact: { firstName: "Ada", lastName: "Customer", email: "ada@example.test" },
      items: [{ id: "it_1", description: "Studio hire", quantity: 1, unitPrice: 1000, total: 1000 } as NonNullable<Invoice["items"]>[number]],
      payments: [],
      paidAmount: 0,
      remaining: taxed ? 1125 : 1000,
      // The operator read serves the business's stored number whatever the invoice charges.
      business: { id: "biz_vat", name: "Harbour Studio", vatNumber: VAT },
    } as Invoice;
  }

  async function mountOwner(taxed: boolean) {
    route.id = "inv_vat";
    serve({});
    getInvoice.mockResolvedValue({ data: ownerInvoice(taxed), error: null });
    render(<InvoiceDetailPage />);
    await waitFor(() => expect(screen.getByText("Payment Summary")).toBeInTheDocument());
  }

  function latin1(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(Array.from(new Uint8Array(reader.result as ArrayBuffer), (b) => String.fromCharCode(b)).join(""));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
  }

  async function downloadedPdf(): Promise<string> {
    const blobs: Blob[] = [];
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:invoice-vat"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      fireEvent.click(screen.getAllByRole("button", { name: /download pdf/i })[0]!);
      await waitFor(() => expect(blobs).toHaveLength(1), { timeout: 10_000 });
    } finally {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    }
    return latin1(blobs[0]!);
  }

  function printedSheet(): string {
    act(() => { window.dispatchEvent(new Event("beforeprint")); });
    const sheet = document.querySelector("[data-invoice-print]")?.textContent ?? "";
    act(() => { window.dispatchEvent(new Event("afterprint")); });
    return sheet;
  }

  it("VAT-W07 RED-BEFORE: a taxed invoice shows the number on the page, the print sheet and the PDF", async () => {
    await mountOwner(true);
    expect(screen.getByTestId("invoice-vat-number")).toHaveTextContent(VAT);
    expect(printedSheet()).toContain(VAT);
    const bytes = await downloadedPdf();
    expect(bytes).toContain(VAT);
    expect(bytes).toContain("VAT registration number");
  }, 20_000);

  it("VAT-W08 control: an untaxed invoice shows no number anywhere, though the business has one", async () => {
    await mountOwner(false);
    expect(screen.queryByTestId("invoice-vat-number")).toBeNull();
    expect(bodyText()).not.toContain(VAT);
    expect(printedSheet()).not.toContain(VAT);
    const bytes = await downloadedPdf();
    expect(bytes).toContain("INV-OWN-PLAIN");
    expect(bytes).not.toContain(VAT);
  }, 20_000);
});
