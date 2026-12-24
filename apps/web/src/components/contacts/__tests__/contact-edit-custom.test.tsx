/**
 * FU-CONTACT-EDIT-DOOR, hardening 2: Contact.custom keeps its types, and the server's own keys are not free fields.
 *
 * The edit form listed every text, number and boolean entry of `custom` as a free "custom field" and sent the list
 * back as trimmed strings whenever any custom field changed: a favourite customer (`isFavorite: true`) stopped being
 * one after an edit of their LinkedIn link, and a null entry was dropped. Now an untouched entry goes back with the
 * value and type it had; the form keeps the server's own keys and does not offer them as fields; and a field the
 * member names after a kept key is refused in the form, in plain words.
 *
 * Real here: the shared edit module and the contact form. Mocked: fetch (the form's custom field definitions).
 * Cases tagged RED-BEFORE fail before the fix.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContactDetail } from "@/lib/client";
import * as contactEdit from "../contact-edit";
import { contactUpdateOf, openContactEdit } from "../contact-edit";
import { ContactForm, type ContactFormData } from "../contact-form";

type ContactRecord = NonNullable<ContactDetail["contact"]>;

function stored(custom: Record<string, unknown>): ContactRecord {
  return {
    id: "c_1", businessId: "biz_1", firstName: "Tessa", lastName: "Quill", email: "tessa@example.test",
    phone: "+18685550101", status: "LEAD", tags: [], custom,
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
  } as unknown as ContactRecord;
}

function updateFor(contact: ContactRecord, changes: Partial<ContactFormData>) {
  const edit = openContactEdit(contact, null);
  return contactUpdateOf(edit, { ...edit.initialValues, ...changes });
}

/** Every key found written by the server into Contact.custom (listed in the R&D record), with a value of its kind. */
const SERVER_OWNED: Record<string, unknown> = {
  isFavorite: true,
  leadScore: 82,
  enrichment: { provider: "stub", lastRunAt: "2026-11-01T00:00:00.000Z", filled: [], raw: null },
  relationshipHealthOverride: { manual: true, value: "AT_RISK", at: "2026-11-01T00:00:00.000Z" },
  referralCode: "REF-TQ1",
  referralSourceId: "c_9",
  referralRewardEarned: true,
  referralRewardAmount: 25,
  referralRewardBalance: 50,
  referralRewardsEarned: 2,
  referralRewardInvoiceId: "inv_1",
  referralRewardReferrerId: "c_9",
  referralRewardReferrerAmount: 25,
  leadMagnetSource: "Price guide",
  leadMagnetConvertedAt: "2026-11-01T00:00:00.000Z",
  salesRepId: "rep_1",
  firstSource: "instagram",
  utmMedium: "social",
  utmCampaign: "launch",
  firstReferrer: "https://example.test/",
  firstLandingPath: "/book",
  externalFormId: "form_1",
  submissionId: "sub_1",
  googleFormId: "gf_1",
  googleFormResponseId: "gfr_1",
  shopifyCustomerId: 778899,
  shopifyTotalSpent: "120.50",
  shopifyOrdersCount: 3,
  openDealsValue: 900,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("(a) an untouched entry keeps its value and its type", () => {
  const custom = { vip: true, visits: 3, tier: "gold", blank: "", note: null, sizes: [38, 40], linkedinUrl: "https://example.test/in/tessa" };

  it("RED-BEFORE: changing the Instagram link writes the boolean, the number, the null and the list back as they were", () => {
    expect(updateFor(stored(custom), { instagramUrl: "https://example.test/tessa" })).toEqual({
      custom: { ...custom, instagramUrl: "https://example.test/tessa" },
    });
  });

  it("RED-BEFORE: only the entry the member retyped becomes what they typed; its neighbours keep their types", () => {
    const edit = openContactEdit(stored(custom), null);
    const customFields = edit.initialValues.customFields.map((f) => (f.key === "visits" ? { ...f, value: "4" } : f));
    expect(contactUpdateOf(edit, { ...edit.initialValues, customFields })).toEqual({
      custom: { ...custom, visits: "4" },
    });
  });

  it("RED-BEFORE: a null or empty entry is not offered as a field, and is not dropped by another change", () => {
    const { initialValues } = openContactEdit(stored(custom), null);
    expect(initialValues.customFields.map((f) => f.key).sort()).toEqual(["tier", "vip", "visits"]);
  });

  it("RED-BEFORE: removing a free field removes that entry and nothing else", () => {
    const edit = openContactEdit(stored(custom), null);
    const customFields = edit.initialValues.customFields.filter((f) => f.key !== "tier");
    const { tier: _tier, ...rest } = custom;
    expect(contactUpdateOf(edit, { ...edit.initialValues, customFields })).toEqual({ custom: rest });
  });

  it("CONTROL: nothing in custom changed, so custom is not sent", () => {
    expect(updateFor(stored(custom), { firstName: "Tess" })).toEqual({ firstName: "Tess" });
  });
});

describe("(b) the server's own keys are kept, not offered", () => {
  const custom = { ...SERVER_OWNED, loyaltyNo: "L-7" };

  it("RED-BEFORE: none of them is a free custom field; the member's own entry is", () => {
    const { initialValues } = openContactEdit(stored(custom), null);
    expect(initialValues.customFields).toEqual([{ key: "loyaltyNo", value: "L-7" }]);
  });

  it("RED-BEFORE: a favourite customer stays one after an edit of a link: every server key goes back untouched", () => {
    const update = updateFor(stored(custom), { linkedinUrl: "https://example.test/in/tessa" });
    expect(update).toEqual({ custom: { ...custom, linkedinUrl: "https://example.test/in/tessa" } });
    expect((update.custom as Record<string, unknown>).isFavorite).toBe(true);
    expect((update.custom as Record<string, unknown>).referralRewardBalance).toBe(50);
  });

  it("RED-BEFORE: the module names every one of these keys as the server's", () => {
    const owned = (contactEdit as unknown as { SERVER_OWNED_CUSTOM_KEYS?: ReadonlySet<string> }).SERVER_OWNED_CUSTOM_KEYS;
    expect(owned).toBeDefined();
    for (const key of Object.keys(SERVER_OWNED)) expect(owned!.has(key), key).toBe(true);
  });
});

describe("(b2) repair round: the Shopify keys are the server's; birthday is the member's", () => {
  it("RED-BEFORE (repair): a Shopify customer id is not offered as a field and goes back as the number it was", () => {
    const custom = { shopifyCustomerId: 778899, shopifyTotalSpent: "120.50", shopifyOrdersCount: 3, openDealsValue: 900, loyaltyNo: "L-7" };
    const edit = openContactEdit(stored(custom), null);
    expect(edit.initialValues.customFields).toEqual([{ key: "loyaltyNo", value: "L-7" }]);
    const update = contactUpdateOf(edit, { ...edit.initialValues, linkedinUrl: "https://example.test/in/tessa" });
    expect(update).toEqual({ custom: { ...custom, linkedinUrl: "https://example.test/in/tessa" } });
  });

  it("RED-BEFORE (repair): a field may not be named after one of them", () => {
    for (const key of ["shopifyCustomerId", "shopifyTotalSpent", "shopifyOrdersCount", "openDealsValue"]) {
      expect(contactEdit.customFieldKeyRefusal(key), key).toBe(contactEdit.CUSTOM_KEY_REFUSAL);
    }
  });

  it("D-409 (FU-CONTACT-BIRTHDAY-FIELD): a stored birthday loads into the form's dedicated birthday field, not free customFields", () => {
    const { initialValues } = openContactEdit(stored({ birthday: "1990-04-12", isFavorite: true }), null);
    expect(initialValues.birthday).toBe("1990-04-12");
    expect(initialValues.customFields).toEqual([]);
  });

  it("D-409 (FU-CONTACT-BIRTHDAY-FIELD): free custom fields refuse the name 'birthday'; setting the birthday field writes custom.birthday", () => {
    expect(contactEdit.customFieldKeyRefusal("birthday")).toBe(contactEdit.CUSTOM_KEY_REFUSAL);
    const edit = openContactEdit(stored({ isFavorite: true }), null);
    expect(contactUpdateOf(edit, { ...edit.initialValues, birthday: "1990-04-12" })).toEqual({
      custom: { birthday: "1990-04-12", isFavorite: true },
    });
  });

  it("D-409 (FU-CONTACT-BIRTHDAY-FIELD): an edited birthday is sent; an untouched legacy numeric birthday keeps its value and type beside another change", () => {
    const edit = openContactEdit(stored({ birthday: "1990-04-12" }), null);
    expect(contactUpdateOf(edit, { ...edit.initialValues, birthday: "1990-04-21" })).toEqual({
      custom: { birthday: "1990-04-21" },
    });
    const numeric = openContactEdit(stored({ birthday: 19900412 }), null);
    expect(numeric.initialValues.birthday).toBe("19900412");
    expect(numeric.initialValues.customFields).toEqual([]);
    expect(contactUpdateOf(numeric, { ...numeric.initialValues, linkedinUrl: "https://example.test/in/tessa" })).toEqual({
      custom: { birthday: 19900412, linkedinUrl: "https://example.test/in/tessa" },
    });
  });
});

describe("(c) a field named after a kept key is refused", () => {
  it("RED-BEFORE: in what is sent, a typed field cannot replace a kept entry", () => {
    const edit = openContactEdit(stored({ isFavorite: true, prefs: { colour: "teal" } }), null);
    const customFields = [{ key: "isFavorite", value: "false" }, { key: "prefs", value: "none" }, { key: "shoe", value: "40" }];
    expect(contactUpdateOf(edit, { ...edit.initialValues, customFields })).toEqual({
      custom: { isFavorite: true, prefs: { colour: "teal" }, shoe: "40" },
    });
  });

  // Two guards stand between a typed field and a kept entry; each is held on its own (repair round, item 7).
  it("GUARD 1 (the name check): a field named after a kept entry is not part of what the form holds, so nothing is sent", () => {
    const edit = openContactEdit(stored({ isFavorite: true, prefs: { colour: "teal" } }), null);
    const customFields = [{ key: "isFavorite", value: "false" }, { key: " prefs ", value: "none" }];
    // Without the name check the form's custom would differ from the opened one and `custom` would be sent.
    expect(contactUpdateOf(edit, { ...edit.initialValues, customFields })).toEqual({});
  });

  it("GUARD 1 (the name check): a field named after a server key this customer does not hold is left out of what is sent", () => {
    const edit = openContactEdit(stored({ loyaltyNo: "L-7" }), null);
    const customFields = [...edit.initialValues.customFields, { key: "referralRewardBalance", value: "500" }, { key: "shoe", value: "40" }];
    expect(contactUpdateOf(edit, { ...edit.initialValues, customFields })).toEqual({ custom: { loyaltyNo: "L-7", shoe: "40" } });
  });

  it("GUARD 2 (the kept entries go last): whatever the form holds under a kept name, the kept value is what is sent", () => {
    const customWithKept = (contactEdit as unknown as { customWithKept: (form: Record<string, unknown>, kept: Record<string, unknown>) => Record<string, unknown> }).customWithKept;
    expect(customWithKept({ isFavorite: "false", shoe: "40" }, { isFavorite: true, prefs: { colour: "teal" } })).toEqual({
      isFavorite: true, shoe: "40", prefs: { colour: "teal" },
    });
  });

  function jsonResponse(body: unknown): Response {
    const text = JSON.stringify(body);
    return { ok: true, status: 200, statusText: "", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
  }

  async function typeCustomField(contact: ContactRecord, name: string) {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([])));
    const edit = openContactEdit(contact, null);
    const onSubmit = vi.fn(async () => true);
    render(
      <ContactForm
        onSubmit={onSubmit}
        onCancel={() => {}}
        initialValues={edit.initialValues}
        reservedCustomKeys={Object.keys((edit as unknown as { preservedCustom: Record<string, unknown> }).preservedCustom)}
        businessId="biz_1"
      />,
    );
    await screen.findByText("Edit Contact");
    fireEvent.click(screen.getByRole("button", { name: /Add custom field/ }));
    const names = await screen.findAllByPlaceholderText("Field name");
    const values = screen.getAllByPlaceholderText("Value");
    fireEvent.change(names[names.length - 1], { target: { value: name } });
    fireEvent.change(values[values.length - 1], { target: { value: "yes" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    });
    return onSubmit;
  }

  const REFUSAL = "This name is used by the system. Choose another name.";

  it("RED-BEFORE: a field named isFavorite is refused in the form, in plain words, and nothing is submitted", async () => {
    const onSubmit = await typeCustomField(stored({ isFavorite: true }), "isFavorite");
    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: so is a field named after an entry this customer holds that the form cannot show", async () => {
    const onSubmit = await typeCustomField(stored({ prefs: { colour: "teal" } }), " prefs ");
    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("RED-BEFORE: and one named after a link the form has its own field for", async () => {
    const onSubmit = await typeCustomField(stored({}), "linkedinUrl");
    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("CONTROL: any other name is accepted and submitted", async () => {
    const onSubmit = await typeCustomField(stored({ isFavorite: true }), "shoeSize");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(REFUSAL)).not.toBeInTheDocument();
  });
});
