/**
 * FU-CONTACT-EDIT-DOOR, part 3: what an edit sends.
 *
 * The edit form sent everything it held, as a create does. On an edit that is wrong five ways:
 *   (a) a field the member emptied was left out (`value || undefined`), so the server kept the old value and the
 *       screen said "Contact updated": an email, a phone, a company could not be removed;
 *   (b) `country` and `preferredChannel` were filled with "Trinidad" and "WhatsApp" when the customer had none, and
 *       written by the first edit of anything;
 *   (c) the form filled an empty WhatsApp number from the stored phone as it opened, so changing the phone of a
 *       customer with no WhatsApp number saved the OLD phone as their WhatsApp number;
 *   (d) the stored status was resent with every save, and a row still holding a legacy spelling ("CUSTOMER") was
 *       refused with a 400 whatever was edited;
 *   (e) is in lib/__tests__/validators-email.test.ts.
 * An edit now sends only what the member changed (contactUpdateOf); an emptied field is sent as null, which is how
 * the update route clears one (as "" for `source`, which it clears that way).
 *
 * Real here: the shared edit module, the contact form, lib/client's updateContact (for the wire body). Mocked: fetch.
 *
 * Cases tagged RED-BEFORE fail before the part 3 fix; so do the untagged cases that call contactUpdateOf, which does
 * not exist before it (they pin behaviour the fix must keep, not a defect of the source base).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { ContactDetail } from "@/lib/client";
import { updateContact } from "@/lib/client";
import { contactUpdateOf, openContactEdit, saveContactEdit } from "../contact-edit";
import { ContactForm, type ContactFormData } from "../contact-form";

type ContactRecord = NonNullable<ContactDetail["contact"]>;

function stored(over: Record<string, unknown> = {}): ContactRecord {
  return {
    id: "c_1", businessId: "biz_1", firstName: "Cara", lastName: "Mohan", email: "cara@example.test",
    phone: "+18685550101", status: "LEAD", tags: ["vip", "repeat"], source: "referral", companyName: "Mohan Bakes",
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
    ...over,
  } as unknown as ContactRecord;
}

/** The changed-fields body for `changes` typed over what the form opened with. */
function updateFor(contact: ContactRecord, changes: Partial<ContactFormData>, typed?: Record<string, unknown>) {
  const edit = openContactEdit(contact, null);
  return contactUpdateOf(edit, { ...edit.initialValues, ...changes }, typed);
}

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status < 300, status, statusText: "", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}

/** Stub fetch; answers 200 and records each PATCH body as it went on the wire. */
function stubWire() {
  const bodies: Array<Record<string, unknown>> = [];
  vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? "GET").toUpperCase() === "PATCH") bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return jsonResponse(200, { id: "c_1" });
  }));
  return bodies;
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-a");
  window.localStorage.setItem("kf_business_id", "biz_1");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("an edit sends only what changed", () => {
  it("RED-BEFORE: a new first name sends the first name and nothing else", () => {
    expect(updateFor(stored(), { firstName: "Carla" })).toEqual({ firstName: "Carla" });
  });

  it("RED-BEFORE: nothing changed sends nothing, and saveContactEdit does not call the server", async () => {
    const bodies = stubWire();
    const edit = openContactEdit(stored(), null);
    expect(contactUpdateOf(edit, { ...edit.initialValues })).toEqual({});
    expect(await saveContactEdit({ businessId: "biz_1", edit, formData: { ...edit.initialValues } })).toBe("unchanged");
    expect(bodies).toEqual([]);
  });

  it("RED-BEFORE: surrounding spaces are not a change; a changed value is sent trimmed", () => {
    expect(updateFor(stored(), { email: " cara@example.test " })).toEqual({});
    expect(updateFor(stored(), { email: " carla@example.test " })).toEqual({ email: "carla@example.test" });
  });

  it("RED-BEFORE: changed tags are sent as a list; the same tags retyped are not a change", () => {
    expect(updateFor(stored(), { tags: "vip,  repeat" })).toEqual({});
    expect(updateFor(stored(), { tags: "vip, wholesale" })).toEqual({ tags: ["vip", "wholesale"] });
    expect(updateFor(stored(), { tags: "" })).toEqual({ tags: [] });
  });

  it("RED-BEFORE: a ticked opt-in is sent alone", () => {
    expect(updateFor(stored(), { marketingOptIn: true })).toEqual({ marketingOptIn: true });
  });

  it("RED-BEFORE: saveContactEdit sends the changed fields for this customer and answers 'saved'", async () => {
    const bodies = stubWire();
    const edit = openContactEdit(stored(), null);
    const answer = await saveContactEdit({
      businessId: "biz_1", edit, formData: { ...edit.initialValues, firstName: "Carla", phone: "868 555 0299" },
    });
    expect(answer).toBe("saved");
    expect(bodies).toEqual([{ firstName: "Carla", phone: "868 555 0299" }]);
  });
});

