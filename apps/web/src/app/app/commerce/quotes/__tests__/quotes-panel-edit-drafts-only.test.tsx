/**
 * FU-QUOTE-EDIT-DRAFTS-ONLY (D-409): Edit is offered on unconverted DRAFT quotes
 * only (extending the expiry is handled separately in the detail drawer).
 *
 * The quote list's row overflow menu must:
 *   - offer "Edit" on an unconverted DRAFT quote;
 *   - NOT offer "Edit" on SENT, VIEWED, REJECTED, ACCEPTED, or converted (invoiceId set) quotes;
 *   - still offer "Duplicate" so non-draft quotes can start a new offer.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
);
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/use-return-navigation", () => ({ useReturnNavigation: () => ({ getReturnLabel: () => "Back", navigateBack: vi.fn() }) }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => undefined }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: (task: { id: string }) => task.id, markTaskCompleted: vi.fn() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("../../hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({
    businessData: { name: "Acme Bakery", primaryColor: "#F97316", secondaryColor: "#111111" },
    saveBranding: vi.fn(),
    savingBranding: false,
  }),
}));
vi.mock("../../components/invoice-drive-uploader", () => ({ InvoiceDriveUploader: () => null, buildTemplateData: () => ({}) }));
vi.mock("@/components/contacts", () => ({
  ContactSelect: ({ value }: { value: string }) => <output aria-label="Client">{value}</output>,
}));

import QuotesPanel from "../quotes-panel";
import type { Quote, Invoice, Product } from "@/lib/client";

const BIZ = "biz_qdo";

function makeQuote(id: string, status: string, invoiceId: string | null = null): Quote {
  return {
    id,
    businessId: BIZ,
    quoteNumber: `QUO-${id.toUpperCase()}`,
    status,
    total: 250,
    subtotal: 250,
    taxRate: 0,
    taxAmount: 0,
    discountType: "PERCENT",
    discountValue: 0,
    currency: "TTD",
    issueDate: "2026-12-01T00:00:00.000Z",
    expiryDate: "2026-12-31T00:00:00.000Z",
    notes: null,
    contactId: "ct_qdo_1",
    contact: { id: "ct_qdo_1", firstName: "Maya", lastName: "Patel", email: "maya@example.com", phone: null },
    invoiceId,
    items: [{ id: "qi_1", description: "Consultation", quantity: 1, unitPrice: 250, total: 250, productId: null }],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as Quote;
}

function Holder({ initial }: { initial: Quote[] }) {
  const [quotes, setQuotes] = useState<Quote[]>(initial);
  const [, setInvoices] = useState<Invoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  return (
    <QuotesPanel
      quotes={quotes}
      setQuotes={setQuotes}
      setInvoices={setInvoices}
      contacts={[]}
      products={products}
      setProducts={setProducts}
      businessId={BIZ}
      currency="TTD"
      loading={false}
      gmailStatus={null}
    />
  );
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-qdo");
  window.history.replaceState({}, "", "/app/commerce");
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("FU-QUOTE-EDIT-DRAFTS-ONLY: row overflow menu offers Edit on unconverted DRAFT quotes only", () => {
  it("offers Edit on an unconverted DRAFT quote", () => {
    render(<Holder initial={[makeQuote("draft1", "DRAFT", null)]} />);
    fireEvent.click(screen.getAllByLabelText("More actions")[0]!);
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.getByText("Duplicate")).toBeTruthy();
  });

  it.each([
    ["SENT", null],
    ["VIEWED", null],
    ["REJECTED", null],
    ["ACCEPTED", null],
    ["DRAFT", "inv_converted_1"],
  ] as const)("does not offer Edit in row menu for status=%s invoiceId=%s (keeps Duplicate)", (status, invoiceId) => {
    render(<Holder initial={[makeQuote(`q_${status}`, status, invoiceId)]} />);
    fireEvent.click(screen.getAllByLabelText("More actions")[0]!);
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.getByText("Duplicate")).toBeTruthy();
  });
});
