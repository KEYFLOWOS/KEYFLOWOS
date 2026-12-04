/**
 * FU-CONTACT-EDIT-DOOR, part 2: a refused edit must not look like a saved one.
 *
 * The api client answers a refusal as { data: null, error, status, rawError } and does not throw. The full form's
 * edit branch (hooks/use-contact-actions.ts, behind the Customers list panel and the kanban modal) awaited
 * updateContact, ignored the answer, closed the form and said "Contact updated": a phone or an email another
 * customer holds (409), an email the server does not accept (400) and a permission refusal (403) all read as saved,
 * and nothing was. The panel's status change did the same. The create branch beside it was repaired earlier (the
 * failure kit's showRefusal); the edit paths now answer the same way, with the reason in plain words.
 *
 * Real here: useContactActions, the contact form, the shared edit module and the failure kit. Mocked: updateContact
 * (the answers under test), the toast (to read what was said) and the router.
 *
 * Cases tagged RED-BEFORE fail on the packet's source base.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Contact, ContactDetail } from "@/lib/client";

const updateContact = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, back: () => {}, forward: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
    dismiss: vi.fn(),
  }),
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
  id: "c_1", businessId: BUSINESS, firstName: "Cara", lastName: "Mohan", email: "cara@example.test",
  phone: "+18685550101", status: "LEAD", tags: [], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as Contact;
const DETAIL = { contact: STORED, events: [], notes: [], tasks: [], customFieldValues: [] } as unknown as ContactDetail;

const loadContacts = vi.fn(async () => {});
const loadDetail = vi.fn(async () => {});
const loadFlowData = vi.fn(async () => {});

/** The Customers screen's edit wiring, without the list around it: the hook, its Edit door and the form it opens. */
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
      <p data-testid="row-status">{contacts[0].status}</p>
      <p data-testid="panel-status">{detail?.contact?.status}</p>
      <button onClick={actions.handleEditContact}>Edit</button>
      <button onClick={() => void actions.handleUpdateStatus("PROSPECT")}>Mark prospect</button>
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

function field(id: string): HTMLInputElement {
  return document.getElementById(`contact-form-${id}`) as HTMLInputElement;
}

