/**
 * FU-CONTACT-EDIT-DOOR, hardening 1: the WhatsApp number follows the phone when they were the same.
 *
 * A customer made in the web usually holds the same number as phone and as WhatsApp number (the add form fills one
 * from the other), and every sender prefers the WhatsApp number. An edit that replaced or emptied the phone sent only
 * `phone`, so invoices and reminders kept going to the old number, which may by then be someone else's. When the two
 * were one number as the form opened and the member changes or empties the phone without touching the WhatsApp field,
 * the same change is sent for `whatsappNumber`, and the form says so under the phone and shows the WhatsApp field in
 * step. When they differed, or the member edited the WhatsApp field themselves, exactly what they did is sent.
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

function stored(over: Record<string, unknown> = {}): ContactRecord {
  return {
    id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
    phone: "+18685550101", whatsappNumber: "+18685550101", status: "LEAD", tags: [],
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    ...over,
  } as unknown as ContactRecord;
}

function updateFor(contact: ContactRecord, changes: Partial<ContactFormData>) {
  const edit = openContactEdit(contact, null);
  return contactUpdateOf(edit, { ...edit.initialValues, ...changes });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("what is sent (the shared edit module)", () => {
  it("RED-BEFORE: the two were one number; a new phone is sent for the WhatsApp number too", () => {
    expect(updateFor(stored(), { phone: "+18685550199" })).toEqual({ phone: "+18685550199", whatsappNumber: "+18685550199" });
  });

  it("RED-BEFORE: one number written two ways still counts as the same", () => {
    const contact = stored({ phone: "868-555-0101", whatsappNumber: "+1 868 555 0101" });
    expect(updateFor(contact, { phone: "868 555 0199" })).toEqual({ phone: "868 555 0199", whatsappNumber: "868 555 0199" });
  });

  it("RED-BEFORE: the two were one number; an emptied phone empties the WhatsApp number too", () => {
    expect(updateFor(stored(), { phone: "" })).toEqual({ phone: null, whatsappNumber: null });
  });

  it("CONTROL: they differed as the form opened; only the phone is sent", () => {
    expect(updateFor(stored({ whatsappNumber: "+18685550300" }), { phone: "+18685550199" })).toEqual({ phone: "+18685550199" });
    expect(updateFor(stored({ whatsappNumber: "+18685550300" }), { phone: "" })).toEqual({ phone: null });
  });

  it("CONTROL: no WhatsApp number as the form opened; only the phone is sent", () => {
    expect(updateFor(stored({ whatsappNumber: null }), { phone: "+18685550199" })).toEqual({ phone: "+18685550199" });
  });

  it("CONTROL: the member typed a WhatsApp number of their own; exactly that is sent", () => {
    expect(updateFor(stored(), { phone: "+18685550199", whatsappNumber: "+18685550300" })).toEqual({
      phone: "+18685550199", whatsappNumber: "+18685550300",
    });
  });

  it("CONTROL: the member emptied the WhatsApp number and changed the phone; the WhatsApp number is cleared, not copied", () => {
    expect(updateFor(stored(), { phone: "+18685550199", whatsappNumber: "" })).toEqual({ phone: "+18685550199", whatsappNumber: null });
  });

  it("CONTROL: the phone is unchanged; nothing is sent for either", () => {
    expect(updateFor(stored(), { firstName: "Tess" })).toEqual({ firstName: "Tess" });
  });
});

describe("what the form shows", () => {
  function jsonResponse(body: unknown): Response {
    const text = JSON.stringify(body);
    return { ok: true, status: 200, statusText: "", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
  }

  async function openForm(contact: ContactRecord) {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const edit = openContactEdit(contact, null);
    const submitted: ContactFormData[] = [];
    render(
      <ContactForm
        onSubmit={async (data) => { submitted.push(data); return true; }}
        onCancel={() => {}}
        initialValues={edit.initialValues}
        businessId="biz_1"
      />,
    );
    await screen.findByText("Edit Contact");
    return { edit, submitted };
  }

  const phone = () => document.getElementById("contact-form-phone") as HTMLInputElement;
  const whatsapp = () => document.getElementById("contact-form-whatsappNumber") as HTMLInputElement;

  async function save() {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
  }

  it("RED-BEFORE: changing the phone says the WhatsApp number will change too, shows it in step, and submits it", async () => {
    const { edit, submitted } = await openForm(stored());
    expect(screen.queryByText("WhatsApp number will change too")).not.toBeInTheDocument();
    fireEvent.change(phone(), { target: { value: "+18685550199" } });
    expect(await screen.findByText("WhatsApp number will change too")).toBeInTheDocument();
    await waitFor(() => expect(whatsapp().value).toBe("+18685550199"));
    await save();
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(contactUpdateOf(edit, submitted[0])).toEqual({ phone: "+18685550199", whatsappNumber: "+18685550199" });
  });

  it("RED-BEFORE: emptying the phone says the WhatsApp number will be removed too", async () => {
    await openForm(stored());
    fireEvent.change(phone(), { target: { value: "" } });
    expect(await screen.findByText("WhatsApp number will be removed too")).toBeInTheDocument();
    await waitFor(() => expect(whatsapp().value).toBe(""));
  });

  it("RED-BEFORE: once the member types in the WhatsApp field it is theirs: no line, no copy", async () => {
    const { edit, submitted } = await openForm(stored());
    fireEvent.change(whatsapp(), { target: { value: "+18685550300" } });
    fireEvent.change(phone(), { target: { value: "+18685550199" } });
    await save();
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(screen.queryByText("WhatsApp number will change too")).not.toBeInTheDocument();
    expect(contactUpdateOf(edit, submitted[0])).toEqual({ phone: "+18685550199", whatsappNumber: "+18685550300" });
  });

  it("CONTROL: they differed as the form opened: no line, the WhatsApp field keeps its number", async () => {
    const { edit, submitted } = await openForm(stored({ whatsappNumber: "+18685550300" }));
    fireEvent.change(phone(), { target: { value: "+18685550199" } });
    await save();
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(screen.queryByText("WhatsApp number will change too")).not.toBeInTheDocument();
    expect(contactUpdateOf(edit, submitted[0])).toEqual({ phone: "+18685550199" });
  });
});
