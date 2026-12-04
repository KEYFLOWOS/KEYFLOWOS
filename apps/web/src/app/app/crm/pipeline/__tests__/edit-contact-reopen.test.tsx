/**
 * FU-CONTACT-EDIT-DOOR, hardening 7, the Customers panel: Edit pressed after a save, before the panel's re-read of
 * the customer answered (or when it failed), opened the form from the values read before the save. The form never
 * shows values from before the save now: it stays up until the re-read settles, and the panel takes the saved
 * customer the server answered with, so a failed re-read does not bring the old values back.
 *
 * Real here: useContactActions, the contact form and the shared edit module. Mocked: updateContact, the toast and
 * the router. Cases tagged RED-BEFORE fail before the fix.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Contact, ContactDetail } from "@/lib/client";

const updateContact = vi.fn();
const toastSuccess = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {}, forward: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/lib/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client")>()),
  updateContact: (...a: unknown[]) => updateContact(...a),
  fetchCustomFieldDefinitions: async () => ({ data: [], error: null }),
}));

import { useContactActions } from "../hooks/use-contact-actions";
import { ContactForm } from "@/components/contacts/contact-form";

const BUSINESS = "biz_1";
const STORED = {
  id: "c_1", businessId: BUSINESS, firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
  phone: "+18685550101", status: "LEAD", tags: [], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as Contact;
const DETAIL = { contact: STORED, events: [], notes: [], tasks: [], customFieldValues: [] } as unknown as ContactDetail;

const loadContacts = vi.fn(async () => {});
const loadFlowData = vi.fn(async () => {});
/** The panel's re-read of the customer. It answers when the test lets it, and changes nothing: a read that failed. */
let releaseRead: () => void = () => {};
const loadDetail = vi.fn(() => new Promise<void>((resolve) => { releaseRead = resolve; }));

function Harness() {
  const [contacts, setContacts] = useState<Contact[]>([STORED]);
  const [detail, setDetail] = useState<ContactDetail | null>(DETAIL);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [, setSelectMode] = useState(false);
  const actions = useContactActions({
    businessId: BUSINESS, contacts, setContacts,
    selectedContactId: "c_1", setSelectedContactId: () => {},
    contactDetail: detail, setContactDetail: setDetail,
    selectedIds, setSelectedIds, setSelectMode,
    setShowMobileDetail: () => {},
    loadContacts, loadDetail, loadFlowData,
  });
  return (
    <div>
      <p data-testid="row-name">{contacts[0].firstName}</p>
      <p data-testid="panel-name">{detail?.contact?.firstName}</p>
      <button onClick={actions.handleEditContact}>Edit</button>
      {actions.showAddForm && (
        <ContactForm
          onSubmit={actions.handleSubmitContact}
          onCancel={() => { actions.setShowAddForm(false); actions.setEditingContact(null); }}
          initialValues={actions.editingContact || undefined}
          initialCustomFieldValues={actions.editingCustomFieldValues}
          businessId={BUSINESS}
        />
      )}
    </div>
  );
}
const field = (id: string) => document.getElementById(`contact-form-${id}`) as HTMLInputElement;

async function saveRename() {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByText("Edit Contact");
  fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save Changes" })); });
  await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(loadDetail).toHaveBeenCalledTimes(1));
}
async function firstNameInForm(): Promise<string> {
  if (!screen.queryByText("Edit Contact")) {
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByText("Edit Contact");
  }
  return field("firstName").value;
}

beforeEach(() => {
  window.localStorage.setItem("kf_business_id", BUSINESS);
  updateContact.mockImplementation(async (input: Record<string, unknown>) => {
    const { businessId: _b, contactId: _c, ...changes } = input;
    return { data: { ...STORED, ...changes }, error: null, status: 200 };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  updateContact.mockReset();
  window.localStorage.clear();
});

describe("Customers > edit a contact: the form never shows values from before a save", () => {
  it("RED-BEFORE: while the panel's re-read is in flight, the form holds the saved name", async () => {
    await saveRename();
    expect(await firstNameInForm()).toBe("Tamsin");
    await act(async () => { releaseRead(); });
  });

  it("RED-BEFORE: the panel and the row show the saved name at once, from the server's answer", async () => {
    await saveRename();
    expect(screen.getByTestId("panel-name").textContent).toBe("Tamsin");
    expect(screen.getByTestId("row-name").textContent).toBe("Tamsin");
    await act(async () => { releaseRead(); });
  });

  it("RED-BEFORE: when the re-read brought nothing new, the form is closed and Edit opens from the saved name", async () => {
    await saveRename();
    await act(async () => { releaseRead(); await new Promise((resolve) => setTimeout(resolve, 20)); });
    await waitFor(() => expect(screen.queryByText("Edit Contact")).toBeNull());
    expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
    expect(await firstNameInForm()).toBe("Tamsin");
  });
});
