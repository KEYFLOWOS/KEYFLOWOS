/**
 * V1-INVOICE-SHARE-DOORS (FU-L-062; JOURNEYS-RED-ROOT-CAUSE-2026-12-02 cluster C7; RND-D-V1-JOURNEYS 3.8), journey E6.
 *
 * The invoice detail page (/app/commerce/invoices/[id]) offered 'Copy payment link' on an issued invoice but no
 * WhatsApp share: WhatsApp was only in the Invoices list, the Sales > Invoices panel and its mobile sheet. Journey E6
 * ('Once issued, WhatsApp and Copy link share /public/invoice/<token>') failed on the page's own doors.
 *
 * The page now offers WhatsApp beside Copy payment link, under the same rule (canShareInvoicePayLink, D-256, D-248),
 * through the same share the list and panel use (useWhatsAppDocumentShare with readWhatsAppShareNumber): the link is
 * the server's token link (the one Copy payment link copies), the chat opens for the WhatsApp number the business saved
 * on the customer, and a phone-only customer gets the one-time confirm step (FU-WA-CONTACT-PHONE, D-153, D-221).
 *
 * Journey E7 (RND-D 3.8, lane both): a PAID invoice offers the customer its receipt link, 'Copy receipt link' and
 * 'Share receipt via WhatsApp' (the same share), on PAID only. The token comes from POST .../receipt-link (the
 * invoice's newest live link, else one made for it; the server refuses every other status), so /public/invoice/<token>
 * opens the receipt. Copy payment link and the pay share stay hidden on PAID (D-256).
 *
 * The page is mounted as the route renders it with its data doors (@/lib/client) stubbed. Cases tagged RED-BEFORE
 * fail on the packet's base (5fb7c68ed); CONTROL cases pass on both.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import type { Invoice } from "@/lib/client";

const getInvoice = vi.hoisted(() => vi.fn());
const createInvoicePaymentLink = vi.hoisted(() => vi.fn());
const createInvoiceReceiptLink = vi.hoisted(() => vi.fn());
const fetchContactDetail = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: "inv_isd" }),
  usePathname: () => "/app/commerce/invoices/inv_isd",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => {} }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workspace")>();
  return {
    ...actual,
    refreshWorkspace: async () => "biz_isd",
    getStoredBusinessId: () => "biz_isd",
    getCachedBusiness: () => ({ id: "biz_isd", name: "Island Events", currency: "TTD", country: "TT" }),
  };
});
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    getInvoice: (...args: unknown[]) => getInvoice(...args),
    getInvoiceTimeline: async () => ({ data: { entries: [] }, error: null }),
    listInvoicePayments: async () => ({ data: { payments: [], paidAmount: 0, remaining: 300, invoiceTotal: 300 }, error: null }),
    createInvoicePaymentLink: (...args: unknown[]) => createInvoicePaymentLink(...args),
    createInvoiceReceiptLink: (...args: unknown[]) => createInvoiceReceiptLink(...args),
    fetchContactDetail: (...args: unknown[]) => fetchContactDetail(...args),
  };
});

import { toast } from "sonner";
import InvoiceDetailPage from "../[id]/page";

const BIZ = "biz_isd";
const INV = "inv_isd";
const TOKEN = "tok_isd_0123456789abcdef";
const RECEIPT_TOKEN = "tok_isd_receipt_0123456789";
const PAYABLE = ["SENT", "OVERDUE", "PARTIALLY_PAID", "PARTIALLY_CREDITED"] as const;
const NON_PAYABLE = ["DRAFT", "PENDING", "PAID", "VOID", "FAILED", "FULLY_CREDITED"] as const;

function invoice(status: string, over: Partial<Invoice> = {}): Invoice {
  return {
    id: INV,
    invoiceNumber: "INV-ISD",
    status,
    total: 300,
    subtotal: 300,
    taxRate: 0,
    taxAmount: 0,
    discountAmount: 0,
    currency: "TTD",
    issueDate: "2026-12-01T10:00:00.000Z",
    dueDate: "2026-12-31T10:00:00.000Z",
    contactId: "ct_rena",
    contact: { firstName: "Rena", lastName: "Ali", email: "rena@example.test" },
    items: [{ id: "it_1", description: "Catering for 40", quantity: 1, unitPrice: 300, total: 300 } as NonNullable<Invoice["items"]>[number]],
    payments: [],
    paidAmount: status === "PAID" ? 300 : 0,
    remaining: status === "PAID" ? 0 : 300,
    ...over,
  };
}

function customer(over: Record<string, unknown> = {}) {
  return { data: { contact: { id: "ct_rena", firstName: "Rena", lastName: "Ali", phone: "+18687550145", whatsappNumber: null, ...over }, events: [], notes: [], tasks: [] }, error: null };
}

async function mountDetail(status: string) {
  getInvoice.mockResolvedValue({ data: invoice(status), error: null });
  render(<InvoiceDetailPage />);
  await waitFor(() => expect(screen.getByText("Payment Summary")).toBeInTheDocument());
}

/** The sidebar's Actions card (the page's always-visible doors). */
function sidebarActions(): HTMLElement {
  return screen.getByRole("heading", { name: "Actions", level: 3 }).parentElement as HTMLElement;
}

