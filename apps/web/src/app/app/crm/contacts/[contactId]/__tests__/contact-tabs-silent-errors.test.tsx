/**
 * FU-WEB-CONTACT-TAB-SILENT-ERRORS (RND-E2E-SETTLE-READINESS):
 * Every contact detail tab must surface a failed read via failure-kit `readState`
 * (`role="alert"` + Retry when retryable, no Retry on a 403 module-scope denial)
 * instead of swallowing the error and rendering an empty state that looks loaded.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

const fetchBookings = vi.fn();
const fetchContactRevenueSummary = vi.fn();
const fetchContactNotes = vi.fn();
const fetchContactInsightSnapshot = vi.fn();
const fetchContactMomentum = vi.fn();
const fetchContactHealthMetrics = vi.fn();
const fetchContactDetail = vi.fn();
const apiGet = vi.fn();

const mockRouter = { push: vi.fn() };
const mockComposer = { open: vi.fn() };

vi.mock("next/navigation", () => ({
  useParams: () => ({ contactId: "c_1" }),
  useRouter: () => mockRouter,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => "biz_1" }));
vi.mock("@/lib/whatsapp", () => ({
  buildWhatsAppLink: vi.fn(),
  getContactPhone: () => null,
  ownBusinessCountry: () => "TT",
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => mockComposer }));
vi.mock("@/lib/api", () => ({ apiGet: (...a: unknown[]) => apiGet(...a) }));
vi.mock("@/lib/client", () => ({
  fetchBookings: (...a: unknown[]) => fetchBookings(...a),
  fetchContactRevenueSummary: (...a: unknown[]) => fetchContactRevenueSummary(...a),
  fetchContactNotes: (...a: unknown[]) => fetchContactNotes(...a),
  addContactNote: vi.fn(),
  deleteContactNote: vi.fn(),
  updateContactNote: vi.fn(),
  fetchContactInsightSnapshot: (...a: unknown[]) => fetchContactInsightSnapshot(...a),
  fetchContactMomentum: (...a: unknown[]) => fetchContactMomentum(...a),
  fetchContactHealthMetrics: (...a: unknown[]) => fetchContactHealthMetrics(...a),
  fetchContactDetail: (...a: unknown[]) => fetchContactDetail(...a),
  addContactTask: vi.fn(),
}));

import ContactBookingsPage from "../bookings/page";
import ContactMoneyPage from "../money/page";
import ContactNotesPage from "../notes/page";
import ContactQuotesInvoicesPage from "../quotes-invoices/page";
import ContactAiInsightsPage from "../ai-insights/page";
import ContactRecommendationsPage from "../recommendations/page";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FU-WEB-CONTACT-TAB-SILENT-ERRORS: contact tabs never draw empty on a failed read", () => {
  it("Bookings tab shows role=alert + Retry on failure (including HTTP/2 empty error) and recovers on Retry", async () => {
    fetchBookings
      .mockResolvedValueOnce({ data: [], error: "" })
      .mockResolvedValueOnce({
        data: [
          {
            id: "b1",
            contactId: "c_1",
            status: "CONFIRMED",
            startTime: new Date(Date.now() + 86_400_000).toISOString(),
            endTime: new Date(Date.now() + 90_000_000).toISOString(),
            service: { name: "Consultation", duration: 60, price: 120 },
          },
        ],
      });

    render(<ContactBookingsPage />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn't load bookings/i);
    expect(screen.queryByText(/no bookings found/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Consultation")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Bookings tab omits Retry on a 403 module-scope denial", async () => {
    fetchBookings.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: bookings requires read access (you have none)",
      status: 403,
    });

    render(<ContactBookingsPage />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/don't have access to bookings/i);
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/no bookings found/i)).not.toBeInTheDocument();
  });

  it("Money tab shows role=alert + Retry when summary fails instead of 'No financial data available.'", async () => {
    fetchContactRevenueSummary
      .mockResolvedValueOnce({ data: null, error: "Upstream unavailable", status: 503 })
      .mockResolvedValueOnce({
        data: {
          contactId: "c_1",
          currency: "TTD",
          lifetimeRevenue: 500,
          outstandingBalance: 0,
          openInvoices: 0,
          openQuotes: 0,
          lastPaymentAt: null,
          lastPaymentAmount: null,
          paymentReliability: null,
          recentRevenueActions: [],
        },
      });
    apiGet.mockResolvedValue({ data: { data: [] } });

    render(<ContactMoneyPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/no financial data available/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Lifetime Revenue")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Money tab shows role=alert when invoices read fails even if summary succeeded", async () => {
    fetchContactRevenueSummary.mockResolvedValue({
      data: {
        contactId: "c_1",
        currency: "TTD",
        lifetimeRevenue: 200,
        outstandingBalance: 100,
        openInvoices: 1,
        openQuotes: 0,
        lastPaymentAt: null,
        lastPaymentAmount: null,
        paymentReliability: null,
        recentRevenueActions: [],
      },
    });
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/invoices")) return { data: null, error: "Invoices unavailable", status: 502 };
      return { data: { data: [] } };
    });

    render(<ContactMoneyPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.getByText("Lifetime Revenue")).toBeInTheDocument();
  });

  it("Notes tab shows role=alert + Retry on failure instead of 'No notes yet.' and recovers on Retry", async () => {
    fetchContactNotes
      .mockResolvedValueOnce({ data: null, error: "Database error", status: 500 })
      .mockResolvedValueOnce({
        data: [{ id: "n1", body: "Confirmed follow-up date", createdAt: new Date().toISOString() }],
      });

    render(<ContactNotesPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/no notes yet/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Confirmed follow-up date")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Quotes & Invoices tab shows role=alert + Retry on failed read instead of empty list", async () => {
    apiGet
      .mockResolvedValueOnce({ data: null, error: "Invoices 500", status: 500 })
      .mockResolvedValueOnce({ data: { data: [{ id: "q1", quoteNumber: "Q-9", status: "SENT", total: 80, currency: "TTD" }] } })
      .mockResolvedValueOnce({ data: { data: [{ id: "i1", invoiceNumber: "INV-9", status: "PAID", total: 80, currency: "TTD" }] } })
      .mockResolvedValueOnce({ data: { data: [{ id: "q1", quoteNumber: "Q-9", status: "SENT", total: 80, currency: "TTD" }] } });

    render(<ContactQuotesInvoicesPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/no invoices found/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("INV-9")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("AI Insights tab shows role=alert + Retry when reads fail and recovers on Retry", async () => {
    fetchContactInsightSnapshot
      .mockResolvedValueOnce({ data: null, error: "Insights failed", status: 500 })
      .mockResolvedValueOnce({
        data: {
          payload: {
            relationshipSummary: "Active repeat buyer",
            bestChannel: null,
            bestChannelConfidence: null,
            bestTimeWindow: null,
            dominantTopics: [],
            lifetimeValue: 400,
            currency: "TTD",
            openDeals: { count: 0, value: 0 },
            churnRisk: 10,
            churnRiskReason: "Steady orders",
          },
        },
      });
    fetchContactMomentum
      .mockResolvedValueOnce({ data: null, error: "Momentum failed", status: 500 })
      .mockResolvedValueOnce({
        data: { score: 75, trend: "rising", recencyScore: 80, frequencyScore: 70, monetaryScore: 75, engagementScore: 75, tenureScore: 75 },
      });
    fetchContactHealthMetrics
      .mockResolvedValueOnce({ data: null, error: "Health failed", status: 500 })
      .mockResolvedValueOnce({
        data: { engagement: 80, responsiveness: 85, relationship: 78 },
      });

    render(<ContactAiInsightsPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Active repeat buyer")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Recommendations tab shows role=alert + Retry instead of 'All caught up!' when a read fails", async () => {
    fetchContactInsightSnapshot
      .mockResolvedValueOnce({ data: null, error: "Service unavailable", status: 503 })
      .mockResolvedValueOnce({ data: { payload: { churnRisk: 85, churnRiskReason: "No recent reply" } } });
    fetchContactRevenueSummary.mockResolvedValue({ data: null });
    fetchContactMomentum.mockResolvedValue({ data: null });
    fetchContactDetail.mockResolvedValue({ data: { contact: { firstName: "Lina", lastName: "G" } } });

    render(<ContactRecommendationsPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.queryByText(/all caught up/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Churn Risk Detected")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Quotes tab (FU-QES-CUSTOMER-PAGE-QUOTE-CARDS) links each quote card to its quote in Sales", async () => {
    apiGet.mockImplementation(async (url: string) => {
      if (url.includes("/invoices")) return { data: { data: [] }, error: null, status: 200 };
      if (url.includes("/quotes")) {
        return {
          data: {
            data: [
              {
                id: "qt_42",
                quoteNumber: "QT-2026-042",
                status: "DRAFT",
                total: 850,
                currency: "TTD",
                issueDate: "2026-12-01T00:00:00Z",
                items: [],
              },
            ],
          },
          error: null,
          status: 200,
        };
      }
      return { data: { data: [] }, error: null, status: 200 };
    });

    render(<ContactQuotesInvoicesPage />);
    fireEvent.click(await screen.findByRole("button", { name: /quotes \(1\)/i }));
    const link = await screen.findByRole("link", { name: /QT-2026-042|open in sales/i });
    expect(link).toHaveAttribute("href", "/app/commerce?tab=quotes&quoteId=qt_42");
  });
});
