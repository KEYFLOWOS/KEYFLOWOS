/**
 * FU-CONTACT-EDIT-DOOR, part 1: the customer's page (/app/crm/contacts/<id>) is where every default click lands
 * (Focus cards, Table rows, Cmd+K, Today, invoices, bookings), and it had no way to edit the customer: the header
 * showed name, email and phone as text and offered a status menu only. And that menu saved (PATCH 200, "Status
 * updated to Prospect") while the header kept reading "Lead", because nothing re-read the customer.
 *
 * Real here: the detail provider, the header, the contact form and the shared edit module. Mocked: lib/client (a
 * one-contact server: fetchContactDetail answers the stored row, updateContact changes it), the router and the toast.
 *
 * Cases tagged RED-BEFORE fail on the packet's source base.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

type Row = Record<string, unknown>;
const server = vi.hoisted(() => ({ row: {} as Record<string, unknown> }));
const updateContact = vi.fn();
const fetchContactDetail = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("next/navigation", () => ({ useParams: () => ({ contactId: "c_1" }) }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) }),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_1",
  BUSINESS_CHANGED_EVENT: "kf:business-changed",
}));
vi.mock("@/lib/client", () => ({
  updateContact: (...a: unknown[]) => updateContact(...a),
  fetchContactDetail: (...a: unknown[]) => fetchContactDetail(...a),
  fetchCustomFieldDefinitions: async () => ({ data: [], error: null }),
}));
vi.mock("@/components/contacts/contact-avatar", () => ({ ContactAvatar: () => null }));
vi.mock("@/app/app/crm/pipeline/hooks/use-contacts-data", () => ({ classifyContactsLoadError: () => null }));

import ContactHeader from "../contact-header";
import { ContactDetailProvider } from "../contact-detail-context";

function Page() {
  return (
    <ContactDetailProvider contactId="c_1">
      <ContactHeader />
    </ContactDetailProvider>
  );
}

function detailOf(row: Row) {
  return { contact: { ...row }, events: [], notes: [], tasks: [], customFieldValues: [] };
}

async function renderPage() {
  render(<Page />);
  await screen.findByRole("heading", { name: "Tessa Quill" });
}

async function openEdit() {
  fireEvent.click(screen.getByRole("button", { name: /edit/i }));
  await screen.findByText("Edit Contact");
}

function field(id: string): HTMLInputElement {
  return document.getElementById(`contact-form-${id}`) as HTMLInputElement;
}

async function save() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  });
}

beforeEach(() => {
  server.row = {
    id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
    phone: "+18685550101", status: "LEAD", tags: ["vip"], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
  };
  fetchContactDetail.mockImplementation(async () => ({ data: detailOf(server.row), error: null }));
  updateContact.mockImplementation(async (input: Row) => {
    const { businessId: _b, contactId: _c, ...changes } = input;
    server.row = { ...server.row, ...changes };
    return { data: { ...server.row }, error: null };
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  // A queued one-off answer must not leak into the next case.
  fetchContactDetail.mockReset();
  updateContact.mockReset();
});

describe("the customer's page: an Edit door in the header", () => {
  it("RED-BEFORE: the header offers Edit", async () => {
    await renderPage();
    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
  });

  it("RED-BEFORE: Edit opens the contact form holding the customer's values", async () => {
    await renderPage();
    await openEdit();
    expect(field("firstName").value).toBe("Tessa");
    expect(field("lastName").value).toBe("Quill");
    expect(field("email").value).toBe("tessa@example.test");
    expect(field("phone").value).toBe("+18685550101");
  });

  it("RED-BEFORE: Save sends the changed name, email and phone for this customer, once, and the header shows the new values", async () => {
    await renderPage();
    await openEdit();
    fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
    fireEvent.change(field("email"), { target: { value: "tamsin@example.test" } });
    fireEvent.change(field("phone"), { target: { value: "+18685550199" } });
    await save();

    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    expect(updateContact).toHaveBeenCalledWith(expect.objectContaining({
      businessId: "biz_1", contactId: "c_1", firstName: "Tamsin", email: "tamsin@example.test", phone: "+18685550199",
    }));
    expect(await screen.findByRole("heading", { name: "Tamsin Quill" })).toBeInTheDocument();
    expect(screen.getByText("tamsin@example.test")).toBeInTheDocument();
    expect(screen.getByText("+18685550199")).toBeInTheDocument();
    expect(screen.queryByText("Edit Contact")).not.toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
  });

  it("RED-BEFORE: Cancel closes the form and sends nothing", async () => {
    await renderPage();
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Edit Contact")).not.toBeInTheDocument());
    expect(updateContact).not.toHaveBeenCalled();
  });

  it("FU-CED-LATE-CLOSE-TEST: a header form reopened after Cancel is not closed by the earlier edit's late re-read", async () => {
    await renderPage();
    await openEdit();

    let releaseLateRead: (() => void) | undefined;
    fetchContactDetail.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseLateRead = () => resolve({ data: detailOf(server.row), error: null });
        }),
    );

    fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
    await save();
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(fetchContactDetail).toHaveBeenCalledTimes(2));

    // Cancel while the earlier edit's re-read is still pending, then reopen Edit for a new draft.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Edit Contact")).not.toBeInTheDocument());

    await openEdit();
    fireEvent.change(field("firstName"), { target: { value: "Tamsin-Draft" } });

    // Resolve the earlier edit's late re-read: the reopened form must stay open with its draft intact.
    await act(async () => {
      releaseLateRead?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(field("firstName").value).toBe("Tamsin-Draft");
  });
});

describe("the customer's page: the header follows a status change", () => {
  it("RED-BEFORE: after picking Prospect the status button reads Prospect", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    fireEvent.click(screen.getByRole("button", { name: "Prospect" }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Status updated to Prospect"));
    expect(updateContact).toHaveBeenCalledWith({ businessId: "biz_1", contactId: "c_1", status: "PROSPECT" });
    expect(await screen.findByRole("button", { name: "Prospect" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lead" })).not.toBeInTheDocument();
  });

  it("RED-BEFORE: the header is not swapped for the loading skeleton while it re-reads the customer", async () => {
    await renderPage();
    let release: (() => void) | undefined;
    fetchContactDetail.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ data: detailOf(server.row), error: null });
    }));
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    fireEvent.click(screen.getByRole("button", { name: "Prospect" }));
    await waitFor(() => expect(fetchContactDetail).toHaveBeenCalledTimes(2));
    // The re-read is in flight: the customer is still on screen.
    expect(screen.getByRole("heading", { name: "Tessa Quill" })).toBeInTheDocument();
    await act(async () => { release?.(); });
    expect(await screen.findByRole("button", { name: "Prospect" })).toBeInTheDocument();
  });

  it("CONTROL: the customer is read once on arrival", async () => {
    await renderPage();
    expect(fetchContactDetail).toHaveBeenCalledTimes(1);
  });
});