/** The pay share (the invoice's pay link); the receipt share is its own door (E7). */
function whatsAppDoors(scope: Pick<typeof screen, "queryAllByRole"> = screen) {
  return scope.queryAllByRole("button", { name: /^share via whatsapp$/i });
}

function receiptDoors(scope: Pick<typeof screen, "queryAllByRole"> = screen) {
  return {
    copy: scope.queryAllByRole("button", { name: /^copy receipt link$/i }),
    whatsApp: scope.queryAllByRole("button", { name: /^share receipt via whatsapp$/i }),
  };
}

let windowOpen: ReturnType<typeof vi.fn>;

beforeEach(() => {
  for (const fn of [getInvoice, createInvoicePaymentLink, createInvoiceReceiptLink, fetchContactDetail]) fn.mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.success).mockReset();
  createInvoicePaymentLink.mockResolvedValue({ data: { id: "pl_1", token: TOKEN, expiresAt: null }, error: null });
  createInvoiceReceiptLink.mockResolvedValue({ data: { token: RECEIPT_TOKEN, expiresAt: null }, error: null });
  fetchContactDetail.mockResolvedValue(customer({ whatsappNumber: "+18687550145" }));
  windowOpen = vi.fn(() => null);
  window.open = windowOpen as unknown as typeof window.open;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("V1-INVOICE-SHARE-DOORS (journey E6): WhatsApp on the invoice page, under the Copy payment link rule", () => {
  it("RED-BEFORE: an issued invoice offers WhatsApp beside Copy payment link, in the sidebar Actions and the More menu", async () => {
    await mountDetail("SENT");
    const sidebar = sidebarActions();
    expect(within(sidebar).getByRole("button", { name: /copy payment link/i })).toBeInTheDocument();
    // RED-BEFORE: none (WhatsApp was only in the list, the panel and its mobile sheet).
    expect(whatsAppDoors(within(sidebar))).toHaveLength(1);
    // The More menu carries both doors too, as it carries Copy payment link.
    expect(whatsAppDoors()).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /copy payment link/i })).toHaveLength(2);
  });

  it("RED-BEFORE: WhatsApp follows canShareInvoicePayLink: on every payable status, and on no other", async () => {
    for (const status of PAYABLE) {
      await mountDetail(status);
      expect(whatsAppDoors(), `${status}: WhatsApp`).toHaveLength(2);
      cleanup();
    }
    for (const status of NON_PAYABLE) {
      await mountDetail(status);
      expect(whatsAppDoors(), `${status}: no WhatsApp`).toHaveLength(0);
      expect(screen.queryAllByRole("button", { name: /copy payment link/i }), `${status}: no Copy payment link (D-256)`).toHaveLength(0);
      // ISD-S3 / ISD-C4: no WhatsApp door of any name (pay or receipt) on a non-payable status but PAID, which has
      // its receipt share (E7).
      if (status !== "PAID") expect(screen.queryAllByRole("button", { name: /whatsapp/i }), `${status}: no WhatsApp door at all`).toHaveLength(0);
      cleanup();
    }
    // Rendering the doors asks the server for nothing: a link is made only when one is pressed.
    expect(createInvoicePaymentLink).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: WhatsApp opens a chat with the customer's saved WhatsApp number and the invoice's token link (the one Copy payment link copies)", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await mountDetail("SENT");
    const sidebar = sidebarActions();

    fireEvent.click(within(sidebar).getByRole("button", { name: /copy payment link/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = new URL(writeText.mock.calls[0]![0] as string);
    expect(copied.pathname).toBe(`/public/invoice/${TOKEN}`);

    fireEvent.click(within(sidebar).getByRole("button", { name: /whatsapp/i }));
    await waitFor(() => expect(windowOpen).toHaveBeenCalledTimes(1));
    const target = new URL(windowOpen.mock.calls[0]![0] as string);
    expect(target.host).toBe("wa.me");
    expect(target.pathname).toBe("/18687550145");
    expect(target.searchParams.get("text")).toContain(`${window.location.origin}/public/invoice/${TOKEN}`);
    expect(target.searchParams.get("text")).toContain("INV-ISD");
    // The same server door as Copy payment link (the server hands the live link out again), and the customer is read by id.
    expect(createInvoicePaymentLink).toHaveBeenNthCalledWith(2, BIZ, INV);
    expect(fetchContactDetail).toHaveBeenCalledWith("ct_rena", BIZ);
  });

  it("RED-BEFORE: a customer with a phone and no WhatsApp number gets the one-time confirm step (FU-WA-CONTACT-PHONE), and nothing opens until the member chooses", async () => {
    fetchContactDetail.mockResolvedValue(customer());
    await mountDetail("SENT");

    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /whatsapp/i }));
    const step = await screen.findByRole("dialog", { name: /whatsapp number/i });
    expect(step).toHaveTextContent("+18687550145");
    expect(within(step).getByRole("button", { name: /^use this as their whatsapp number$/i })).toBeInTheDocument();
    expect(windowOpen).not.toHaveBeenCalled();

    fireEvent.click(within(step).getByRole("button", { name: /share without a number/i }));
    await waitFor(() => expect(windowOpen).toHaveBeenCalledTimes(1));
    const target = new URL(windowOpen.mock.calls[0]![0] as string);
    expect(target.pathname).toBe("/");
    expect(target.searchParams.get("text")).toContain(`/public/invoice/${TOKEN}`);
  });

  it("RED-BEFORE: a link the server will not issue opens no chat and says so", async () => {
    createInvoicePaymentLink.mockResolvedValue({ data: null, error: "A pay link can only be issued for an invoice in SENT, OVERDUE, PARTIALLY_PAID, PARTIALLY_CREDITED; this invoice is PAID" });
    await mountDetail("SENT");

    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /whatsapp/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(windowOpen).not.toHaveBeenCalled();
  });
});

