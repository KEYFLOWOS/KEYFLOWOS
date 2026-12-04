/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1): journey B2, "Schedule > Services > New creates a
 * service with name, price, duration, staff and an optional deposit", read back after a reload in the service's Edit.
 *
 * WHY this test exists: Schedule > Services (Bookings > Setup, /app/bookings?tab=catalog) had no way to make a
 * service. Its header offered only a "Manage in Store" link, and each card edited the deposit, buffer and lead time
 * of a service made somewhere else. Nothing in the app wrote a service's staff (RND-N section 3.3), so B2 failed at
 * its first step on both devices (b-catalog.spec.ts:347).
 *
 * Mounted on the real CatalogCapacityTab and the real client.ts wrappers (createService, updateService, fetchServices).
 * The writes are stubbed at the api module (apiPost, apiPatch, in their { data, error, status } shape); reads go
 * through client.ts's own fetch, which is stubbed; the toast is stubbed.
 *
 *   SVC-01  RED-BEFORE  Schedule > Services offers New service, which opens a dialog with Name, Price, Duration, Staff
 *                       (one checkbox per staff member) and a deposit
 *   SVC-02  RED-BEFORE  saving sends name, duration, price, the staff ids and a 25% deposit to the services route, and
 *                       the new service is handed to the page
 *   SVC-03  RED-BEFORE  the service's Edit (on its card) shows the stored staff and the stored 25% deposit, and saving
 *                       a change PATCHes the service
 *   SVC-04  RED-BEFORE  the form checks what the server checks: no name, no price, no duration, or a deposit outside
 *                       the rule (depositProblem) sends nothing
 *   SVC-05  RED-BEFORE  the server's refusal is shown in the dialog and nothing is reported saved
 *   SVC-06  RED-BEFORE  fetchServices keeps the service's staff ids (the Edit reads them after a reload)
 *   SVC-07  RED-BEFORE  review R1 F1: when the page's staff read failed (staffLoaded false, an empty list), Edit says
 *                       staff could not be loaded and Save sends no staffIds, so the stored links are kept (an empty
 *                       list would have cleared every one)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ComponentType } from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiPost: api.apiPost, apiPatch: api.apiPatch };
});

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

// The empty services state reads the router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/app/bookings",
  useSearchParams: () => new URLSearchParams("tab=catalog"),
}));

import CatalogCapacityTab from "../catalog-capacity-tab";
import { fetchServices, type Service } from "@/lib/client";

const BUSINESS = "biz_svc_form";
const KERRY = { id: "staff_kerry", name: "Kerry" };
const LEE = { id: "staff_lee", name: "Lee" };

type FormService = Service & { staffIds?: string[] };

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

function renderTab(services: FormService[] = [], opts: { staff?: Array<{ id: string; name: string }>; staffLoaded?: boolean } = {}) {
  const onServiceUpdated = vi.fn();
  const onServiceCreated = vi.fn();
  const props = {
    services,
    staff: opts.staff ?? [KERRY, LEE],
    ...(opts.staffLoaded !== undefined ? { staffLoaded: opts.staffLoaded } : {}),
    bookings: [],
    staffForm: { name: "", email: "" },
    setStaffForm: () => {},
    onCreateStaff: () => {},
    onDeleteStaff: () => {},
    calendarConnected: false,
    calendarEmail: null,
    loading: false,
    businessId: BUSINESS,
    businessHoursSet: true,
    currency: "TTD",
    onServiceUpdated,
    onServiceCreated,
  };
  // onServiceCreated and staffLoaded are new in this packet; the cast keeps a RED commit compiling against the old props.
  const Tab = CatalogCapacityTab as unknown as ComponentType<typeof props>;
  render(<Tab {...props} />);
  return { onServiceUpdated, onServiceCreated };
}

function openNewService() {
  fireEvent.click(screen.getByRole("button", { name: /new service/i }));
  return screen.getByRole("dialog", { name: /new service/i });
}

function fillBasics(form: HTMLElement, values: { name?: string; price?: string; duration?: string } = {}) {
  fireEvent.change(within(form).getByLabelText(/^name/i), { target: { value: values.name ?? "Haircut" } });
  fireEvent.change(within(form).getByLabelText(/^price/i), { target: { value: values.price ?? "120" } });
  fireEvent.change(within(form).getByLabelText(/^duration/i), { target: { value: values.duration ?? "45" } });
}

