/**
 * FU-CONTACT-EDIT-DOOR, hardening 6 and 7: what the customer's page shows around its re-read.
 *
 * 6. The page keeps the customer it has while it reads them again. After the selected business changed (here or in
 *    another tab) that re-read answers 404, or 403 for a business the member is not in, and the page went on showing
 *    the previous business's customer under the error nobody saw. Now the page reads again when the business changes,
 *    and a re-read answered "no such customer" or "no access" takes the customer off the screen and shows the page's
 *    own not-found or no-access state. A re-read that merely failed (the network, a 500) keeps what is shown.
 * 7. Edit pressed after a save, before the re-read answered, opened the form from the values read on arrival: the
 *    member saw their save undone. The form never shows values from before the save now, whether the re-read is
 *    slow, or fails.
 *
 * Real here: the detail provider, the header, the contact form and the shared edit module. Mocked: lib/client (a
 * one-contact server), the router and the toast. Cases tagged RED-BEFORE fail before the fix.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A busy runner, made deterministic: React's scheduler (which posts its tasks with setImmediate under Node, captured
 * when React loads) runs each task 4 ms late, on the real clock (so tests that fake setTimeout do not freeze it). On CI
 * the edit form's effect cleanup, which takes aria-hidden off the page, sometimes ran after the test's next assertion
 * (FU-WEB-CONTACT-REREAD-ARIA-RACE); here it always does, so a test that asserts on the next tick fails every run.
 */
vi.hoisted(() => {
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setImmediate = ((cb: (...a: unknown[]) => void, ...a: unknown[]) =>
    realSetTimeout(() => cb(...a), 4)) as unknown as typeof globalThis.setImmediate;
});

type Row = Record<string, unknown>;
const server = vi.hoisted(() => ({ row: {} as Record<string, unknown> }));
const updateContact = vi.fn();
const fetchContactDetail = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("next/navigation", () => ({ useParams: () => ({ contactId: "c_1" }) }));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a), warning: vi.fn() }),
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

import ContactHeader from "../contact-header";
import { ContactDetailProvider } from "../contact-detail-context";
import * as contactEditModule from "@/components/contacts/contact-edit";

/** How long a door waits for its re-read after an accepted save (the module's bound; 4 s if it names none yet). */
const REREAD_WAIT_MS = (contactEditModule as unknown as { REREAD_WAIT_MS?: number }).REREAD_WAIT_MS ?? 4000;

function Page() {
  return (
    <ContactDetailProvider contactId="c_1">
      <ContactHeader />
    </ContactDetailProvider>
  );
}
const detailOf = (row: Row) => ({ contact: { ...row }, events: [], notes: [], tasks: [], customFieldValues: [] });
const refusedRead = (status: number, error: string) => ({ data: null, error, status, rawError: { statusCode: status, message: error } });
const field = (id: string) => document.getElementById(`contact-form-${id}`) as HTMLInputElement;

async function renderPage() {
  render(<Page />);
  await screen.findByRole("heading", { name: "Tessa Quill" });
}
/** Change the status from the header's menu: an accepted save, after which the page reads the customer again. */
async function pickProspect() {
  fireEvent.click(screen.getByRole("button", { name: "Lead" }));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Prospect" })); });
}
const unavailable = () => document.querySelector('[data-testid="contact-unavailable"]') as HTMLElement | null;

