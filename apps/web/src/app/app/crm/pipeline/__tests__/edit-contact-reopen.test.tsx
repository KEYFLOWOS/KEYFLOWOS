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
import * as contactEditModule from "@/components/contacts/contact-edit";

/** How long a door waits for its re-read after an accepted save (the module's bound; 4 s if it names none yet). */
const REREAD_WAIT_MS = (contactEditModule as unknown as { REREAD_WAIT_MS?: number }).REREAD_WAIT_MS ?? 4000;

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
/**
 * Repair round, items 5 and 6: the window between the accepted save and the panel's re-read.
 * 5. The Save button stayed live in that window (the panel's `loading` is not tied to the submit): a second press
 *    sent the same PATCH again. The form now holds its own button for the whole submit, whatever door it is behind.
 * 6. A re-read that never answers left the form up for ever, and Cancel then asked whether to discard changes that
 *    were already saved. The wait is bounded, and once the save is accepted the form holds nothing unsaved.
 */
describe("Customers > edit a contact: between the accepted save and the re-read", () => {
  const saveButton = () => screen.getByRole("button", { name: /Save Changes|Saving/ }) as HTMLButtonElement;

  it("RED-BEFORE (repair 5): Save pressed twice while the re-read is held sends one PATCH; the button is held and reads Saving...", async () => {
    await saveRename();
    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(saveButton().disabled).toBe(true);
    expect(saveButton().textContent).toBe("Saving...");
    await act(async () => { fireEvent.click(saveButton()); });
    await act(async () => { fireEvent.submit(saveButton().closest("form")!); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(updateContact).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    await act(async () => { releaseRead(); });
  });

  it("RED-BEFORE (repair 6): Cancel while the re-read is held closes the form without asking to discard", async () => {
    await saveRename();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("You have unsaved changes. Discard?")).toBeNull();
    await waitFor(() => expect(screen.queryByText("Edit Contact")).toBeNull());
    expect(screen.getByTestId("panel-name").textContent).toBe("Tamsin");
  });

  it("RED-BEFORE (repair 6): a re-read that never answers: the form closes after the bounded wait, on the saved name", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(updateContact).toHaveBeenCalledTimes(1);
      expect(loadDetail).toHaveBeenCalledTimes(1);
      expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
      expect(screen.queryByText("Edit Contact")).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS - 100); });
      expect(screen.queryByText("Edit Contact")).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(screen.queryByText("Edit Contact")).toBeNull();
      expect(screen.getByTestId("panel-name").textContent).toBe("Tamsin");
    } finally {
      vi.useRealTimers();
    }
    expect(await firstNameInForm()).toBe("Tamsin");
  });

  it("FU-CED-LATE-CLOSE-TEST: a form reopened after Cancel is not closed by the earlier edit's late re-read", async () => {
    await saveRename();
    // User cancels the first edit while its re-read is still in flight, then opens a fresh edit form.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Edit Contact")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("firstName"), { target: { value: "Tamsin-Draft" } });

    // Earlier edit's late re-read now finishes: must NOT close the newly opened form or wipe its draft.
    await act(async () => {
      releaseRead();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByText("Edit Contact")).toBeInTheDocument();
    expect(field("firstName").value).toBe("Tamsin-Draft");
  });
});