function setPercentDeposit(form: HTMLElement, value: string) {
  fireEvent.click(within(form).getByLabelText(/require a deposit/i));
  fireEvent.change(within(form).getByLabelText(/deposit type/i), { target: { value: "PERCENT" } });
  fireEvent.change(within(form).getByLabelText(/deposit (amount|value|%)|percent/i), { target: { value } });
}

const saveButton = (form: HTMLElement) => within(form).getByRole("button", { name: /^(save|create|add)( service)?$/i });

describe("Schedule > Services: New service and Edit (CATALOG-GAPS, journey B2)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(404, { message: "Not stubbed" }, "Not Found")));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("SVC-01 RED-BEFORE: New service opens a dialog with Name, Price, Duration, Staff and a deposit", () => {
    renderTab();
    const form = openNewService();
    expect(within(form).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(form).getByLabelText(/^price/i)).toBeInTheDocument();
    expect(within(form).getByLabelText(/^duration/i)).toBeInTheDocument();
    const staff = within(form).getByRole("group", { name: /staff/i });
    expect(within(staff).getByRole("checkbox", { name: KERRY.name })).not.toBeChecked();
    expect(within(staff).getByRole("checkbox", { name: LEE.name })).not.toBeChecked();
    expect(within(form).getByLabelText(/require a deposit/i)).not.toBeChecked();
    // The price is in the business currency.
    expect(within(form).getAllByText(/TTD/).length).toBeGreaterThan(0);
  });

  it("SVC-02 RED-BEFORE: saving sends name, duration, price, the staff ids and a 25% deposit", async () => {
    const stored = {
      id: "svc_new", name: "Haircut", duration: 45, price: 120,
      depositRequired: true, depositType: "PERCENT", depositValue: 25, staffIds: [KERRY.id],
    };
    api.apiPost.mockResolvedValue({ data: stored, error: null, status: 201 });
    const { onServiceCreated } = renderTab();
    const form = openNewService();
    fillBasics(form);
    fireEvent.click(within(form).getByRole("checkbox", { name: KERRY.name }));
    setPercentDeposit(form, "25");
    fireEvent.click(saveButton(form));

    await waitFor(() => expect(api.apiPost).toHaveBeenCalledTimes(1));
    const call = api.apiPost.mock.calls[0]![0] as { path: string; body: Record<string, unknown> };
    expect(call.path).toBe(`/bookings/businesses/${BUSINESS}/services`);
    expect(call.body).toEqual({
      name: "Haircut",
      duration: 45,
      price: 120,
      staffIds: [KERRY.id],
      depositRequired: true,
      depositType: "PERCENT",
      depositValue: 25,
    });
    await waitFor(() => expect(onServiceCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "svc_new", staffIds: [KERRY.id] })));
    expect(screen.queryByRole("dialog", { name: /new service/i })).not.toBeInTheDocument();
  });

  it("SVC-03 RED-BEFORE: the service's Edit shows the stored staff and deposit, and saving PATCHes it", async () => {
    const service: FormService = {
      id: "svc_1", name: "Haircut", duration: 45, price: 120,
      depositRequired: true, depositType: "PERCENT", depositValue: 25, staffIds: [KERRY.id],
    };
    api.apiPatch.mockResolvedValue({ data: { ...service, price: 130, staffIds: [KERRY.id, LEE.id] }, error: null, status: 200 });
    const { onServiceUpdated } = renderTab([service]);

    const card = screen.getByRole("article", { name: /haircut/i });
    fireEvent.click(within(card).getByRole("button", { name: /^edit/i }));
    const form = screen.getByRole("dialog", { name: /edit service/i });
    expect(within(form).getByLabelText(/^name/i)).toHaveValue("Haircut");
    expect(within(form).getByLabelText(/^price/i)).toHaveValue(120);
    expect(within(form).getByLabelText(/^duration/i)).toHaveValue(45);
    expect(within(form).getByRole("checkbox", { name: KERRY.name })).toBeChecked();
    expect(within(form).getByRole("checkbox", { name: LEE.name })).not.toBeChecked();
    expect(within(form).getByLabelText(/require a deposit/i)).toBeChecked();
    expect(within(form).getByLabelText(/deposit (amount|value|%)|percent/i)).toHaveValue(25);

    fireEvent.change(within(form).getByLabelText(/^price/i), { target: { value: "130" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: LEE.name }));
    fireEvent.click(within(form).getByRole("button", { name: /^(save|update)/i }));

    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledTimes(1));
    const [path, body] = api.apiPatch.mock.calls[0]! as [string, Record<string, unknown>];
    expect(path).toBe(`/bookings/businesses/${BUSINESS}/services/svc_1`);
    expect(body).toEqual({
      name: "Haircut",
      duration: 45,
      price: 130,
      staffIds: [KERRY.id, LEE.id],
      depositRequired: true,
      depositType: "PERCENT",
      depositValue: 25,
    });
    await waitFor(() => expect(onServiceUpdated).toHaveBeenCalledWith(expect.objectContaining({ id: "svc_1", price: 130 })));
  });

  it("SVC-04 RED-BEFORE: a missing name, price or duration, or a deposit outside the rule, sends nothing", async () => {
    renderTab();
    const form = openNewService();

    fireEvent.click(saveButton(form));
    expect(await within(form).findByText(/name is required|enter a name/i)).toBeInTheDocument();

    fillBasics(form, { duration: "0" });
    fireEvent.click(saveButton(form));
    expect(await within(form).findByText(/duration/i, { selector: "[role=alert], p" })).toBeInTheDocument();

    fillBasics(form);
    setPercentDeposit(form, "150");
    expect(within(form).getByText("A percentage deposit must be between 1 and 100.")).toBeInTheDocument();
    fireEvent.click(saveButton(form));
    await new Promise((r) => setTimeout(r, 20));
    expect(api.apiPost).not.toHaveBeenCalled();
  });

  it("SVC-05 RED-BEFORE: the server's refusal is shown and nothing is reported saved", async () => {
    api.apiPost.mockResolvedValue({ data: null, error: "A staff member is not one of this business's staff", status: 400 });
    const { onServiceCreated } = renderTab();
    const form = openNewService();
    fillBasics(form);
    fireEvent.click(saveButton(form));
    expect(await within(form).findByRole("alert")).toHaveTextContent("A staff member is not one of this business's staff");
    expect(onServiceCreated).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: /new service/i })).toBeInTheDocument();
  });

  it("SVC-07 RED-BEFORE: a failed staff read keeps the service's staff: Edit says so and Save sends no staffIds", async () => {
    const service: FormService = {
      id: "svc_1", name: "Haircut", duration: 45, price: 120,
      depositRequired: false, depositType: null, depositValue: null, staffIds: [KERRY.id],
    };
    api.apiPatch.mockResolvedValue({ data: { ...service, price: 130 }, error: null, status: 200 });
    renderTab([service], { staff: [], staffLoaded: false });

    const card = screen.getByRole("article", { name: /haircut/i });
    fireEvent.click(within(card).getByRole("button", { name: /^edit/i }));
    const form = screen.getByRole("dialog", { name: /edit service/i });
    expect(within(form).getByText(/staff could not be loaded/i)).toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText(/^price/i), { target: { value: "130" } });
    fireEvent.click(within(form).getByRole("button", { name: /^(save|update)/i }));

    await waitFor(() => expect(api.apiPatch).toHaveBeenCalledTimes(1));
    const [, body] = api.apiPatch.mock.calls[0]! as [string, Record<string, unknown>];
    expect(body).toMatchObject({ name: "Haircut", price: 130 });
    expect(body, "the stored staff links are kept").not.toHaveProperty("staffIds");
  });

  it("SVC-06 RED-BEFORE: fetchServices keeps the service's staff ids", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, [
      { id: "svc_1", name: "Haircut", duration: 45, price: 120, staffIds: [KERRY.id] },
    ])));
    window.localStorage.setItem("kf_token", "token-svc-form");
    const res = await fetchServices(BUSINESS);
    expect((res.data as FormService[] | null)?.[0]?.staffIds).toEqual([KERRY.id]);
    window.localStorage.clear();
  });
});