beforeEach(() => {
  server.row = {
    id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
    phone: "+18685550101", status: "LEAD", tags: [], createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
  };
  fetchContactDetail.mockImplementation(async () => ({ data: detailOf(server.row), error: null }));
  updateContact.mockImplementation(async (input: Row) => {
    const { businessId: _b, contactId: _c, ...changes } = input;
    server.row = { ...server.row, ...changes };
    return { data: { ...server.row }, error: null, status: 200 };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fetchContactDetail.mockReset();
  updateContact.mockReset();
});

describe("6. a re-read answered 'no such customer' or 'no access' takes the customer off the screen", () => {
  it("RED-BEFORE: 404 on the re-read: the customer is gone and the page says not found", async () => {
    await renderPage();
    fetchContactDetail.mockImplementation(async () => refusedRead(404, "Contact not found"));
    await pickProspect();
    await waitFor(() => expect(unavailable()?.dataset.state).toBe("not_found"));
    expect(screen.queryByRole("heading", { name: "Tessa Quill" })).toBeNull();
    expect(screen.queryByText("tessa@example.test")).toBeNull();
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
  });

  it("RED-BEFORE: 403 on the re-read: the customer is gone and the page says no access", async () => {
    await renderPage();
    fetchContactDetail.mockImplementation(async () => refusedRead(403, "You are not a member of this business"));
    await pickProspect();
    await waitFor(() => expect(unavailable()?.dataset.state).toBe("denied"));
    expect(screen.queryByRole("heading", { name: "Tessa Quill" })).toBeNull();
    expect(screen.queryByText("+18685550101")).toBeNull();
  });

  it("RED-BEFORE: the business changes in this tab: the page reads again, and a 404 takes the customer off the screen", async () => {
    await renderPage();
    expect(fetchContactDetail).toHaveBeenCalledTimes(1);
    fetchContactDetail.mockImplementation(async () => refusedRead(404, "Contact not found"));
    await act(async () => { window.dispatchEvent(new CustomEvent("kf:business-changed", { detail: { businessId: "biz_2" } })); });
    await waitFor(() => expect(unavailable()?.dataset.state).toBe("not_found"));
    expect(fetchContactDetail).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("heading", { name: "Tessa Quill" })).toBeNull();
  });

  it("RED-BEFORE: the business changes in another tab (storage): the page reads again", async () => {
    await renderPage();
    fetchContactDetail.mockImplementation(async () => refusedRead(403, "You are not a member of this business"));
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: "kf_business_id", newValue: "biz_2" })); });
    await waitFor(() => expect(unavailable()?.dataset.state).toBe("denied"));
    expect(screen.queryByRole("heading", { name: "Tessa Quill" })).toBeNull();
  });

  it("another key changing in storage reads nothing", async () => {
    await renderPage();
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: "kf_theme", newValue: "dark" })); });
    expect(fetchContactDetail).toHaveBeenCalledTimes(1);
  });

  it("a re-read that only failed (500) keeps the customer on screen", async () => {
    await renderPage();
    fetchContactDetail.mockImplementation(async () => refusedRead(500, "Internal server error"));
    await pickProspect();
    await waitFor(() => expect(fetchContactDetail).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getByRole("heading", { name: "Tessa Quill" })).toBeInTheDocument();
    expect(unavailable()).toBeNull();
  });

  it("a re-read that throws keeps the customer on screen", async () => {
    await renderPage();
    fetchContactDetail.mockImplementation(async () => { throw new Error("network"); });
    await pickProspect();
    await waitFor(() => expect(fetchContactDetail).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getByRole("heading", { name: "Tessa Quill" })).toBeInTheDocument();
  });
});

