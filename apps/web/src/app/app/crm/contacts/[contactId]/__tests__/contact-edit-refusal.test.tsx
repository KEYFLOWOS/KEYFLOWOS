/**
 * FU-CONTACT-EDIT-DOOR, part 2, on the customer's page: the header's Edit door and its status menu answer a refusal
 * the way the Customers side panel does (pipeline/__tests__/edit-contact-refusal.test.tsx): no success toast, the
 * form stays open with what was typed, the header keeps what the server holds, and the reason is said in plain words.
 *
 * Real here: the detail provider, the header, the contact form, the shared edit module and the failure kit.
 * Mocked: lib/client, the router and the toast.
 *
 * Cases tagged RED-BEFORE fail before the part 2 fix (the form cases on the part 1 door, which saved without reading
 * the answer; the status case on the source base, which said only "Failed to update status").
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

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

const STORED = {
  id: "c_1", businessId: "biz_1", firstName: "Ada", lastName: "Lovelace", email: "ada@example.test",
  phone: "+18685550101", status: "LEAD", tags: [], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
};

async function renderPage() {
  render(
    <ContactDetailProvider contactId="c_1">
      <ContactHeader />
    </ContactDetailProvider>,
  );
  await screen.findByRole("heading", { name: "Ada Lovelace" });
}

function field(id: string): HTMLInputElement {
  return document.getElementById(`contact-form-${id}`) as HTMLInputElement;
}

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

beforeEach(() => {
  fetchContactDetail.mockImplementation(async () => ({ data: { contact: { ...STORED }, events: [], notes: [], tasks: [], customFieldValues: [] }, error: null }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  updateContact.mockReset();
  fetchContactDetail.mockReset();
});

describe("the customer's page: a refused edit says why and keeps the form", () => {
  async function editPhoneAndSave() {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("phone"), { target: { value: "+18685550202" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await settle();
  }

  it("RED-BEFORE: 409 duplicate phone: no 'Contact updated', the form stays open with the typed phone, the header is not re-read", async () => {
    updateContact.mockResolvedValue({
      data: null, error: "A contact with this phone number already exists in this business", status: 409,
      rawError: { code: "contact_phone_taken", message: "A contact with this phone number already exists in this business" },
    });
    await editPhoneAndSave();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(field("phone").value).toBe("+18685550202");
    expect(toastError.mock.calls.map((c) => c[0])).toEqual(["Another customer already has this phone number. Nothing was saved."]);
    expect(fetchContactDetail).toHaveBeenCalledTimes(1);
  });

  it("RED-BEFORE: 403 no crm write: the reason names the access needed", async () => {
    updateContact.mockResolvedValue({ data: null, error: "Insufficient permissions: crm requires write access (you have read)", status: 403 });
    await editPhoneAndSave();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(String(toastError.mock.calls[0][0])).toContain("it needs crm write access");
    expect(toastError.mock.calls[0][1]).toMatchObject({ description: "Ask the owner for access." });
  });
});

describe("the customer's page: a refused status change says why", () => {
  it("RED-BEFORE: 403: the reason is said, not only 'Failed to update status'; the header keeps Lead and is not re-read", async () => {
    updateContact.mockResolvedValue({ data: null, error: "Insufficient permissions: crm requires write access (you have read)", status: 403 });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    fireEvent.click(screen.getByRole("button", { name: "Prospect" }));
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await settle();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError.mock.calls.map((c) => c[0])).toEqual([
      "You can't edit customers in this business: it needs crm write access. Insufficient permissions: crm requires write access (you have read)",
    ]);
    expect(screen.getByRole("button", { name: "Lead" })).toBeInTheDocument();
    expect(fetchContactDetail).toHaveBeenCalledTimes(1);
  });

  it("RED-BEFORE: 400, a status the server does not accept: plain words", async () => {
    updateContact.mockResolvedValue({ data: null, error: "status must be one of the following values: LEAD, PROSPECT, CLIENT, LOST", status: 400 });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    fireEvent.click(screen.getByRole("button", { name: "Prospect" }));
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await settle();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError.mock.calls.map((c) => c[0])).toEqual(["That status could not be saved. Pick Lead, Prospect, Client or Lost."]);
  });
});

describe("the customer's page: the reason is shown in the form (hardening 3)", () => {
  it("RED-BEFORE: 409 duplicate phone: an alert inside the dialog, and the phone field marked invalid", async () => {
    Element.prototype.scrollIntoView = () => {};
    updateContact.mockResolvedValue({
      data: null, error: "A contact with this phone number already exists in this business", status: 409,
      rawError: { code: "contact_phone_taken", message: "A contact with this phone number already exists in this business" },
    });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("phone"), { target: { value: "+18685550202" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await settle();
    const alert = screen.getByTestId("contact-form-refusal");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveTextContent("Another customer already has this phone number. Nothing was saved.");
    expect(screen.getByRole("dialog", { name: /edit contact/i }).contains(alert)).toBe(true);
    expect(field("phone")).toHaveAttribute("aria-invalid", "true");
  });
});