/** Open the edit form, type a new first name and phone, and press Save Changes. */
async function editAndSave() {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByText("Edit Contact");
  fireEvent.change(field("firstName"), { target: { value: "Carla" } });
  fireEvent.change(field("phone"), { target: { value: "+18685550202" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  });
  await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

/** What the screen said went wrong: the first argument of every error toast. */
function refusalsSaid(): string[] {
  return toastError.mock.calls.map((call) => String(call[0]));
}

function expectStillOpenAndUnsaved() {
  expect(toastSuccess).not.toHaveBeenCalled();
  expect(screen.getByText("Edit Contact")).toBeInTheDocument();
  expect(field("firstName").value).toBe("Carla");
  expect(field("phone").value).toBe("+18685550202");
  expect(loadContacts).not.toHaveBeenCalled();
}

function refused(status: number, message: string | string[], code?: string) {
  const error = Array.isArray(message) ? message.join("; ") : message;
  return { data: null, error, status, rawError: { statusCode: status, message, ...(code ? { code } : {}) } };
}

beforeEach(() => {
  window.localStorage.setItem("kf_business_id", BUSINESS);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  updateContact.mockReset();
  window.localStorage.clear();
});

describe("Customers > edit a contact (the full form): a refused save says why and keeps the form", () => {
  it("RED-BEFORE: 409, the phone is another customer's: no 'Contact updated', the form stays open with what was typed, and the reason is the phone", async () => {
    updateContact.mockResolvedValue(refused(409, "A contact with this phone number already exists in this business", "contact_phone_taken"));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["Another customer already has this phone number. Nothing was saved."]);
  });

  it("RED-BEFORE: 409, the email is another customer's: the reason is the email", async () => {
    updateContact.mockResolvedValue(refused(409, "A contact with this email already exists in this business", "contact_email_taken"));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["Another customer already has this email address. Nothing was saved."]);
  });

  it("RED-BEFORE: 400, the server does not accept the email: the reason is the email, in plain words", async () => {
    updateContact.mockResolvedValue(refused(400, ["email must be an email"]));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["That email address is not valid. Check it and save again."]);
  });

  it("RED-BEFORE: 400, any other validation refusal: the server's words, not a success", async () => {
    updateContact.mockResolvedValue(refused(400, ["firstName must be shorter than or equal to 100 characters"]));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["firstName must be shorter than or equal to 100 characters"]);
  });

  it("RED-BEFORE: 403, the member has no crm write: the reason names the access needed and says to ask the owner", async () => {
    updateContact.mockResolvedValue(refused(403, "Insufficient permissions: crm requires write access (you have read)"));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError.mock.calls[0][0]).toBe(
      "You can't edit customers in this business: it needs crm write access. Insufficient permissions: crm requires write access (you have read)",
    );
    expect(toastError.mock.calls[0][1]).toMatchObject({ description: "Ask the owner for access." });
  });

  it("RED-BEFORE: 403, the member may only edit customers they own: the server's words", async () => {
    updateContact.mockResolvedValue(refused(403, "You can only edit contacts you own"));
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["You can only edit contacts you own"]);
  });

  it("RED-BEFORE: a refusal with no words (a proxy error over HTTP/2) is still a failure, in the kit's words", async () => {
    updateContact.mockResolvedValue({ data: null, error: "", status: 502 });
    await editAndSave();
    expectStillOpenAndUnsaved();
    expect(refusalsSaid()).toEqual(["Couldn't edit customers."]);
  });

  it("CONTROL: a save the server accepts closes the form, says 'Contact updated' and re-reads the list and the customer", async () => {
    updateContact.mockResolvedValue({ data: { ...STORED, firstName: "Carla" }, error: null });
    await editAndSave();
    await waitFor(() => expect(screen.queryByText("Edit Contact")).not.toBeInTheDocument());
    expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
    expect(toastError).not.toHaveBeenCalled();
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadDetail).toHaveBeenCalledWith("c_1");
  });
});

describe("Customers > the panel's status change: a refused change is not shown as made", () => {
  async function markProspect() {
    render(<Harness />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark prospect" }));
    });
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  }

  it("RED-BEFORE: 403: no 'Status updated', the row and the panel keep the stored status, and the reason is said", async () => {
    updateContact.mockResolvedValue(refused(403, "Insufficient permissions: crm requires write access (you have read)"));
    await markProspect();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByTestId("row-status").textContent).toBe("LEAD");
    expect(screen.getByTestId("panel-status").textContent).toBe("LEAD");
    expect(refusalsSaid()).toEqual([
      "You can't edit customers in this business: it needs crm write access. Insufficient permissions: crm requires write access (you have read)",
    ]);
  });

  it("CONTROL: an accepted change shows the new status and says 'Status updated'", async () => {
    updateContact.mockResolvedValue({ data: { ...STORED, status: "PROSPECT" }, error: null });
    await markProspect();
    expect(toastSuccess).toHaveBeenCalledWith("Status updated");
    expect(screen.getByTestId("row-status").textContent).toBe("PROSPECT");
    expect(screen.getByTestId("panel-status").textContent).toBe("PROSPECT");
  });
});

/**
 * Hardening 3: the reason is in the form too. While the form is open every sibling of it under <body> is
 * aria-hidden, the toast region included, so a toast alone is not announced; and the toast goes away while the field
 * it names may be scrolled out of sight. The form shows the reason beside Save in a role="alert" inside the dialog,
 * and for a phone or an email it marks that field invalid, says why under it, and brings it into view.
 */
