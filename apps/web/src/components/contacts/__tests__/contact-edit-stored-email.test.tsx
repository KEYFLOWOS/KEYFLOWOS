/**
 * FU-CONTACT-EDIT-DOOR, hardening 5: a stored email the form's own check would refuse does not block other edits.
 *
 * The server accepts some addresses the web check does not (a quoted local part, for one), and imports and older
 * versions stored what they stored. The edit form checked the email on every save, so a customer holding such an
 * address could not be renamed: Save answered "Invalid email" for a field nobody had touched, and a save sends only
 * what changed in any case. The check now runs on an email the member changed; the stored one is left alone.
 *
 * Real here: the shared edit module and the contact form. Mocked: fetch (the form's custom field definitions).
 * Cases tagged RED-BEFORE fail before the fix.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContactDetail } from "@/lib/client";
import { contactUpdateOf, openContactEdit } from "../contact-edit";
import { ContactForm, type ContactFormData } from "../contact-form";

type ContactRecord = NonNullable<ContactDetail["contact"]>;

/** An address the server holds and the web check refuses: a quoted local part, on a reserved domain. */
const QUOTED = '"front desk"@example.test';

const STORED = {
  id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: QUOTED, secondaryEmail: QUOTED,
  phone: "+18685550101", status: "LEAD", tags: [], custom: {},
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as ContactRecord;

function jsonResponse(body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: true, status: 200, statusText: "", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}

/** Open the edit form on the stored customer; answers what a save sends (the changed fields), or null when none ran. */
async function openForm() {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
  const edit = openContactEdit(STORED, null);
  const sent: Array<Record<string, unknown>> = [];
  const onSubmit = vi.fn(async (data: ContactFormData) => {
    sent.push(contactUpdateOf(edit, data) as Record<string, unknown>);
    return true;
  });
  render(<ContactForm onSubmit={onSubmit} onCancel={() => {}} initialValues={edit.initialValues} businessId="biz_1" />);
  await screen.findByText("Edit Contact");
  return { onSubmit, sent };
}
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
async function save() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a stored email the web check would refuse", () => {
  it("is shown as it is stored", async () => {
    await openForm();
    expect(field("contact-form-email").value).toBe(QUOTED);
  });

  it("RED-BEFORE: a rename is saved, and only the name is sent", async () => {
    const { onSubmit, sent } = await openForm();
    fireEvent.change(field("contact-form-firstName"), { target: { value: "Tess" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ firstName: "Tess" });
    expect(screen.queryByText("Invalid email")).toBeNull();
  });

  it("an email changed to one the check refuses is still refused, and nothing is submitted", async () => {
    const { onSubmit } = await openForm();
    fireEvent.change(field("contact-form-email"), { target: { value: '"back desk"@example.test' } });
    await save();
    expect(await screen.findAllByText("Invalid email")).not.toHaveLength(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: an email changed to a good one is saved", async () => {
    const { onSubmit, sent } = await openForm();
    fireEvent.change(field("contact-form-email"), { target: { value: "desk@example.test" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ email: "desk@example.test" });
  });

  it("RED-BEFORE: an email changed and then typed back to the stored one is left alone", async () => {
    const { onSubmit, sent } = await openForm();
    fireEvent.change(field("contact-form-email"), { target: { value: "desk@example.test" } });
    fireEvent.change(field("contact-form-email"), { target: { value: QUOTED } });
    fireEvent.change(field("contact-form-firstName"), { target: { value: "Tess" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ firstName: "Tess" });
  });
});

describe("a new customer", () => {
  it("is still checked: the same address typed into the add form is refused", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const onSubmit = vi.fn(async () => true);
    render(<ContactForm onSubmit={onSubmit} onCancel={() => {}} businessId="biz_1" />);
    fireEvent.change(field("contact-form-firstName"), { target: { value: "Tess" } });
    fireEvent.change(field("contact-form-email"), { target: { value: QUOTED } });
    await act(async () => {
      fireEvent.submit(field("contact-form-email").closest("form")!);
    });
    expect(await screen.findAllByText("Invalid email")).not.toHaveLength(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
