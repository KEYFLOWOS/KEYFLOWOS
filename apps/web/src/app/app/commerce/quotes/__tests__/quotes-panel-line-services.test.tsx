/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1): journey B3 on Sales > Quotes > New Quote.
 *
 * The New Quote sheet's line picker was built from products only (form-line-items-section.tsx), so a service could
 * not be quoted (b-catalog.spec.ts:436). Sales > Quotes now reads the business's services and hands the bookable
 * ones (not a product's store listing) to the sheet; a service line is sent as a plain line, with no productId.
 *
 * The panel is mounted with its real hooks; fetch is stubbed at the network edge and fetchLineServices is stubbed. The
 * form modal is reduced to what this test drives: the services it was given, a service choice on the first line,
 * and its submit (the panel's own handlers run).
 *
 *   LPS-05  RED-BEFORE  the sheet is given the bookable services; a quote with a service line sends no productId
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => undefined }));
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: () => "task", markTaskCompleted: () => undefined }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("../../hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({ businessData: null, saveBranding: vi.fn(), savingBranding: false }),
}));

const CONSULT = { id: "svc_consult", name: "Consultation", duration: 60, price: 300, sourceProductId: null };
const LISTING = { id: "svc_listing", name: "Curry powder", duration: 30, price: 18, sourceProductId: "prod_curry" };

const servicesRead = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, fetchLineServices: servicesRead };
});

vi.mock("../../components/billing-form-modal", () => ({
  BillingFormModal: (props: {
    open: boolean;
    services?: Array<{ id: string; name: string }>;
    items: Array<{ id: string }>;
    onSelectProduct: (itemId: string, value: string) => void;
    onSubmit: () => void;
  }) =>
    props.open ? (
      <div>
        <ul aria-label="Services given to the sheet">
          {(props.services ?? []).map((s) => <li key={s.id}>{s.name}</li>)}
        </ul>
        <button onClick={() => props.onSelectProduct(props.items[0]!.id, `service:${CONSULT.id}`)}>Pick the service</button>
        <button onClick={props.onSubmit}>Save quote</button>
      </div>
    ) : null,
}));
vi.mock("../../components/billing-detail-modal", () => ({ BillingDetailModal: () => null }));
vi.mock("../../components/invoice-drive-uploader", () => ({ InvoiceDriveUploader: () => null, buildTemplateData: () => ({}) }));

import QuotesPanel from "../quotes-panel";
import type { Quote } from "@/lib/client";

const BIZ = "biz_lps_q";
const CREATE_PATH = `/commerce/businesses/${BIZ}/quotes`;

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 400 ? "Error" : "OK",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

function installServer() {
  const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ method, path: url.pathname, body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null });
      if (method === "POST" && url.pathname === CREATE_PATH) {
        return jsonResponse(201, { id: "q_lps", quoteNumber: "QT-0001", status: "DRAFT", total: 300, currency: "TTD", items: [] });
      }
      return jsonResponse(200, {});
    }),
  );
  return { creates: () => calls.filter((c) => c.method === "POST" && c.path === CREATE_PATH) };
}

const emptyLine = [{ id: "li_q1", productId: "", description: "", quantity: "1", unitPrice: "" }];

function Panel() {
  const [quotes, setQuotes] = React.useState<Quote[]>([]);
  return (
    <QuotesPanel
      quotes={quotes}
      contacts={[]}
      products={[]}
      businessId={BIZ}
      loading={false}
      gmailStatus={{ connected: false, email: null }}
      setProducts={vi.fn()}
      setQuotes={setQuotes}
      setInvoices={vi.fn()}
      prefillContactId="ct_lps"
      prefillItems={emptyLine}
      prefillToken={1}
    />
  );
}

describe("Sales > Quotes: services on the New Quote sheet (CATALOG-GAPS, journey B3)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("kf_token", "token-lps-q");
    servicesRead.mockReset();
    servicesRead.mockResolvedValue({ data: [CONSULT, LISTING], error: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("LPS-05 RED-BEFORE: the sheet gets the bookable services, and a service line is sent with no productId", async () => {
    const server = installServer();
    render(<Panel />);
    const given = await screen.findByRole("list", { name: "Services given to the sheet" });
    await waitFor(() => expect(given.textContent).toContain(CONSULT.name));
    expect(servicesRead).toHaveBeenCalledWith(BIZ);
    expect(given.textContent, "a product's store listing is the product, not a second item").not.toContain(LISTING.name);

    fireEvent.click(screen.getByRole("button", { name: "Pick the service" }));
    fireEvent.click(screen.getByRole("button", { name: "Save quote" }));
    await waitFor(() => expect(server.creates()).toHaveLength(1));
    const line = (server.creates()[0]!.body!.items as Array<Record<string, unknown>>)[0]!;
    expect(line).toMatchObject({ description: CONSULT.name, quantity: 1, unitPrice: 300 });
    expect(line.productId).toBeUndefined();
    expect(line).not.toHaveProperty("serviceId");
  });
});