describe("7. the form never shows values from before a save", () => {
  /** Save a new first name while the re-read is held; answers the function that lets the re-read answer. */
  async function saveRenameWithReadHeld(answer: () => unknown) {
    await renderPage();
    let release: () => void = () => {};
    fetchContactDetail.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(answer()); }));
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save Changes" })); });
    await waitFor(() => expect(updateContact).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(fetchContactDetail).toHaveBeenCalledTimes(2));
    return () => act(async () => { release(); await new Promise((resolve) => setTimeout(resolve, 20)); });
  }
  /** The form's first name, opening the form first when it is not open. */
  async function firstNameInForm(): Promise<string> {
    if (!screen.queryByText("Edit Contact")) {
      fireEvent.click(screen.getByRole("button", { name: /edit/i }));
      await screen.findByText("Edit Contact");
    }
    return field("firstName").value;
  }

  it("RED-BEFORE: while the re-read is in flight, the form holds the saved name", async () => {
    const release = await saveRenameWithReadHeld(() => ({ data: detailOf(server.row), error: null }));
    expect(await firstNameInForm()).toBe("Tamsin");
    await release();
  });

  it("after the re-read answered, the form is closed, the header shows the saved name and Edit opens from it", async () => {
    const release = await saveRenameWithReadHeld(() => ({ data: detailOf(server.row), error: null }));
    await release();
    await waitFor(() => expect(screen.queryByText("Edit Contact")).toBeNull());
    // The form leaves the DOM first; its effect cleanup gives the page back to the accessibility tree a task later.
    expect(await screen.findByRole("heading", { name: "Tamsin Quill" })).toBeInTheDocument();
    expect(await firstNameInForm()).toBe("Tamsin");
  });

  it("RED-BEFORE: when the re-read fails (500), the header and a reopened form still show the saved name", async () => {
    const release = await saveRenameWithReadHeld(() => refusedRead(500, "Internal server error"));
    await release();
    await waitFor(() => expect(screen.queryByText("Edit Contact")).toBeNull());
    // The form leaves the DOM first; its effect cleanup gives the page back to the accessibility tree a task later.
    expect(await screen.findByRole("heading", { name: "Tamsin Quill" })).toBeInTheDocument();
    expect(await firstNameInForm()).toBe("Tamsin");
    expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
  });
});
/**
 * Repair round, item 6, on the customer's page: a re-read that never answers. The save was accepted; the form must
 * not sit on "Saving..." for ever, nor ask whether to discard what is already saved.
 */
describe("7b. a re-read that never answers", () => {
  async function saveRenameWithReadHung() {
    await renderPage();
    fetchContactDetail.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    await screen.findByText("Edit Contact");
    fireEvent.change(field("firstName"), { target: { value: "Tamsin" } });
  }

  it("RED-BEFORE (repair 6): the form closes after the bounded wait; the header and a reopened form show the saved name", async () => {
    await saveRenameWithReadHung();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(50); });
      expect(updateContact).toHaveBeenCalledTimes(1);
      expect(toastSuccess).toHaveBeenCalledWith("Contact updated");
      // The header behind the open form (hidden from the accessibility tree while the dialog is up) has the saved name.
      expect(screen.getByRole("heading", { name: "Tamsin Quill", hidden: true })).toBeInTheDocument();
      expect(screen.queryByText("Edit Contact")).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(REREAD_WAIT_MS - 100); });
      expect(screen.queryByText("Edit Contact")).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      // The door has let go of the form: Save is live again on its way out (the exit animation runs on real time).
      expect((screen.getByRole("button", { name: /Save Changes|Saving/, hidden: true }) as HTMLButtonElement).textContent).toBe("Save Changes");
    } finally {
      vi.useRealTimers();
    }
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
    expect(screen.queryByText("Edit Contact")).toBeNull();
    expect(screen.getByRole("heading", { name: "Tamsin Quill" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    await screen.findByText("Edit Contact");
    await waitFor(() => expect(field("firstName").value).toBe("Tamsin"));
  });

  it("RED-BEFORE (repair 6): Cancel during the wait closes the form without asking to discard", async () => {
    await saveRenameWithReadHung();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save Changes" })); });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Contact updated"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("You have unsaved changes. Discard?")).toBeNull();
    // The form leaves through its exit animation, well inside the bounded wait.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
    expect(REREAD_WAIT_MS).toBeGreaterThan(1500);
    expect(screen.queryByText("Edit Contact")).toBeNull();
    expect(screen.getByRole("heading", { name: "Tamsin Quill" })).toBeInTheDocument();
  });

  it("RED-BEFORE (repair 5): Save cannot be pressed again during the wait: one PATCH", async () => {
    await saveRenameWithReadHung();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save Changes" })); });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Contact updated"));
    const button = screen.getByRole("button", { name: /Save Changes|Saving/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await act(async () => { fireEvent.submit(button.closest("form")!); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(updateContact).toHaveBeenCalledTimes(1);
  });
});
