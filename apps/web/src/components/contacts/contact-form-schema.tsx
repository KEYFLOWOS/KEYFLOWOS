"use client";

import { z } from "zod";
import { ChevronDown } from "lucide-react";
import { validateEmail, validatePhone } from "@/lib/validators";
import { customFieldKeyRefusal } from "./contact-edit";
import { CONTACT_STATUSES } from "@/lib/crm-constants";

export const STATUSES = CONTACT_STATUSES;

export const CHANNELS = ["WhatsApp", "Email", "SMS", "Call", "Instagram DM"] as const;

export const contactFormSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().refine((v) => !v || !validatePhone(v), { message: "Invalid phone" }),
  status: z.string(),
  source: z.string(),
  tags: z.string(),
  companyName: z.string(),
  jobTitle: z.string(),
  preferredChannel: z.string(),
  lifecycleStage: z.string(),
  initialNote: z.string(),
  addressLine1: z.string(),
  city: z.string(),
  country: z.string(),
  department: z.string(),
  industry: z.string(),
  segment: z.string(),
  secondaryEmail: z.string(),
  secondaryPhone: z.string().refine((v) => !v || !validatePhone(v), { message: "Invalid phone" }),
  whatsappNumber: z.string(),
  displayName: z.string(),
  language: z.string(),
  addressLine2: z.string(),
  state: z.string(),
  postalCode: z.string(),
  timezone: z.string(),
  marketingOptIn: z.boolean(),
  doNotContact: z.boolean(),
  notesInternal: z.string(),
  ageGroup: z.string(),
  relationshipType: z.string(),
  priority: z.string(),
  linkedinUrl: z.string(),
  instagramUrl: z.string(),
  twitterUrl: z.string(),
  referredBy: z.string(),
  nextScheduledInteraction: z.string(),
  customFields: z.array(z.object({ key: z.string(), value: z.string() })),
});

/**
 * The schema one open form validates with. `reservedCustomKeys` are the entries of this customer's custom data the
 * form does not show; with the server's own keys they are names a free custom field may not take
 * (customFieldKeyRefusal, FU-CONTACT-EDIT-DOOR). `storedEmail` and `storedSecondaryEmail` are the addresses the form
 * opened with on an edit: an address the member did not change is not checked (and is not sent), so a stored address
 * this check would refuse, which the server holds all the same, does not block a rename.
 */
export function contactFormSchemaFor(options: {
  reservedCustomKeys: readonly string[];
  storedEmail?: string;
  storedSecondaryEmail?: string;
  /**
   * On an edit: the links the form opened with. A link is then checked here, and only when the member changed it
   * (on the add form the browser checks its type="url" boxes, as it always did).
   */
  storedLinks?: Readonly<Record<LinkField, string>>;
}) {
  return contactFormSchema.superRefine((data, ctx) => {
    data.customFields.forEach((field, index) => {
      const refusal = customFieldKeyRefusal(field.key, options.reservedCustomKeys);
      if (refusal) ctx.addIssue({ code: "custom", message: refusal, path: ["customFields", index, "key"] });
    });
    const emails = [["email", options.storedEmail], ["secondaryEmail", options.storedSecondaryEmail]] as const;
    for (const [name, storedValue] of emails) {
      const typed = data[name];
      if (!typed || (storedValue && typed.trim() === storedValue.trim())) continue;
      if (validateEmail(typed)) ctx.addIssue({ code: "custom", message: "Invalid email", path: [name] });
    }
    if (options.storedLinks) {
      for (const name of LINK_FIELDS) {
        const typed = data[name].trim();
        if (!typed || typed === options.storedLinks[name].trim()) continue;
        if (!isFullLink(typed)) ctx.addIssue({ code: "custom", message: LINK_REFUSAL, path: [name] });
      }
    }
  });
}

/** The form's three link boxes. */
export const LINK_FIELDS = ["linkedinUrl", "instagramUrl", "twitterUrl"] as const;

export type LinkField = (typeof LINK_FIELDS)[number];

/** What the form says under a link the member changed to something that is not one. */
export const LINK_REFUSAL = "Enter the full link, starting with https://";

/** A link as a type="url" box takes it: an absolute URL. */
export function isFullLink(value: string): boolean {
  try {
    return Boolean(new URL(value));
  } catch (__nfErr) { console.warn(`[contact-form] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return false;
  }
}

export interface CustomFieldEntry {
  key: string;
  value: string;
}

export type ContactFormData = z.infer<typeof contactFormSchema>;

export interface DuplicateContact {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
}

/**
 * A refused save, for the form to show (FU-CONTACT-EDIT-DOOR): the reason, beside Save in a role="alert" inside the
 * dialog (the toast region is aria-hidden while the form is open, and a toast goes away); and, when the refusal is
 * about one field, that field and what to say under it.
 */
export interface ContactFormRefusal {
  message: string;
  field?: "phone" | "email" | "secondaryEmail";
  fieldMessage?: string;
}

/**
 * An accepted save whose door is still finishing (reading the customer again before it closes the form). From here
 * the form holds nothing unsaved: Cancel closes it without asking, and Save stays held until `closing` settles.
 */
export interface ContactFormAccepted {
  accepted: true;
  closing: Promise<unknown>;
}

export interface ContactFormProps {
  /**
   * Answers false, or the refusal to show, when the save was refused: the form then keeps what was typed
   * (SWP-CONTACT-QUICKADD, BUG-009). Answers ContactFormAccepted when the save went through and the door closes the
   * form a moment later.
   */
  onSubmit: (data: ContactFormData, customFieldValues?: Record<string, unknown>) => Promise<void | boolean | ContactFormRefusal | ContactFormAccepted>;
  onCancel: () => void;
  loading?: boolean;
  initialValues?: Partial<ContactFormData>;
  initialCustomFieldValues?: Record<string, unknown>;
  checkDuplicates?: (data: ContactFormData) => Promise<DuplicateContact[]>;
  /** The business the contact belongs to; without it, the member's selected business (never biz_demo). */
  businessId?: string | null;
  /** On an edit: the keys of the customer's custom data the form does not show (ContactEdit.preservedCustom). */
  reservedCustomKeys?: readonly string[];
  /** Override whether a new-contact form starts in compact 3-field Phone Quick-Add mode (defaults to true on mobile, false on desktop). */
  defaultQuickMode?: boolean;
}

/** One list for "no kept keys", so the form's schema is not rebuilt on every render. */
export const NO_RESERVED_KEYS: readonly string[] = [];

export function SectionHeader({ label, icon: Icon, open, onToggle }: { label: string; icon: React.ElementType; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center gap-2 min-h-[44px] text-xs font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground transition-colors"
    >
      <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

export function FieldError({ error, id }: { error?: string; id?: string }) {
  if (!error) return null;
  return <p id={id} className="text-xs text-destructive mt-1">{error}</p>;
}