describe("(a) an emptied field is sent, so the server clears it", () => {
  it("RED-BEFORE: an emptied email is sent as null", () => {
    expect(updateFor(stored(), { email: "" })).toEqual({ email: null });
  });

  it("RED-BEFORE: an emptied phone is sent as null", () => {
    expect(updateFor(stored(), { phone: "   " })).toEqual({ phone: null });
  });

  it("RED-BEFORE: emptied last name, company and address fields are sent as null", () => {
    const contact = stored({ city: "Arima", addressLine1: "1 Main Road", country: "Trinidad" });
    expect(updateFor(contact, { lastName: "", companyName: "", city: "", addressLine1: "", country: "" })).toEqual({
      lastName: null, companyName: null, city: null, addressLine1: null, country: null,
    });
  });

  it("RED-BEFORE: an emptied source is sent as an empty string (the route keeps a null source unchanged)", () => {
    expect(updateFor(stored(), { source: "" })).toEqual({ source: "" });
  });

  it("RED-BEFORE: a cleared select (age group, relationship, priority) is sent as null only when it was set", () => {
    expect(updateFor(stored({ priority: "HIGH" }), { priority: "" })).toEqual({ priority: null });
    expect(updateFor(stored(), { priority: "" })).toEqual({});
  });

  it("an emptied first name is never sent: the form requires one", () => {
    expect(updateFor(stored(), { firstName: " " })).toEqual({});
  });

  it("RED-BEFORE: on the wire, null reaches the server for an emptied email and phone", async () => {
    const bodies = stubWire();
    const edit = openContactEdit(stored(), null);
    await saveContactEdit({ businessId: "biz_1", edit, formData: { ...edit.initialValues, email: "", phone: "" } });
    expect(bodies).toEqual([{ email: null, phone: null }]);
  });

  it("CONTROL: updateContact still leaves out an empty-string email or phone from a caller that sends one", async () => {
    const bodies = stubWire();
    await updateContact({ businessId: "biz_1", contactId: "c_1", email: " ", phone: "", firstName: "Cara" });
    expect(bodies).toEqual([{ firstName: "Cara" }]);
  });
});

describe("(a) limit: the route cannot empty the internal note", () => {
  it("an emptied note is sent as null; when the answer still holds the note the member is told, not only 'updated'", async () => {
    const warned = vi.spyOn(toast, "warning").mockImplementation(() => "t");
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse(200, { id: "c_1", notesInternal: "call after 5" });
    }));
    const edit = openContactEdit(stored({ notesInternal: "call after 5" }), null);
    const outcome = await saveContactEdit({ businessId: "biz_1", edit, formData: { ...edit.initialValues, notesInternal: "" } });
    expect(bodies).toEqual([{ notesInternal: null }]);
    expect(outcome).toBe("saved");
    expect(warned).toHaveBeenCalledWith("The internal note could not be emptied. Everything else was saved.");
  });

  it("no warning once the server clears it (the answer holds no note)", async () => {
    const warned = vi.spyOn(toast, "warning").mockImplementation(() => "t");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, { id: "c_1", notesInternal: null })));
    const edit = openContactEdit(stored({ notesInternal: "call after 5" }), null);
    await saveContactEdit({ businessId: "biz_1", edit, formData: { ...edit.initialValues, notesInternal: "" } });
    expect(warned).not.toHaveBeenCalled();
  });
});

describe("(b) no default the member did not choose is written", () => {
  it("RED-BEFORE: a customer with no country or preferred channel opens with both empty", () => {
    const { initialValues } = openContactEdit(stored(), null);
    expect(initialValues.country).toBe("");
    expect(initialValues.preferredChannel).toBe("");
  });

  it("RED-BEFORE: renaming such a customer sends neither country nor preferredChannel", () => {
    const update = updateFor(stored(), { firstName: "Carla" });
    expect(update).not.toHaveProperty("country");
    expect(update).not.toHaveProperty("preferredChannel");
  });

  it("a stored country and channel are shown, and sent only when changed", () => {
    const contact = stored({ country: "Barbados", preferredChannel: "Email" });
    const { initialValues } = openContactEdit(contact, null);
    expect(initialValues.country).toBe("Barbados");
    expect(initialValues.preferredChannel).toBe("Email");
    expect(updateFor(contact, { preferredChannel: "SMS" })).toEqual({ preferredChannel: "SMS" });
  });

  it("RED-BEFORE: the edit form shows the channel of a customer with none as 'Not set', not as WhatsApp", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, [])));
    const edit = openContactEdit(stored(), null);
    render(<ContactForm onSubmit={async () => true} onCancel={() => {}} initialValues={edit.initialValues} businessId="biz_1" />);
    await screen.findByText("Edit Contact");
    const option = await screen.findByRole("option", { name: "Not set" });
    expect((option as HTMLOptionElement).selected).toBe(true);
  });
});

