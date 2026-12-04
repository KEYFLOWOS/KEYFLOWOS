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

/**
 * Save an open edit. Answers true when the customer was saved; the caller then closes the form and re-reads the
 * customer.
 */
export async function saveContactEdit(input: {
  businessId: string;
  edit: ContactEdit;
  formData: ContactFormData;
  typedCustomFieldValues?: Record<string, unknown>;
}): Promise<boolean> {
  await updateContact({
    businessId: input.businessId,
    contactId: input.edit.contactId,
    ...contactWriteBody(input.formData, input.typedCustomFieldValues),
  });
  return true;
}
