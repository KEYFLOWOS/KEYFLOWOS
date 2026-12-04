/**
 * Editing a customer: one mapping and one submit for every door (FU-CONTACT-EDIT-DOOR).
 *
 * The full contact form (./contact-form.tsx) is opened from the Customers list and kanban side panel
 * (app/app/crm/pipeline/hooks/use-contact-actions.ts) and from the header of the customer's own page
 * (app/app/crm/contacts/[contactId]/contact-header.tsx). Both open it with openContactEdit and save it with
 * saveContactEdit, so what the form is filled with and what is sent cannot differ between them.
 */
import type { ContactFormData } from "./contact-form";
import { updateContact, type ContactDetail } from "@/lib/client";
import { showRefusal, type ApiAnswer } from "@/lib/failure-kit";

type ContactRecord = NonNullable<ContactDetail["contact"]>;
type TypedCustomFieldValues = ContactDetail["customFieldValues"];

/** The keys of Contact.custom the form shows as fields of their own, not as free custom fields. */
const RESERVED_CUSTOM_KEYS = ["linkedinUrl", "instagramUrl", "twitterUrl", "referredBy", "nextScheduledInteraction"] as const;

/** One open edit: whose it is and what the form was filled with. */
export interface ContactEdit {
  contactId: string;
  /** The form's values when it opened. */
  initialValues: ContactFormData;
  /** The typed custom field values when it opened, by definition name. */
  initialCustomFieldValues: Record<string, unknown>;
}

/** The form values for a stored customer, and the typed custom field values the detail read came with. */
export function openContactEdit(c: ContactRecord, customFieldValues?: TypedCustomFieldValues | null): ContactEdit {
  const customObj = (c.custom && typeof c.custom === "object" && !Array.isArray(c.custom)) ? c.custom as Record<string, unknown> : {};
  const reservedKeys = new Set<string>(RESERVED_CUSTOM_KEYS);
  const customFields = Object.entries(customObj)
    .filter(([k]) => !reservedKeys.has(k))
    .map(([key, value]) => ({ key, value: String(value ?? "") }));

  const typedValues: Record<string, unknown> = {};
  if (Array.isArray(customFieldValues)) {
    for (const v of customFieldValues) {
      if (v.definition?.name) typedValues[v.definition.name] = v.value;
    }
  }

  return {
    contactId: c.id,
    initialCustomFieldValues: typedValues,
    initialValues: {
      firstName: c.firstName || "", lastName: c.lastName || "",
      email: c.email || "", phone: c.phone || "",
      companyName: c.companyName || "", jobTitle: c.jobTitle || "",
      status: c.status || "LEAD", source: c.source || "",
      preferredChannel: c.preferredChannel || "WhatsApp",
      lifecycleStage: c.lifecycleStage || "",
      tags: Array.isArray(c.tags) ? c.tags.join(", ") : "",
      initialNote: "",
      addressLine1: c.addressLine1 || "", city: c.city || "",
      country: c.country || "Trinidad",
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
      relationshipType: c.relationshipType || "",
      priority: c.priority || "",
      linkedinUrl: String(customObj.linkedinUrl ?? ""),
      instagramUrl: String(customObj.instagramUrl ?? ""),
      twitterUrl: String(customObj.twitterUrl ?? ""),
      referredBy: String(customObj.referredBy ?? ""),
      nextScheduledInteraction: String(customObj.nextScheduledInteraction ?? ""),
      customFields,
    },
  };
}

/** The tags field ("vip, repeat") as the list the server stores. */
function tagsOf(formData: ContactFormData): string[] {
  return formData.tags.split(",").map((t) => t.trim()).filter(Boolean);
}

/** What the form holds for Contact.custom: the social links, referral and next interaction, and the free custom fields. */
function customOf(formData: ContactFormData): Record<string, unknown> {
  const customData: Record<string, unknown> = {};
  for (const key of RESERVED_CUSTOM_KEYS) {
    if (formData[key]) customData[key] = formData[key];
  }
  for (const cf of formData.customFields ?? []) {
    if (cf.key.trim() && cf.value.trim()) customData[cf.key.trim()] = cf.value.trim();
  }
  return customData;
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

/**
 * The create door's refusal pattern (the failure kit's showRefusal), for a contact edit: shows the one refusal toast
 * and answers true when the write was refused, so the caller keeps its form open with what was typed and claims
 * nothing; answers false, and shows nothing, when it went through.
 */
export function showContactRefusal(res: ContactWriteAnswer): boolean {
  const plain = contactRefusalWords(res);
  return showRefusal(plain === null || !res ? res : { ...res, error: plain }, { what: "edit customers" });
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
 * Save an open edit. Answers true when the customer was saved; the caller then closes the form, says so and re-reads
 * the customer. Answers false when the server refused: the refusal has been shown, and the form stays open.
 */
export async function saveContactEdit(input: {
  businessId: string;
  edit: ContactEdit;
  formData: ContactFormData;
  typedCustomFieldValues?: Record<string, unknown>;
}): Promise<boolean> {
  const res = await updateContact({
    businessId: input.businessId,
    contactId: input.edit.contactId,
    ...contactWriteBody(input.formData, input.typedCustomFieldValues),
  });
  return !showContactRefusal(res);
}