describe("(c) the WhatsApp number is not filled from the phone on an edit", () => {
  it("RED-BEFORE: changing the phone of a customer with no WhatsApp number submits an empty WhatsApp number and sends only the phone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, [])));
    const edit = openContactEdit(stored(), null);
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
    fireEvent.change(document.getElementById("contact-form-phone") as HTMLInputElement, { target: { value: "+18685550299" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0].whatsappNumber).toBe("");
    expect(contactUpdateOf(edit, submitted[0])).toEqual({ phone: "+18685550299" });
  });

  it("a WhatsApp number the member types is sent; one they empty is sent as null", () => {
    expect(updateFor(stored(), { whatsappNumber: "+18685550300" })).toEqual({ whatsappNumber: "+18685550300" });
    expect(updateFor(stored({ whatsappNumber: "+18685550300" }), { whatsappNumber: "" })).toEqual({ whatsappNumber: null });
  });
});

describe("(d) an unchanged status is not resent", () => {
  it("RED-BEFORE: renaming a customer whose stored status is a legacy spelling does not send the status", () => {
    expect(updateFor(stored({ status: "CUSTOMER" }), { firstName: "Carla" })).toEqual({ firstName: "Carla" });
  });

  it("RED-BEFORE: a status the member picks is sent", () => {
    expect(updateFor(stored({ status: "CUSTOMER" }), { status: "CLIENT" })).toEqual({ status: "CLIENT" });
    expect(updateFor(stored(), { status: "PROSPECT" })).toEqual({ status: "PROSPECT" });
  });

  it("RED-BEFORE: a customer with no stored status does not get LEAD written by a rename", () => {
    expect(updateFor(stored({ status: undefined }), { firstName: "Carla" })).toEqual({ firstName: "Carla" });
  });
});

describe("custom data: sent whole only when it changed, keeping what the form cannot show", () => {
  const custom = { linkedinUrl: "https://example.test/in/cara", loyaltyNo: "L-7", relationshipHealthOverride: { manual: true, value: "AT_RISK" } };

  it("RED-BEFORE: an entry that is not text is not offered as a custom field", () => {
    const { initialValues } = openContactEdit(stored({ custom }), null);
    expect(initialValues.customFields).toEqual([{ key: "loyaltyNo", value: "L-7" }]);
    expect(initialValues.linkedinUrl).toBe("https://example.test/in/cara");
  });

  it("RED-BEFORE: a rename does not send custom", () => {
    expect(updateFor(stored({ custom }), { firstName: "Carla" })).toEqual({ firstName: "Carla" });
  });

  it("RED-BEFORE: a changed link sends custom whole, the hidden entry kept as it was", () => {
    expect(updateFor(stored({ custom }), { instagramUrl: "https://example.test/cara" })).toEqual({
      custom: {
        relationshipHealthOverride: { manual: true, value: "AT_RISK" },
        linkedinUrl: "https://example.test/in/cara", instagramUrl: "https://example.test/cara", loyaltyNo: "L-7",
      },
    });
  });

  it("RED-BEFORE: emptying the only custom entry sends an empty custom, so the server drops it", () => {
    expect(updateFor(stored({ custom: { linkedinUrl: "https://example.test/in/cara" } }), { linkedinUrl: "" })).toEqual({ custom: {} });
  });

  it("RED-BEFORE: typed custom field values are sent only for the fields that changed", () => {
    const edit = openContactEdit(stored(), [
      { id: "v1", contactId: "c_1", definitionId: "d1", value: "Gold", definition: { name: "tier" } },
      { id: "v2", contactId: "c_1", definitionId: "d2", value: 3, definition: { name: "visits" } },
    ] as unknown as ContactDetail["customFieldValues"]);
    expect(contactUpdateOf(edit, { ...edit.initialValues }, { tier: "Gold", visits: 3 })).toEqual({});
    expect(contactUpdateOf(edit, { ...edit.initialValues }, { tier: "Gold", visits: 4 })).toEqual({ customFieldValues: { visits: 4 } });
  });
});
