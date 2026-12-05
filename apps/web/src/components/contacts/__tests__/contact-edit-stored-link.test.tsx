/**
 * FU-CONTACT-EDIT-DOOR, repair B2: a stored link that is not a URL does not block other edits.
 *
 * The three link boxes (LinkedIn, Instagram, Twitter) were type="url" on a form the browser checks itself. A customer
 * whose stored Instagram entry is a handle ("@name": an import, the API) could not be renamed: the browser refused
 * the whole form for a box nobody had touched, with its own bubble and nothing else. It is the email case over
 * again. On an edit the link boxes are now text boxes with the URL keyboard, and a link is checked, in the form's
 * own words under the box, only when the member changed it. The add form is as it was, and that is held here too.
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

const STORED = {
  id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
  phone: "+18685550101", status: "LEAD", tags: [], custom: { instagramUrl: "@tessaquill.example" },
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as ContactRecord;

const LINK_REFUSAL = "Enter the full link, starting with https://";

function jsonResponse(body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: true, status: 200, statusText: "", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}
async function openEdit() {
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
const field = (id: string) => document.getElementById(`contact-form-${id}`) as HTMLInputElement;
async function save() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a stored link that is not a URL", () => {
  it("RED-BEFORE: is shown as stored, in a text box with the URL keyboard", async () => {
    await openEdit();
    for (const id of ["linkedinUrl", "instagramUrl", "twitterUrl"]) {
      expect(field(id).type).toBe("text");
      expect(field(id).getAttribute("inputmode")).toBe("url");
    }
    expect(field("instagramUrl").value).toBe("@tessaquill.example");
  });

  it("RED-BEFORE: only the first name changed: Save sends the name, and nothing about the link", async () => {
    const { onSubmit, sent } = await openEdit();
    fireEvent.change(field("firstName"), { target: { value: "Tess" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ firstName: "Tess" });
    expect(screen.queryByText(LINK_REFUSAL)).toBeNull();
  });

  it("RED-BEFORE: a link changed to something that is not a URL is refused under its box, and nothing is submitted", async () => {
    const { onSubmit } = await openEdit();
    fireEvent.change(field("instagramUrl"), { target: { value: "@tamsin.example" } });
    await save();
    expect(await screen.findByText(LINK_REFUSAL)).toBeInTheDocument();
    expect(field("instagramUrl").getAttribute("aria-invalid")).toBe("true");
    const describedBy = field("instagramUrl").getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe(LINK_REFUSAL);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: a link changed to a URL is saved, beside the untouched ones", async () => {
    const { onSubmit, sent } = await openEdit();
    fireEvent.change(field("instagramUrl"), { target: { value: "https://example.test/tessa" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ custom: { instagramUrl: "https://example.test/tessa" } });
  });

  it("RED-BEFORE: another link added while the stored one stays as it is", async () => {
    const { onSubmit, sent } = await openEdit();
    fireEvent.change(field("linkedinUrl"), { target: { value: "https://example.test/in/tessa" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ custom: { instagramUrl: "@tessaquill.example", linkedinUrl: "https://example.test/in/tessa" } });
  });

  it("RED-BEFORE: a link emptied is saved", async () => {
    const { onSubmit, sent } = await openEdit();
    fireEvent.change(field("instagramUrl"), { target: { value: "" } });
    await save();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(sent[0]).toEqual({ custom: {} });
  });
});

describe("the add form is as it was", () => {
  it("its email boxes are type=email and its link boxes type=url: the browser checks a new customer's as before", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    render(<ContactForm onSubmit={async () => true} onCancel={() => {}} businessId="biz_1" />);
    await screen.findByText("Add New Contact");
    // The add form opens with its later sections closed.
    fireEvent.click(screen.getByRole("button", { name: /Alternate Contact/i }));
    fireEvent.click(screen.getByRole("button", { name: /Social Links/i }));
    const emails = Array.from(document.querySelectorAll<HTMLInputElement>('input[placeholder="john@example.com"], input[placeholder="alternate@example.com"]'));
    const links = Array.from(document.querySelectorAll<HTMLInputElement>('input[placeholder^="https://"]'));
    expect(emails).toHaveLength(2);
    expect(links).toHaveLength(3);
    for (const box of emails) expect(box.type).toBe("email");
    for (const box of links) expect(box.type).toBe("url");
  });
});
