/**
 * Editing a customer: one mapping and one submit for every door (FU-CONTACT-EDIT-DOOR).
 *
 * The full contact form (./contact-form.tsx) is opened from the Customers list and kanban side panel
 * (app/app/crm/pipeline/hooks/use-contact-actions.ts) and from the header of the customer's own page
 * (app/app/crm/contacts/[contactId]/contact-header.tsx). Both open it with openContactEdit and save it with
 * saveContactEdit, so what the form is filled with and what is sent cannot differ between them.
 *
 * An edit sends only what the member changed (contactUpdateOf): the difference between what the form opened with and
 * what it holds at Save. So a default or a derived value the member never chose is not written, an unchanged status
 * is not resent (a row holding a legacy spelling would be refused), and a field the member emptied is sent as null,
 * which is how the update route clears one. A new customer is still created from everything the form holds
 * (contactWriteBody).
 */
import type { ContactFormData, ContactFormRefusal } from "./contact-form";
import { updateContact, type ContactDetail } from "@/lib/client";
import { toast } from "sonner";
import { samePhoneSpelling } from "@/lib/phone-spelling";
import { refusalMessage, refusalNextStep, showRefusal, type ApiAnswer } from "@/lib/failure-kit";

type ContactRecord = NonNullable<ContactDetail["contact"]>;
type TypedCustomFieldValues = ContactDetail["customFieldValues"];

/** The keys of Contact.custom the form shows as fields of their own, not as free custom fields. */
const RESERVED_CUSTOM_KEYS = ["linkedinUrl", "instagramUrl", "twitterUrl", "referredBy", "nextScheduledInteraction", "birthday"] as const;

/** One open edit: whose it is and what the form was filled with. */
export interface ContactEdit {
  contactId: string;
  /** The form's values when it opened. */
  initialValues: ContactFormData;
  /** The typed custom field values when it opened, by definition name. */
  initialCustomFieldValues: Record<string, unknown>;
  /**
   * The entries of Contact.custom the form does not offer as fields: the server's own keys (SERVER_OWNED_CUSTOM_KEYS)
   * and anything that is not text, a number or a boolean. The form sends them back as they were whenever it sends
   * `custom`, and a free field may not take one of their names (customFieldKeyRefusal).
   */
  preservedCustom: Record<string, unknown>;
  /** The names of the kept entries, for the form (one list per open edit, so its schema is built once). */
  reservedCustomKeys: readonly string[];
  /** Contact.custom as the form opened: an entry the member left as it was is written back with this value and type. */
  openedCustom: Record<string, unknown>;
}

/** What an edit sends: the fields the member changed, in the update route's body. */
export type ContactUpdate = Omit<Parameters<typeof updateContact>[0], "businessId" | "contactId">;

/** How saveContactEdit ended: sent and accepted, nothing to send, or refused by the server (and said). */
export type ContactEditOutcome = "saved" | "unchanged" | "refused";

/**
 * The keys of Contact.custom the server writes or reads for itself (the list and where each comes from are in
 * RND-CONTACT-EDIT-DOOR.md, section 11). The form keeps them as they are, with their values and types, and does not
 * offer them as free custom fields. `birthday` is not here: nothing on the server writes it, it is the member's own
 * entry, and it is an ordinary free field.
 */
export const SERVER_OWNED_CUSTOM_KEYS: ReadonlySet<string> = new Set([
  // crm: the favourite toggle, the enrichment stamp, the manual relationship-health override
  "isFavorite", "enrichment", "relationshipHealthOverride",
  // read by the flow summary
  "leadScore",
  // conversion: referrals and their rewards, lead magnets, the sales rep and its figures
  "referralCode", "referralSourceId", "referralRewardEarned", "referralRewardAmount", "referralRewardBalance",
  "referralRewardsEarned", "referralRewardInvoiceId", "referralRewardReferrerId", "referralRewardReferrerAmount",
  "leadMagnetSource", "leadMagnetConvertedAt", "salesRepId", "openDealsValue",
  // public events: first-touch attribution
  "firstSource", "utmMedium", "utmCampaign", "firstReferrer", "firstLandingPath",
  // connect: where a form submission came from
  "externalFormId", "submissionId", "googleFormId", "googleFormResponseId",
  // shopify: the customer a later order is matched by, and its figures
  "shopifyCustomerId", "shopifyTotalSpent", "shopifyOrdersCount",
]);

