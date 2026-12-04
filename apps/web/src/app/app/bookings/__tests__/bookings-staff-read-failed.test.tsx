/**
 * CATALOG-GAPS R2, review F1 (low): the Bookings page decides whether its staff list is the business's staff from
 * the staff read's own outcome, not from the truthiness of its error text.
 *
 * WHY this test exists: client.ts apiGet answers a failed read whose body carries no message with
 * `error: res.statusText`, and over HTTP/2 that text is empty. The page set staffLoaded from `!staffRes.error`, so a
 * 502, 503 or 504 from a gateway read as loaded with an empty staff list, and Edit then sent staffIds: [] and cleared
 * every staff link of the service. This also gives the page's staffLoaded wiring its own test.
 *
 * Mounted on the real BookingsPage, WorkspaceShell, CatalogCapacityTab and service form; the list reads are stubbed
 * at the client module (as bookings-service-door.test.tsx does), the write at lib/api's apiPatch.
 *
 *   PSR-01  RED-BEFORE  the staff read fails with an empty error text: Edit says staff could not be loaded, and Save
 *                       sends no staffIds
 *   PSR-02  control     the staff read answers: Edit shows the staff, and Save sends the service's staff ids
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const { BUSINESS, SERVICES, KERRY } = vi.hoisted(() => ({
  BUSINESS: "biz_psr_1",
  KERRY: { id: "staff_kerry", name: "Kerry" },
  SERVICES: [
    { id: "svc_1", name: "Haircut", duration: 45, price: 120, depositRequired: false, depositType: null, depositValue: null, staffIds: ["staff_kerry"] },
  ],
}));

const staffRead = vi.hoisted(() => ({
  answer: { data: [] as Array<{ id: string; name: string }> | null, error: null as string | null },
}));

const api = vi.hoisted(() => ({ apiPatch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiPatch: api.apiPatch };
});

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/bookings",
  useSearchParams: () => new URLSearchParams(window.location.search),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  refreshWorkspace: async () => BUSINESS,
  getStoredBusinessId: () => BUSINESS,
  getCachedBusiness: () => null,
}));

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  const ok = <T,>(data: T) => async () => ({ data, error: null });
  return {
    ...actual,
    fetchBookings: ok([]),
    fetchServices: ok(SERVICES),
    fetchStaff: async () => staffRead.answer,
    getCalendarStatus: ok({ connected: false, email: null }),
    fetchContacts: ok({ contacts: [] }),
    fetchBookingStats: ok(null),
    fetchScheduleHealth: ok(null),
    fetchOrgUnits: ok([]),
  };
});

const aiHub = vi.hoisted(() => ({ aiHook: {}, updateContext: () => {} }));
vi.mock("../hooks/use-bookings-ai-hub", () => ({ useBookingsAiHub: () => aiHub }));
const graph = vi.hoisted(() => ({ moduleCoverage: null, recommendations: [], loading: false, dismiss: () => {} }));
vi.mock("@/hooks/use-graph-intelligence", () => ({ useGraphIntelligence: () => graph }));
const plan = vi.hoisted(() => ({
  checkLimit: () => ({ current: 0, limit: 100, isUnlimited: true, nearLimit: false, atLimit: false, upgradeTo: null }),
}));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => plan }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-open-composer", () => ({ useOpenComposer: () => () => {} }));
vi.mock("../../calendar/master-calendar", () => ({ MasterCalendar: () => null }));
vi.mock("@/components/ai/graph-insights-panel", () => ({ GraphInsightsPanel: () => null }));
vi.mock("@/components/ai/automation-coverage-indicator", () => ({ AutomationCoverageIndicator: () => null }));
vi.mock("@/components/keyflow/notes-trigger", () => ({ NotesTrigger: () => null }));
vi.mock("@/components/ui/resume-task-system", () => ({ ResumePrompt: () => null }));
vi.mock("@/components/ui/upgrade-prompt", () => ({ PlanLimitBanner: () => null }));

import BookingsPage from "../page";

function jsonResponse(status: number, body: unknown, statusText = "OK"): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
    clone() { return this; },
  } as unknown as Response;
}

/** Opens the service's Edit; `beforeSave` reads the open form; then the price is changed and Save pressed. */
async function editAndSave(beforeSave: (form: HTMLElement) => void) {
  const card = await screen.findByRole("article", { name: /haircut/i });
  fireEvent.click(within(card).getByRole("button", { name: /^edit/i }));
  const form = screen.getByRole("dialog", { name: /edit service/i });
  beforeSave(form);
  fireEvent.change(within(form).getByLabelText(/^price/i), { target: { value: "130" } });
  fireEvent.click(within(form).getByRole("button", { name: /^(save|update)/i }));
  await waitFor(() => expect(api.apiPatch).toHaveBeenCalledTimes(1));
  const [path, sent] = api.apiPatch.mock.calls[0]! as [string, Record<string, unknown>];
  return { path, sent };
}

describe("Bookings > Setup: a failed staff read keeps a service's staff (CATALOG-GAPS R2, review F1)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      if (pathname.endsWith(`/identity/businesses/${BUSINESS}`)) {
        return jsonResponse(200, { id: BUSINESS, name: "Staff Salon", slug: "staff-salon", currency: "TTD", businessHours: null });
      }
      return jsonResponse(404, { message: "Not stubbed" }, "Not Found");
    }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.apiPatch.mockResolvedValue({ data: { ...SERVICES[0], price: 130 }, error: null, status: 200 });
    window.history.replaceState(null, "", "/app/bookings?tab=catalog");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("PSR-01 RED-BEFORE: a staff read that fails with an empty error text keeps the staff: Save sends no staffIds", async () => {
    // apiGet's answer to a 502 with no JSON message over HTTP/2: no data, and statusText "" as the error.
    staffRead.answer = { data: null, error: "" };
    render(<BookingsPage />);
    const { path, sent } = await editAndSave((form) => {
      expect(within(form).getByText(/staff could not be loaded/i)).toBeInTheDocument();
    });
    expect(path).toBe(`/bookings/businesses/${BUSINESS}/services/svc_1`);
    expect(sent).toMatchObject({ name: "Haircut", price: 130 });
    expect(sent, "the stored staff links are kept").not.toHaveProperty("staffIds");
  });

  it("PSR-02 control: a staff read that answers lets Save send the service's staff", async () => {
    staffRead.answer = { data: [KERRY], error: null };
    render(<BookingsPage />);
    const { sent } = await editAndSave((form) => {
      expect(within(form).queryByText(/staff could not be loaded/i)).not.toBeInTheDocument();
      expect(within(form).getByRole("checkbox", { name: KERRY.name })).toBeChecked();
    });
    expect(sent).toMatchObject({ price: 130, staffIds: [KERRY.id] });
  });
});