describe("Customers > edit a contact (the full form): the reason is shown in the form", () => {
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) { scrolled.push(this); };
  });

  const dialog = () => screen.getByRole("dialog", { name: /edit contact/i });
  const inlineAlert = () => within(dialog()).getByTestId("contact-form-refusal");
  const describedBy = (input: HTMLElement) => document.getElementById(input.getAttribute("aria-describedby") ?? "none");

  it("RED-BEFORE: 409 phone: an alert inside the dialog says why; the phone field is marked invalid, says why, and is brought into view", async () => {
    updateContact.mockResolvedValue(refused(409, "A contact with this phone number already exists in this business", "contact_phone_taken"));
    await editAndSave();
    expect(inlineAlert()).toHaveAttribute("role", "alert");
    expect(inlineAlert()).toHaveTextContent("Another customer already has this phone number. Nothing was saved.");
    expect(inlineAlert().closest("[aria-hidden='true']")).toBeNull();
    expect(field("phone")).toHaveAttribute("aria-invalid", "true");
    expect(describedBy(field("phone"))).toHaveTextContent("Another customer already has this phone number.");
    expect(scrolled).toContain(field("phone"));
    // The caret is put in the field the refusal names (repair round, item 7).
    expect(document.activeElement).toBe(field("phone"));
    expect(field("email")).not.toHaveAttribute("aria-invalid");
    // The toast stays.
    expect(refusalsSaid()).toEqual(["Another customer already has this phone number. Nothing was saved."]);
  });

  it("RED-BEFORE: 409 email: the email field is the one marked", async () => {
    updateContact.mockResolvedValue(refused(409, "A contact with this email already exists in this business", "contact_email_taken"));
    await editAndSave();
    expect(inlineAlert()).toHaveTextContent("Another customer already has this email address. Nothing was saved.");
    expect(field("email")).toHaveAttribute("aria-invalid", "true");
    expect(describedBy(field("email"))).toHaveTextContent("Another customer already has this email address.");
    expect(scrolled).toContain(field("email"));
    expect(document.activeElement).toBe(field("email"));
    expect(field("phone")).not.toHaveAttribute("aria-invalid");
  });

  it("RED-BEFORE: 400 email: the email field is marked as not valid", async () => {
    updateContact.mockResolvedValue(refused(400, ["email must be an email"]));
    await editAndSave();
    expect(inlineAlert()).toHaveTextContent("That email address is not valid. Check it and save again.");
    expect(field("email")).toHaveAttribute("aria-invalid", "true");
    expect(describedBy(field("email"))).toHaveTextContent("This email address is not valid.");
  });

  it("RED-BEFORE: 403: the alert gives the reason and no field is marked", async () => {
    updateContact.mockResolvedValue(refused(403, "Insufficient permissions: crm requires write access (you have read)"));
    await editAndSave();
    expect(inlineAlert()).toHaveTextContent("You can't edit customers in this business: it needs crm write access.");
    expect(inlineAlert()).toHaveTextContent("Ask the owner for access.");
    expect(dialog().querySelectorAll("[aria-invalid='true']")).toHaveLength(0);
    expect(scrolled).toEqual([]);
  });

  it("RED-BEFORE: typing in the marked field removes its mark; a save the server then accepts removes the alert and closes the form", async () => {
    updateContact.mockResolvedValueOnce(refused(409, "A contact with this phone number already exists in this business", "contact_phone_taken"));
    await editAndSave();
    expect(field("phone")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(field("phone"), { target: { value: "+18685550203" } });
    await waitFor(() => expect(field("phone")).not.toHaveAttribute("aria-invalid"));
    updateContact.mockResolvedValueOnce({ data: { ...STORED }, error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    await waitFor(() => expect(screen.queryByText("Edit Contact")).not.toBeInTheDocument());
    expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
  });

  it("CONTROL: before any save there is no alert in the form", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByText("Edit Contact");
    expect(within(dialog()).queryByTestId("contact-form-refusal")).toBeNull();
  });
});