/** Names an object would read as its own machinery, never as an entry. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Whether an entry of Contact.custom is offered as a free custom field: one the server does not own, holding text, a
 * number or a boolean. Everything else (the server's keys, objects, lists, null, empty text) is kept as it is.
 */
function isOfferedEntry(key: string, value: unknown): boolean {
  if (SERVER_OWNED_CUSTOM_KEYS.has(key) || UNSAFE_KEYS.has(key)) return false;
  if (typeof value === "string") return value.trim() !== "";
  return typeof value === "number" || typeof value === "boolean";
}

/** Whether the value of one of the form's own custom keys (a link, the referral) can be shown in its text field. */
function isTextEntry(value: unknown): boolean {
  return value === null || value === undefined || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** What the form says when a custom field is named after a key it must not write. */
export const CUSTOM_KEY_REFUSAL = "This name is used by the system. Choose another name.";

/**
 * Why a free custom field may not have this name, or null when it may: the server's own keys, the keys the form has
 * its own fields for, and (`kept`) the entries this customer holds that the form does not show. Writing one would
 * replace a kept value with text.
 */
export function customFieldKeyRefusal(name: string, kept: Iterable<string> = []): string | null {
  const key = name.trim();
  if (!key) return null;
  if (SERVER_OWNED_CUSTOM_KEYS.has(key) || UNSAFE_KEYS.has(key) || (RESERVED_CUSTOM_KEYS as readonly string[]).includes(key)) return CUSTOM_KEY_REFUSAL;
  for (const keptKey of kept) if (keptKey === key) return CUSTOM_KEY_REFUSAL;
  return null;
}

/** The form values for a stored customer, and the typed custom field values the detail read came with. */
export function openContactEdit(c: ContactRecord, customFieldValues?: TypedCustomFieldValues | null): ContactEdit {
  const customObj = (c.custom && typeof c.custom === "object" && !Array.isArray(c.custom)) ? c.custom as Record<string, unknown> : {};
  const reservedKeys = new Set<string>(RESERVED_CUSTOM_KEYS);
  const customFields = Object.entries(customObj)
    .filter(([k, value]) => !reservedKeys.has(k) && isOfferedEntry(k, value))
    .map(([key, value]) => ({ key, value: String(value) }));
  const preservedCustom = Object.fromEntries(
    Object.entries(customObj).filter(([k, value]) => !reservedKeys.has(k) && !isOfferedEntry(k, value)),
  );

  const typedValues: Record<string, unknown> = {};
  if (Array.isArray(customFieldValues)) {
    for (const v of customFieldValues) {
      if (v.definition?.name) typedValues[v.definition.name] = v.value;
    }
  }

  return {
    contactId: c.id,
    initialCustomFieldValues: typedValues,
    preservedCustom,
    reservedCustomKeys: Object.keys(preservedCustom),
    openedCustom: customObj,
    initialValues: {
      firstName: c.firstName || "", lastName: c.lastName || "",
      email: c.email || "", phone: c.phone || "",
      companyName: c.companyName || "", jobTitle: c.jobTitle || "",
      status: c.status || "LEAD", source: c.source || "",
      // No default for a customer with none: the form's own defaults are for a new customer.
      preferredChannel: c.preferredChannel || "",
      lifecycleStage: c.lifecycleStage || "",
      tags: Array.isArray(c.tags) ? c.tags.join(", ") : "",
      initialNote: "",
      addressLine1: c.addressLine1 || "", city: c.city || "",
      country: c.country || "",
      department: c.department || "", industry: c.industry || "",
      segment: c.segment || "", secondaryEmail: c.secondaryEmail || "",
      secondaryPhone: c.secondaryPhone || "", whatsappNumber: c.whatsappNumber || "",
      displayName: c.displayName || "", language: c.language || "",
      addressLine2: c.addressLine2 || "", state: c.state || "",
      postalCode: c.postalCode || "", timezone: c.timezone || "",
      marketingOptIn: c.marketingOptIn ?? false,
      doNotContact: c.doNotContact ?? false,
      notesInternal: c.notesInternal || "",
      ageGroup: c.ageGroup || "",
      birthday: textOf(customObj.birthday),
      relationshipType: c.relationshipType || "",
      priority: c.priority || "",
      linkedinUrl: textOf(customObj.linkedinUrl),
      instagramUrl: textOf(customObj.instagramUrl),
      twitterUrl: textOf(customObj.twitterUrl),
      referredBy: textOf(customObj.referredBy),
      nextScheduledInteraction: textOf(customObj.nextScheduledInteraction),
      customFields,
    },
  };
}

/** A custom entry as the text a field shows; an entry that is not text shows as empty. */
function textOf(value: unknown): string {
  return isTextEntry(value) ? String(value ?? "") : "";
}

/** The tags field ("vip, repeat") as the list the server stores. */
function tagsOf(formData: ContactFormData): string[] {
  return formData.tags.split(",").map((t) => t.trim()).filter(Boolean);
}

/**
 * What the form holds for Contact.custom: the social links, referral and next interaction, and the free custom
 * fields. With `opened` (an edit), an entry whose text is what the form opened with keeps the value and type it had
 * (a stored `true` or `3` is not written back as "true" or "3"), and a field named after a kept key is left out.
 */
function customOf(formData: ContactFormData, opened?: { custom: Record<string, unknown>; kept: Record<string, unknown> }): Record<string, unknown> {
  const customData: Record<string, unknown> = {};
  const put = (key: string, typed: string) => {
    const was = opened && Object.prototype.hasOwnProperty.call(opened.custom, key) ? opened.custom[key] : undefined;
    const unchanged = was !== undefined && was !== null && typeof was !== "object" && String(was).trim() === typed;
    customData[key] = unchanged ? was : typed;
  };
  for (const key of RESERVED_CUSTOM_KEYS) {
    if (formData[key].trim()) put(key, formData[key].trim());
    // One of these holding something its text field cannot show (not text) is kept, not dropped.
    else if (opened && !isTextEntry(opened.custom[key])) customData[key] = opened.custom[key];
  }
  for (const cf of formData.customFields ?? []) {
    const key = cf.key.trim();
    if (!key || !cf.value.trim()) continue;
    if (opened && customFieldKeyRefusal(key, Object.keys(opened.kept))) continue;
    if (UNSAFE_KEYS.has(key)) continue;
    put(key, cf.value.trim());
  }
  return customData;
}

/**
 * What is sent for Contact.custom on an edit: what the form holds, with the kept entries laid over it. The kept
 * entries go last, so nothing the form holds can replace one, whatever let it through.
 */
export function customWithKept(formCustom: Record<string, unknown>, kept: Record<string, unknown>): Record<string, unknown> {
  return { ...formCustom, ...kept };
}

/** Everything the form holds, as a contact write body: what a new customer is created with. */
export function contactWriteBody(formData: ContactFormData, typedCustomFieldValues?: Record<string, unknown>) {
  const customData = customOf(formData);
  return {
    firstName: formData.firstName, lastName: formData.lastName,
    email: formData.email || undefined, phone: formData.phone || undefined,
    status: formData.status, source: formData.source || undefined,
    companyName: formData.companyName || undefined, jobTitle: formData.jobTitle || undefined,
    preferredChannel: formData.preferredChannel || undefined,
    lifecycleStage: formData.lifecycleStage || undefined, tags: tagsOf(formData),
    addressLine1: formData.addressLine1 || undefined, city: formData.city || undefined,
    country: formData.country || undefined,
    department: formData.department || undefined, industry: formData.industry || undefined,
    segment: formData.segment || undefined, secondaryEmail: formData.secondaryEmail || undefined,
    secondaryPhone: formData.secondaryPhone || undefined, whatsappNumber: formData.whatsappNumber || undefined,
    displayName: formData.displayName || undefined, language: formData.language || undefined,
    addressLine2: formData.addressLine2 || undefined, state: formData.state || undefined,
    postalCode: formData.postalCode || undefined, timezone: formData.timezone || undefined,
    marketingOptIn: formData.marketingOptIn, doNotContact: formData.doNotContact,
    notesInternal: formData.notesInternal || undefined,
    ageGroup: formData.ageGroup || null,
    relationshipType: formData.relationshipType || null,
    priority: formData.priority || null,
    custom: Object.keys(customData).length > 0 ? customData : undefined,
    customFieldValues: typedCustomFieldValues && Object.keys(typedCustomFieldValues).length > 0 ? typedCustomFieldValues : undefined,
  };
}

/**
 * The text fields an edit can change, with what an emptied one is sent as. null clears a field on the update route
 * (UpdateContactDto admits it and the service writes it); `source` is the exception, cleared by an empty string (a
 * null source is read as unchanged). `notesInternal` is sent as null like the rest, but the route reads an empty
 * internal note as unchanged, so that one field cannot be emptied until the server can clear it.
 */
const TEXT_FIELDS = {
  lastName: null, email: null, phone: null, source: "",
  companyName: null, jobTitle: null, preferredChannel: null, lifecycleStage: null,
  addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, country: null,
  department: null, industry: null, segment: null,
  secondaryEmail: null, secondaryPhone: null, whatsappNumber: null,
  displayName: null, language: null, timezone: null, notesInternal: null,
  ageGroup: null, relationshipType: null, priority: null,
} as const satisfies Partial<Record<keyof ContactFormData & keyof ContactUpdate, null | "">>;

/**
 * Whether a customer's WhatsApp number is their phone, as the form opened: the same number in either spelling
 * (samePhoneSpelling). The form then keeps its WhatsApp field in step with a changed phone until the member types in
 * that field (contact-form.tsx), and says so. contactUpdateOf adds nothing of its own: it sends what the form holds,
 * so a WhatsApp number the member put back is left as it is.
 */
export function whatsappFollowsPhone(opened: Pick<ContactFormData, "phone" | "whatsappNumber">): boolean {
  return samePhoneSpelling(opened.phone, opened.whatsappNumber);
}

/** A stable reading of a value for "did it change": the same content gives the same text whatever the key order. */
function fingerprint(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(fingerprint).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${fingerprint(v)}`).join(",")}}`;
}

/**
 * What an edit sends: only the fields whose value at Save differs from what the form opened with. Text is compared
 * and sent trimmed. An emptied field is sent as its clearing value (TEXT_FIELDS); an emptied first name or status is
 * never sent (the form requires a name, and a status is changed by picking another). `custom` is sent whole, with
 * the entries the form cannot show, and only when one of its fields changed. An empty answer means nothing changed.
 */
export function contactUpdateOf(edit: ContactEdit, formData: ContactFormData, typedCustomFieldValues?: Record<string, unknown>): ContactUpdate {
  const before = edit.initialValues;
  const update: ContactUpdate = {};

  for (const key of ["firstName", "status"] as const) {
    const now = formData[key].trim();
    if (now !== "" && now !== before[key].trim()) update[key] = now;
  }
  for (const key of Object.keys(TEXT_FIELDS) as Array<keyof typeof TEXT_FIELDS>) {
    const now = formData[key].trim();
    if (now === before[key].trim()) continue;
    // A WhatsApp number typed back as the number it was, in another spelling ("868 555 0101" for a stored
    // "+18685550101"), is not a change: the member kept their number, so it is not sent.
    if (key === "whatsappNumber" && samePhoneSpelling(now, before[key])) continue;
    // The clearing value is null for every field but `source`; the client's types name string | null for each.
    (update as Record<string, string | null>)[key] = now === "" ? TEXT_FIELDS[key] : now;
  }
  for (const key of ["marketingOptIn", "doNotContact"] as const) {
    if (formData[key] !== before[key]) update[key] = formData[key];
  }

  const tags = tagsOf(formData);
  if (fingerprint(tags) !== fingerprint(tagsOf(before))) update.tags = tags;

  const opened = { custom: edit.openedCustom, kept: edit.preservedCustom };
  const custom = customOf(formData, opened);
  if (fingerprint(custom) !== fingerprint(customOf(before, opened))) update.custom = customWithKept(custom, edit.preservedCustom);

  const changedTyped = Object.fromEntries(
    Object.entries(typedCustomFieldValues ?? {}).filter(([name, value]) => fingerprint(value) !== fingerprint(edit.initialCustomFieldValues[name])),
  );
  if (Object.keys(changedTyped).length > 0) update.customFieldValues = changedTyped;

  return update;
}

/** An answer of the contact update route: the failure kit's answer, with the server's error body when there is one. */
type ContactWriteAnswer = (NonNullable<ApiAnswer> & { rawError?: unknown }) | null | undefined;

/** The server's own code for a refusal (`contact_phone_taken`), when its error body carries one. */
function refusalCodeOf(res: NonNullable<ContactWriteAnswer>): string | null {
  const raw = res.rawError;
  if (!raw || typeof raw !== "object") return null;
  const code = (raw as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/**
 * The reason a contact write was refused, in plain words, for the refusals a member can act on: a phone or an email
 * another customer holds (409), an email or a status the server does not accept (400). Null for anything else,
 * which the failure kit says: a module scope refusal in its own words ("it needs crm write access", "Ask the owner
 * for access."), any other refusal in the server's.
 */
export function contactRefusalWords(res: ContactWriteAnswer): string | null {
  if (!res || res.error === null || res.error === undefined) return null;
  const code = refusalCodeOf(res);
  if (code === "contact_phone_taken") return "Another customer already has this phone number. Nothing was saved.";
  if (code === "contact_email_taken") return "Another customer already has this email address. Nothing was saved.";
  if (res.status === 400 && typeof res.error === "string") {
    // class-validator's messages, joined with "; " by lib/api.ts.
    const reasons = res.error.split(";").map((reason) => reason.trim());
    if (reasons.some((reason) => /^email must be an email$/i.test(reason))) return "That email address is not valid. Check it and save again.";
    if (reasons.some((reason) => /^secondaryEmail must be an email$/i.test(reason))) return "The second email address is not valid. Check it and save again.";
    if (reasons.some((reason) => /^status must be one of the following values/i.test(reason))) return "That status could not be saved. Pick Lead, Prospect, Client or Lost.";
  }
  return null;
}

/** The field a refusal is about, and what to say under it, for the refusals that name one. */
function refusedFieldOf(res: NonNullable<ContactWriteAnswer>): Pick<ContactFormRefusal, "field" | "fieldMessage"> {
  const code = refusalCodeOf(res);
  if (code === "contact_phone_taken") return { field: "phone", fieldMessage: "Another customer already has this phone number." };
  if (code === "contact_email_taken") return { field: "email", fieldMessage: "Another customer already has this email address." };
  if (res.status === 400 && typeof res.error === "string") {
    const reasons = res.error.split(";").map((reason) => reason.trim());
    if (reasons.some((reason) => /^email must be an email$/i.test(reason))) return { field: "email", fieldMessage: "This email address is not valid." };
    if (reasons.some((reason) => /^secondaryEmail must be an email$/i.test(reason))) return { field: "secondaryEmail", fieldMessage: "This email address is not valid." };
  }
  return {};
}

/**
 * The create door's refusal pattern (the failure kit's showRefusal), for a contact edit. When the write was refused
 * it shows the one refusal toast and answers the refusal: the reason (and the next step, when the kit has one) for
 * the form to show beside Save, and the field it is about, when it is about one. The caller keeps its form open with
 * what was typed and claims nothing. Answers null, and shows nothing, when the write went through.
 */
export function sayContactRefusal(res: ContactWriteAnswer): ContactFormRefusal | null {
  const plain = contactRefusalWords(res);
  const said = plain === null || !res ? res : { ...res, error: plain };
  const ctx = { what: "edit customers" };
  if (!showRefusal(said, ctx) || !res) return null;
  const step = refusalNextStep(said);
  const message = refusalMessage(said, ctx) ?? "That didn't go through.";
  return { message: step ? `${message} ${step}` : message, ...refusedFieldOf(res) };
}

/** sayContactRefusal for a caller with no form to show the reason in: true when the write was refused (and said). */
export function showContactRefusal(res: ContactWriteAnswer): boolean {
  return sayContactRefusal(res) !== null;
}

/**
 * Change a customer's status and nothing else (the page header's menu, the side panel, the kanban's moves). Answers
 * true when the server accepted it; a refusal is shown (showContactRefusal) and answers false, so the caller leaves,
 * or puts back, the status it showed before.
 */
export async function saveContactStatus(input: { businessId: string; contactId: string; status: string }): Promise<boolean> {
  const res = await updateContact({ businessId: input.businessId, contactId: input.contactId, status: input.status });
  return !showContactRefusal(res);
}

/**
 * Save an open edit: send what changed (contactUpdateOf), and nothing when nothing did. "saved" and "unchanged" both
 * let the caller close the form; on "saved" it says so and re-reads the customer. "refused" means the server said no:
 * the refusal has been shown, and the form stays open with what was typed.
 */
export async function saveContactEdit(input: {
  businessId: string;
  edit: ContactEdit;
  formData: ContactFormData;
  typedCustomFieldValues?: Record<string, unknown>;
  /** Called with the refusal when the outcome is "refused", for the form to show (ContactForm's onSubmit answer). */
  onRefused?: (refusal: ContactFormRefusal) => void;
  /**
   * Called with the customer the server answered with when the outcome is "saved": the caller shows it at once
   * (withSavedContact), so nothing it opens before its re-read answers holds a value from before the save.
   */
  onSaved?: (saved: Record<string, unknown>) => void;
}): Promise<ContactEditOutcome> {
  const update = contactUpdateOf(input.edit, input.formData, input.typedCustomFieldValues);
  if (Object.keys(update).length === 0) return "unchanged";
  const res = await updateContact({ businessId: input.businessId, contactId: input.edit.contactId, ...update });
  const refusal = sayContactRefusal(res);
  if (refusal) {
    input.onRefused?.(refusal);
    return "refused";
  }
  // The one field the route cannot empty (TEXT_FIELDS): when the answer still holds the note, say so rather than
  // let "Contact updated" cover it. Everything else in the edit was saved.
  if (update.notesInternal === null && typeof res.data?.notesInternal === "string" && res.data.notesInternal.trim() !== "") {
    toast.warning("The internal note could not be emptied. Everything else was saved.");
  }
  if (res.data) input.onSaved?.(res.data as unknown as Record<string, unknown>);
  return "saved";
}

/**
 * How long a door waits, after an accepted save, for its re-read of the customer before it closes the form anyway.
 * The wait exists so that Edit is not opened on values from before the save; the customer the save answered with is
 * already on screen (withSavedContact), so closing without the re-read loses nothing that was saved. The api client's
 * own limit is 30 s a try with retries, far longer than a form can sit on "Saving..." after the save went through:
 * 4 s covers a slow read on a phone connection and is short enough that the form is not taken for stuck.
 */
export const REREAD_WAIT_MS = 4000;

/** Settles when `work` settles (either way) or after `ms`, whichever is first. Never rejects. */
export function settledWithin(work: Promise<unknown> | void, ms: number = REREAD_WAIT_MS): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    Promise.resolve(work).then(() => undefined, () => undefined).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * A customer as shown, with what a save answered laid over it. The answer is the stored row; what the shown record
 * holds beside it (figures the read adds) stays, and a key the answer does not carry changes nothing.
 */
export function withSavedContact<T extends object>(shown: T, saved: Record<string, unknown>): T {
  const next: Record<string, unknown> = { ...(shown as Record<string, unknown>) };
  for (const [key, value] of Object.entries(saved)) {
    if (value !== undefined && !UNSAFE_KEYS.has(key)) next[key] = value;
  }
  return next as T;
}
