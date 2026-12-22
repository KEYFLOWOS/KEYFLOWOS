/**
 * FU-QES-ZERO-TOTAL-DOWNSTREAM: public quote page (/quote/[token])
 * pins that a 0.00-line quote renders TTD 0.00 cleanly without a redundant
 * Subtotal row and can be accepted end-to-end.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useParams: () => ({ token: "tok_qzt" }) }));
vi.mock("@/app/_lib/PresenceTracker", () => ({ PresenceTracker: () => null }));
vi.mock("@/app/_lib/presence-sdk", () => ({ pickBusinessId: () => null }));

import PublicQuotePage from "../page";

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

const ZERO_QUOTE = {
  id: "q_zero_1",
  quoteNumber: "QT-0000",
  status: "SENT",
  lifecycleStep: "VIEWED",
  currency: "TTD",
  subtotal: 0,
  taxRate: 0,
  taxAmount: 0,
  discountType: null,
  discountValue: null,
  discountAmount: 0,
  total: 0,
  issueDate: "2026-12-01T10:00:00.000Z",
  expiryDate: "2026-12-30T10:00:00.000Z",
  businessId: "biz_qzt",
  contactId: "ct_qzt",
  termsVersion: "tv_qzt",
  createdAt: "2026-12-01T10:00:00.000Z",
  contact: { firstName: "Maya", lastName: "Ali" },
  items: [{ id: "i1", description: "Complimentary consultation", quantity: 1, unitPrice: 0, total: 0 }],
  business: { id: "biz_qzt", name: "Caribbean Hearing Solutions", logoUrl: null, primaryColor: "#F97316" },
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FU-QES-ZERO-TOTAL-DOWNSTREAM: /quote/[token]", () => {
  it("renders TTD 0.00 without redundant Subtotal row and allows customer acceptance", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
      if (url.pathname.endsWith("/commerce/public/quotes/tok_qzt") && (!init?.method || init.method === "GET")) {
        return jsonResponse(200, ZERO_QUOTE);
      }
      if (url.pathname.endsWith("/commerce/public/quotes/tok_qzt/accept") && init?.method === "POST") {
        return jsonResponse(200, { ...ZERO_QUOTE, status: "ACCEPTED", acceptedAt: "2026-12-02T10:00:00.000Z" });
      }
      return jsonResponse(404, { message: "not stubbed" });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PublicQuotePage />);

    expect(await screen.findByTestId("public-quote-total")).toHaveTextContent("TTD 0.00");
    expect(screen.queryByTestId("public-quote-subtotal")).toBeNull();

    const acceptBtn = screen.getByRole("button", { name: /accept quote/i });
    fireEvent.click(acceptBtn);

    expect(await screen.findByText(/you accepted this quote/i)).toBeInTheDocument();
  });
});