describe("V1-INVOICE-SHARE-DOORS (journey E7): a PAID invoice offers the customer its receipt link", () => {
  it("RED-BEFORE: a PAID invoice offers Copy receipt link and Share receipt via WhatsApp (sidebar and More menu), and no pay door (D-256)", async () => {
    await mountDetail("PAID");
    const sidebar = sidebarActions();
    // RED-BEFORE: no customer link at all on a PAID invoice.
    expect(receiptDoors(within(sidebar)).copy).toHaveLength(1);
    expect(receiptDoors(within(sidebar)).whatsApp).toHaveLength(1);
    expect(receiptDoors().copy).toHaveLength(2);
    expect(receiptDoors().whatsApp).toHaveLength(2);
    // The receipt doors come first in the sidebar, Copy before WhatsApp (journey E7 takes the first match).
    const names = within(sidebar).getAllByRole("button").map((b) => b.textContent?.trim());
    expect(names.indexOf("Copy receipt link")).toBeLessThan(names.indexOf("Share receipt via WhatsApp"));
    expect(screen.queryAllByRole("button", { name: /copy payment link/i })).toHaveLength(0);
    expect(whatsAppDoors()).toHaveLength(0);
    expect(createInvoiceReceiptLink).not.toHaveBeenCalled();
  });

  it("PIN: the receipt doors are on PAID only", async () => {
    for (const status of [...PAYABLE, ...NON_PAYABLE.filter((s) => s !== "PAID")]) {
      await mountDetail(status);
      expect(receiptDoors().copy, `${status}: no Copy receipt link`).toHaveLength(0);
      expect(receiptDoors().whatsApp, `${status}: no Share receipt via WhatsApp`).toHaveLength(0);
      cleanup();
    }
  });

  it("RED-BEFORE: Copy receipt link copies /public/invoice/<token> from the receipt-link route, never the pay-link route", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await mountDetail("PAID");

    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /^copy receipt link$/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]![0]).toBe(`${window.location.origin}/public/invoice/${RECEIPT_TOKEN}`);
    expect(createInvoiceReceiptLink).toHaveBeenCalledWith(BIZ, INV);
    expect(createInvoicePaymentLink).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: Share receipt via WhatsApp opens the chat with the saved number and the receipt link, through the same share", async () => {
    await mountDetail("PAID");

    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /^share receipt via whatsapp$/i }));

    await waitFor(() => expect(windowOpen).toHaveBeenCalledTimes(1));
    const target = new URL(windowOpen.mock.calls[0]![0] as string);
    expect(target.host).toBe("wa.me");
    expect(target.pathname).toBe("/18687550145");
    const text = target.searchParams.get("text") ?? "";
    expect(text).toContain(`${window.location.origin}/public/invoice/${RECEIPT_TOKEN}`);
    expect(text).toMatch(/receipt/i);
    expect(text).toContain("INV-ISD");
    expect(fetchContactDetail).toHaveBeenCalledWith("ct_rena", BIZ);
    expect(createInvoicePaymentLink).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: a receipt link the server refuses copies nothing, opens nothing, and says so", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    createInvoiceReceiptLink.mockResolvedValue({ data: null, error: "A receipt link is only issued for a paid invoice; this invoice is SENT" });
    await mountDetail("PAID");

    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /^copy receipt link$/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    fireEvent.click(within(sidebarActions()).getByRole("button", { name: /^share receipt via whatsapp$/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(writeText).not.toHaveBeenCalled();
    expect(windowOpen).not.toHaveBeenCalled();
  });
});
