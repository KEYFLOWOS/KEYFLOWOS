"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import { useForm, useFieldArray, useWatch, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X, User, Mail, Phone, Building2, Tag, Briefcase, MessageSquare, FileText, MapPin, ChevronDown, Shield, Linkedin, Instagram, Twitter, Link2, CalendarClock, Plus, Trash2, Users, Heart, Zap } from "lucide-react";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { ContactCustomFields } from "./contact-custom-fields";
import { whatsappFollowsPhone } from "./contact-edit";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CONTACT_AGE_GROUPS, CONTACT_AGE_GROUP_LABELS, CONTACT_RELATIONSHIP_TYPES, CONTACT_RELATIONSHIP_TYPE_LABELS, CONTACT_PRIORITIES, CONTACT_PRIORITY_LABELS } from "@/lib/crm-constants";
import { NO_RESERVED_KEYS, contactFormSchemaFor, FieldError, SectionHeader, STATUSES, CHANNELS, type ContactFormProps, type ContactFormData, type DuplicateContact, type ContactFormRefusal } from "./contact-form-schema";

export type { CustomFieldEntry, ContactFormData, ContactFormRefusal, ContactFormAccepted } from "./contact-form-schema";

const DEFAULT_CONTACT_FORM_VALUES: ContactFormData = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  status: "LEAD",
  source: "",
  tags: "",
  companyName: "",
  jobTitle: "",
  preferredChannel: "WhatsApp",
  lifecycleStage: "",
  initialNote: "",
  addressLine1: "",
  city: "",
  country: "Trinidad",
  department: "",
  industry: "",
  segment: "",
  secondaryEmail: "",
  secondaryPhone: "",
  whatsappNumber: "",
  displayName: "",
  language: "",
  addressLine2: "",
  state: "",
  postalCode: "",
  timezone: "",
  marketingOptIn: false,
  doNotContact: false,
  notesInternal: "",
  ageGroup: "",
  birthday: "",
  relationshipType: "",
  priority: "",
  linkedinUrl: "",
  instagramUrl: "",
  twitterUrl: "",
  referredBy: "",
  nextScheduledInteraction: "",
  customFields: [],
};

function ContactFormInner({ onSubmit, onCancel, loading, initialValues, initialCustomFieldValues, checkDuplicates, businessId, reservedCustomKeys = NO_RESERVED_KEYS, defaultQuickMode }: ContactFormProps) {
  const isEditing = !!initialValues;
  const isMobile = useIsMobile();
  const [quickModeChoice, setQuickModeChoice] = useState<boolean | null>(
    defaultQuickMode !== undefined ? defaultQuickMode : null,
  );
  const isQuickMode = !isEditing && (quickModeChoice ?? isMobile);
  const modalRef = useRef<HTMLDivElement>(null);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, unknown>>(initialCustomFieldValues ?? {});
  const defaults = DEFAULT_CONTACT_FORM_VALUES;

  // On an edit the email boxes are plain text boxes (with the email keyboard): a type="email" box makes the browser
  // itself refuse the whole save, with its own bubble, for a stored address its syntax check does not take (a quoted
  // local part), whatever the member was changing. The check below still runs on an address the member changed.
  const emailInputType = isEditing ? "text" : "email";
  const storedEmail = initialValues?.email;
  const storedSecondaryEmail = initialValues?.secondaryEmail;
  // The same for the three link boxes: a stored entry that is not a URL (a handle, from an import) made the browser
  // refuse every save of that customer. On an edit they are text boxes with the URL keyboard, checked when changed.
  const linkInputType = isEditing ? "text" : "url";
  const storedLinkedin = initialValues?.linkedinUrl ?? "";
  const storedInstagram = initialValues?.instagramUrl ?? "";
  const storedTwitter = initialValues?.twitterUrl ?? "";
  // Legacy non-ISO stored birthdays (e.g. numeric 19900412) keep a text box on edit so type="date" never wipes them.
  const storedBirthday = initialValues?.birthday?.trim() ?? "";
  const birthdayInputType = isEditing && storedBirthday && !/^\d{4}-\d{2}-\d{2}$/.test(storedBirthday) ? "text" : "date";
  const resolver = useMemo(
    () => zodResolver(contactFormSchemaFor({
      reservedCustomKeys, storedEmail, storedSecondaryEmail,
      storedLinks: isEditing ? { linkedinUrl: storedLinkedin, instagramUrl: storedInstagram, twitterUrl: storedTwitter } : undefined,
    })),
    [reservedCustomKeys, storedEmail, storedSecondaryEmail, isEditing, storedLinkedin, storedInstagram, storedTwitter],
  );

  const {
    register,
    handleSubmit: rhfHandleSubmit,
    control,
    getValues,
    setValue,
    reset,
    formState: { errors, isDirty },
  } = useForm<ContactFormData>({
    resolver,
    defaultValues: defaults,
  });

  const phoneValue = useWatch({ control, name: "phone" });
  const whatsappValue = useWatch({ control, name: "whatsappNumber" });

  const { fields, append, remove } = useFieldArray({ control, name: "customFields" });

  // On create (both fields open empty) or on an edit where the WhatsApp number is the customer's phone, the WhatsApp
  // field follows a changed phone until the member types in it themselves: what is saved is what is shown, and a line
  // under the phone says so (FU-CONTACT-EDIT-DOOR, FU-CED-CREATE-WHATSAPP-AUTOFILL). This field is the only place
  // the rule lives: contactUpdateOf sends what the form holds.
  const openedPhone = initialValues?.phone ?? "";
  const openedWhatsapp = initialValues?.whatsappNumber ?? "";
  const whatsappFollows = isEditing
    ? whatsappFollowsPhone({ phone: openedPhone, whatsappNumber: openedWhatsapp })
    : true;
  const [whatsappOwn, setWhatsappOwn] = useState(false);
  const phoneChanged = (phoneValue ?? "").trim() !== openedPhone.trim();
  const whatsappInStep = whatsappFollows && !whatsappOwn;
  useEffect(() => {
    if (!whatsappInStep) return;
    const shown = phoneChanged ? phoneValue : openedWhatsapp;
    if (whatsappValue !== shown) setValue("whatsappNumber", shown, { shouldDirty: isEditing });
  }, [whatsappInStep, phoneChanged, phoneValue, whatsappValue, openedWhatsapp, setValue, isEditing]);
  const whatsappFollowNote = whatsappInStep && phoneChanged
    ? ((phoneValue ?? "").trim() ? "WhatsApp number will change too" : "WhatsApp number will be removed too")
    : null;

  // Sync initialValues when they change (edit mode)
  useEffect(() => {
    reset({
      ...DEFAULT_CONTACT_FORM_VALUES,
      ...Object.fromEntries(Object.entries(initialValues || {}).filter(([, v]) => v !== undefined && v !== null)),
    });
  }, [initialValues, reset]);

  useUnsavedChanges(isDirty);

  const [sections, setSections] = useState({
    basic: true,
    relationship: true,
    professional: isEditing,
    altContact: isEditing,
    address: isEditing,
    socialLinks: isEditing,
    preferences: isEditing,
    customFieldsSection: isEditing,
    typedCustomFields: isEditing,
    internalNotes: isEditing,
  });

  const toggle = (key: keyof typeof sections) => setSections((s) => ({ ...s, [key]: !s[key] }));

  const [showDiscardDialog, setShowDiscardDialog] = useState(false);
  const [duplicateDialog, setDuplicateDialog] = useState<{ open: boolean; duplicates: DuplicateContact[] }>({ open: false, duplicates: [] });
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState(false);

  const handleCancel = () => {
    if (isDirty) {
      setShowDiscardDialog(true);
      return;
    }
    onCancel();
  };

  /** The last save's refusal, shown until the next save; its field mark goes when the member types in that field. */
  const [refusal, setRefusal] = useState<ContactFormRefusal | null>(null);
  const refusedField = (name: NonNullable<ContactFormRefusal["field"]>) =>
    refusal?.field === name ? (refusal.fieldMessage ?? refusal.message) : undefined;
  const unmarkField = (name: NonNullable<ContactFormRefusal["field"]>) =>
    setRefusal((shown) => (shown?.field === name ? { message: shown.message } : shown));

  /**
   * One submit at a time, held by the form itself for the whole of it (the request, and the door's wait before it
   * closes the form): the `loading` prop is the door's and is not always tied to the submit, and a disabled button
   * does not stop a second submit from the keyboard.
   */
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const doSubmit = async (data: ContactFormData) => {
    setRefusal(null);
    const saved = await onSubmit(data, customFieldValues);
    if (saved === false) return;
    if (saved && typeof saved === "object" && "accepted" in saved) {
      // Saved. What the form holds is now what is stored: nothing to discard while the door finishes.
      reset(data);
      await saved.closing;
      return;
    }
    if (saved && typeof saved === "object") {
      setRefusal(saved);
      if (saved.field) {
        // The field the refusal names may be scrolled out of the sheet: bring it into view and put the caret in it.
        const input = document.getElementById(`contact-form-${saved.field}`);
        input?.scrollIntoView?.({ block: "center" });
        input?.focus();
      }
      return;
    }
    reset({ ...defaults });
    setCustomFieldValues({});
    setDuplicateDialog({ open: false, duplicates: [] });
  };

  const onFormSubmit = async (data: ContactFormData) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await submitOnce(data);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const submitOnce = async (data: ContactFormData) => {
    if (!isEditing && checkDuplicates && (data.email.trim() || data.phone.trim())) {
      setCheckingDuplicates(true);
      try {
        const duplicates = await checkDuplicates(data);
        if (duplicates.length > 0) {
          setDuplicateDialog({ open: true, duplicates });
          return;
        }
      } finally {
        setCheckingDuplicates(false);
      }
    }
    await doSubmit(data);
  };

  const confirmDuplicateSubmit = async () => {
    setPendingSubmit(true);
    try {
      const data = getValues();
      await doSubmit(data);
    } finally {
      setPendingSubmit(false);
      setDuplicateDialog({ open: false, duplicates: [] });
    }
  };

  // Focus trap + aria-hidden on body siblings
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const modal = modalRef.current;
    if (!modal) return;

    const focusable = modal.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    first?.focus();

    const siblings = Array.from(document.body.children).filter(
      (el) => el !== modal && !modal.contains(el as Node)
    );
    siblings.forEach((el) => el.setAttribute("aria-hidden", "true"));

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || focusable.length === 0) return;
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      siblings.forEach((el) => el.removeAttribute("aria-hidden"));
      previouslyFocused?.focus();
    };
  }, []);

  useOverlayLayer(true, modalRef, handleCancel);

  const firstName = useWatch({ control, name: "firstName" });
  const hasErrors = Object.keys(errors).length > 0;

  return (
    <motion.div
      ref={modalRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-[var(--kf-z-modal)] flex ${isMobile ? "items-end" : "items-start justify-center p-4 pt-6 sm:pt-8"} overflow-y-auto`}
      onClick={(e) => e.target === e.currentTarget && handleCancel()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-form-title"
    >
      <motion.div
        initial={isMobile ? { y: "100%" } : { scale: 0.95, opacity: 0 }}
        // The target names every property either `initial` sets. useIsMobile answers false on the first render and
        // true after its effect, so on a phone the sheet mounts from the desktop `initial` (scale 0.95, opacity 0):
        // a phone target of only { y: 0 } left it at opacity 0, an open form nobody could see (FU-CONTACT-EDIT-DOOR).
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={isMobile ? { y: "100%" } : { scale: 0.95, opacity: 0 }}
        transition={isMobile ? { type: "spring", damping: 30, stiffness: 300 } : undefined}
        className={`w-full bg-card border border-border shadow-2xl flex flex-col ${isMobile ? "rounded-t-2xl max-h-[90vh]" : "max-w-lg rounded-2xl max-h-[85vh] mb-4"}`}
      >
        {isMobile && (
          <div className="flex justify-center pt-3 pb-1 shrink-0">
            <div className="w-10 h-1 rounded-full bg-muted-foreground/30" />
          </div>
        )}
        <div className="p-5 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <h3 id="contact-form-title" className="text-lg font-semibold flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-primary/30 to-secondary/30 flex items-center justify-center">
              <User className="w-4 h-4 text-primary" />
            </div>
            {isEditing ? "Edit Contact" : "Add New Contact"}
          </h3>
          <div className="flex items-center gap-2">
            {!isEditing && (
              <div
                role="group"
                aria-label="Contact form density"
                className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
              >
                <button
                  type="button"
                  data-testid="contact-form-mode-quick"
                  aria-pressed={isQuickMode}
                  onClick={() => setQuickModeChoice(true)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    isQuickMode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Quick
                </button>
                <button
                  type="button"
                  data-testid="contact-form-mode-full"
                  aria-pressed={!isQuickMode}
                  onClick={() => setQuickModeChoice(false)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    !isQuickMode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Full
                </button>
              </div>
            )}
            <button onClick={handleCancel} aria-label="Close contact form" className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-muted rounded-lg transition-colors">
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            void rhfHandleSubmit(onFormSubmit)(e);
          }}
          className="p-5 space-y-3 overflow-y-auto flex-1 min-h-0"
        >
          {isQuickMode ? (
            <div data-testid="contact-form-quick-mode" className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="contact-form-firstName" className="text-xs text-muted-foreground flex items-center gap-1">
                  <User className="w-3 h-3" /> Name *
                </label>
                <input
                  id="contact-form-firstName"
                  type="text"
                  placeholder="First or full name"
                  {...register("firstName")}
                  className="kf-input w-full min-h-[44px]"
                />
                <FieldError error={errors.firstName?.message} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-form-phone" className="text-xs text-muted-foreground flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Phone / WhatsApp
                </label>
                <input
                  id="contact-form-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="+1 868 123 4567"
                  {...register("phone", { onChange: () => unmarkField("phone") })}
                  aria-invalid={errors.phone || refusedField("phone") ? true : undefined}
                  aria-describedby={errors.phone || refusedField("phone") ? "contact-form-phone-error" : undefined}
                  className={`kf-input w-full min-h-[44px] ${errors.phone || refusedField("phone") ? "border-destructive ring-1 ring-destructive" : ""}`}
                />
                <FieldError id="contact-form-phone-error" error={errors.phone?.message ?? refusedField("phone")} />
                {whatsappFollowNote && (
                  <p id="contact-form-phone-whatsapp-note" role="status" className="text-xs text-muted-foreground mt-1">{whatsappFollowNote}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-form-email" className="text-xs text-muted-foreground flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Email
                </label>
                <input
                  id="contact-form-email"
                  type={emailInputType}
                  inputMode="email"
                  placeholder="name@example.com"
                  {...register("email", { onChange: () => unmarkField("email") })}
                  aria-invalid={errors.email || refusedField("email") ? true : undefined}
                  aria-describedby={errors.email || refusedField("email") ? "contact-form-email-error" : undefined}
                  className={`kf-input w-full min-h-[44px] ${errors.email || refusedField("email") ? "border-destructive ring-1 ring-destructive" : ""}`}
                />
                <FieldError id="contact-form-email-error" error={errors.email?.message ?? refusedField("email")} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-form-initialNote" className="text-xs text-muted-foreground flex items-center gap-1">
                  <FileText className="w-3 h-3" /> Quick Note
                  <span className="text-[10px] text-muted-foreground/60 ml-1">(optional)</span>
                </label>
                <input
                  id="contact-form-initialNote"
                  type="text"
                  placeholder="Walk-in, wants Saturday quote, VIP..."
                  {...register("initialNote")}
                  className="kf-input w-full min-h-[44px]"
                />
              </div>

              <button
                type="button"
                data-testid="contact-form-more-details"
                onClick={() => setQuickModeChoice(false)}
                className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                More details (company, tags, address &amp; custom fields)
              </button>
            </div>
          ) : (
            <>
          <SectionHeader label="Essentials" icon={User} open={sections.basic} onToggle={() => toggle("basic")} />
          {sections.basic && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-firstName" className="text-xs text-muted-foreground flex items-center gap-1">
                    <User className="w-3 h-3" /> First Name *
                  </label>
                  <input id="contact-form-firstName" type="text" placeholder="John" {...register("firstName")} className="kf-input w-full" />
                  <FieldError error={errors.firstName?.message} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-lastName" className="text-xs text-muted-foreground flex items-center gap-1">
                    <User className="w-3 h-3" /> Last Name
                  </label>
                  <input id="contact-form-lastName" type="text" placeholder="Doe" {...register("lastName")} className="kf-input w-full" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-email" className="text-xs text-muted-foreground flex items-center gap-1">
                    <Mail className="w-3 h-3" /> Email
                  </label>
                  <input id="contact-form-email" type={emailInputType} inputMode="email" placeholder="john@example.com" {...register("email", { onChange: () => unmarkField("email") })} aria-invalid={errors.email || refusedField("email") ? true : undefined} aria-describedby={errors.email || refusedField("email") ? "contact-form-email-error" : undefined} className={`kf-input w-full ${errors.email || refusedField("email") ? "border-destructive ring-1 ring-destructive" : ""}`} />
                  <FieldError id="contact-form-email-error" error={errors.email?.message ?? refusedField("email")} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-phone" className="text-xs text-muted-foreground flex items-center gap-1">
                    <Phone className="w-3 h-3" /> Phone
                  </label>
                  <input id="contact-form-phone" type="tel" placeholder="+1 868 123 4567" {...register("phone", { onChange: () => unmarkField("phone") })} aria-invalid={errors.phone || refusedField("phone") ? true : undefined} aria-describedby={errors.phone || refusedField("phone") ? "contact-form-phone-error" : undefined} className={`kf-input w-full ${errors.phone || refusedField("phone") ? "border-destructive ring-1 ring-destructive" : ""}`} />
                  <FieldError id="contact-form-phone-error" error={errors.phone?.message ?? refusedField("phone")} />
                  {whatsappFollowNote && (
                    <p id="contact-form-phone-whatsapp-note" role="status" className="text-xs text-muted-foreground mt-1">{whatsappFollowNote}</p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-form-companyName" className="text-xs text-muted-foreground flex items-center gap-1">
                  <Building2 className="w-3 h-3" /> Company
                </label>
                <input id="contact-form-companyName" type="text" placeholder="Acme Inc" {...register("companyName")} className="kf-input w-full" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-source" className="text-xs text-muted-foreground flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" /> Source
                  </label>
                  <input id="contact-form-source" type="text" placeholder="Instagram, Website, Referral..." {...register("source")} className="kf-input w-full" />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-tags" className="text-xs text-muted-foreground flex items-center gap-1">
                    <Tag className="w-3 h-3" /> Tags
                  </label>
                  <input id="contact-form-tags" type="text" placeholder="VIP, Wedding, Corporate..." {...register("tags")} className="kf-input w-full" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-ageGroup" className="text-xs text-muted-foreground flex items-center gap-1">
                    <Users className="w-3 h-3" /> Age Group
                    <span className="text-[10px] text-muted-foreground/60 ml-1">(optional)</span>
                  </label>
                  <Controller
                    name="ageGroup"
                    control={control}
                    render={({ field }) => (
                      <select id="contact-form-ageGroup" {...field} className="kf-input w-full">
                        <option value="">Not specified</option>
                        {CONTACT_AGE_GROUPS.map((g) => (
                          <option key={g} value={g}>{CONTACT_AGE_GROUP_LABELS[g]}</option>
                        ))}
                      </select>
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-form-birthday" className="text-xs text-muted-foreground flex items-center gap-1">
                    <CalendarClock className="w-3 h-3" /> Birthday
                    <span className="text-[10px] text-muted-foreground/60 ml-1">(optional)</span>
                  </label>
                  <input
                    id="contact-form-birthday"
                    type={birthdayInputType}
                    placeholder="YYYY-MM-DD"
                    {...register("birthday")}
                    className="kf-input w-full"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">Status</label>
                <Controller
                  name="status"
                  control={control}
                  render={({ field }) => (
                    <div className="flex flex-wrap gap-2">
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => field.onChange(s)}
                          className={`px-3 min-h-[44px] text-sm rounded-lg transition-all ${field.value === s ? "kf-btn-primary" : "kf-btn-secondary"}`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-form-initialNote" className="text-xs text-muted-foreground flex items-center gap-1">
                  <FileText className="w-3 h-3" /> Initial Note
                </label>
                <textarea
                  id="contact-form-initialNote"
                  placeholder="Add any notes about this contact (e.g., 'Met at trade show', 'Referred by Sarah')..."
                  {...register("initialNote")}
                  className="kf-input w-full min-h-[80px] resize-none"
                  rows={3}
                />
              </div>
            </div>
          )}

          <SectionHeader label="Relationship" icon={Heart} open={sections.relationship} onToggle={() => toggle("relationship")} />
          {sections.relationship && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Heart className="w-3 h-3" /> Relationship Type
                  </label>
                  <Controller
                    name="relationshipType"
                    control={control}
                    render={({ field }) => (
                      <select {...field} className="kf-input w-full">
                        <option value="">Not specified</option>
                        {CONTACT_RELATIONSHIP_TYPES.map((t) => (
                          <option key={t} value={t}>{CONTACT_RELATIONSHIP_TYPE_LABELS[t]}</option>
                        ))}
                      </select>
                    )}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Zap className="w-3 h-3" /> Priority
                  </label>
                  <Controller
                    name="priority"
                    control={control}
                    render={({ field }) => (
                      <select {...field} className="kf-input w-full">
                        <option value="">Not specified</option>
                        {CONTACT_PRIORITIES.map((p) => (
                          <option key={p} value={p}>{CONTACT_PRIORITY_LABELS[p]}</option>
                        ))}
                      </select>
                    )}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <CalendarClock className="w-3 h-3" /> Next Scheduled Interaction
                </label>
                <input type="date" {...register("nextScheduledInteraction")} className="kf-input w-full" />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <User className="w-3 h-3" /> Referred By
                </label>
                <input type="text" placeholder="Contact name or email" {...register("referredBy")} className="kf-input w-full" />
              </div>
            </div>
          )}

          <SectionHeader label="Professional" icon={Briefcase} open={sections.professional} onToggle={() => toggle("professional")} />
          {sections.professional && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Briefcase className="w-3 h-3" /> Job Title
                  </label>
                  <input type="text" placeholder="e.g. Marketing Director" {...register("jobTitle")} className="kf-input w-full" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Building2 className="w-3 h-3" /> Department
                  </label>
                  <input type="text" placeholder="e.g. Sales" {...register("department")} className="kf-input w-full" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Shield className="w-3 h-3" /> Industry
                  </label>
                  <input type="text" placeholder="e.g. Technology" {...register("industry")} className="kf-input w-full" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Tag className="w-3 h-3" /> Segment
                  </label>
                  <input type="text" placeholder="e.g. Enterprise" {...register("segment")} className="kf-input w-full" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" /> Lifecycle Stage
                </label>
                <input type="text" placeholder="e.g. onboarding" {...register("lifecycleStage")} className="kf-input w-full" />
              </div>
            </div>
          )}

          <SectionHeader label="Alternate Contact" icon={Phone} open={sections.altContact} onToggle={() => toggle("altContact")} />
          {sections.altContact && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Mail className="w-3 h-3" /> Secondary Email
                  </label>
                  <input id="contact-form-secondaryEmail" type={emailInputType} inputMode="email" placeholder="alternate@example.com" {...register("secondaryEmail", { onChange: () => unmarkField("secondaryEmail") })} aria-invalid={errors.secondaryEmail || refusedField("secondaryEmail") ? true : undefined} aria-describedby={errors.secondaryEmail || refusedField("secondaryEmail") ? "contact-form-secondaryEmail-error" : undefined} className={`kf-input w-full ${errors.secondaryEmail || refusedField("secondaryEmail") ? "border-destructive ring-1 ring-destructive" : ""}`} />
                  <FieldError id="contact-form-secondaryEmail-error" error={errors.secondaryEmail?.message ?? refusedField("secondaryEmail")} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <Phone className="w-3 h-3" /> Secondary Phone
                  </label>
                  <input type="tel" placeholder="+1 868 123 4567" {...register("secondaryPhone")} className={`kf-input w-full ${errors.secondaryPhone ? "border-destructive ring-1 ring-destructive" : ""}`} />
                  <FieldError error={errors.secondaryPhone?.message} />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" /> WhatsApp Number
                </label>
                <input id="contact-form-whatsappNumber" type="tel" placeholder="+1 868 123 4567" {...register("whatsappNumber", { onChange: () => setWhatsappOwn(true) })} className="kf-input w-full" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" /> Preferred Channel
                </label>
                <Controller
                  name="preferredChannel"
                  control={control}
                  render={({ field }) => (
                    <select {...field} className="kf-input w-full">
                      {/* An edit shows a customer with no channel as that, not as the first option (FU-CONTACT-EDIT-DOOR). */}
                      {isEditing && <option value="">Not set</option>}
                      {CHANNELS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  )}
                />
              </div>
            </div>
          )}

          <SectionHeader label="Address" icon={MapPin} open={sections.address} onToggle={() => toggle("address")} />
          {sections.address && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Address Line 1
                </label>
                <input type="text" placeholder="123 Main St" {...register("addressLine1")} className="kf-input w-full" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Address Line 2
                </label>
                <input type="text" placeholder="Apt 4B" {...register("addressLine2")} className="kf-input w-full" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> City
                  </label>
                  <input type="text" placeholder="Port of Spain" {...register("city")} className="kf-input w-full" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> State / Province
                  </label>
                  <input type="text" placeholder="Trinidad" {...register("state")} className="kf-input w-full" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> Postal Code
                  </label>
                  <input type="text" placeholder="00000" {...register("postalCode")} className="kf-input w-full" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> Country
                  </label>
                  <input type="text" placeholder="Trinidad and Tobago" {...register("country")} className="kf-input w-full" />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Timezone
                </label>
                <input type="text" placeholder="America/Port_of_Spain" {...register("timezone")} className="kf-input w-full" />
              </div>
            </div>
          )}

          <SectionHeader label="Social Links" icon={Link2} open={sections.socialLinks} onToggle={() => toggle("socialLinks")} />
          {sections.socialLinks && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Linkedin className="w-3 h-3" /> LinkedIn URL
                </label>
                <input id="contact-form-linkedinUrl" type={linkInputType} inputMode="url" placeholder="https://linkedin.com/in/..." {...register("linkedinUrl")} aria-invalid={errors.linkedinUrl ? true : undefined} aria-describedby={errors.linkedinUrl ? "contact-form-linkedinUrl-error" : undefined} className={`kf-input w-full ${errors.linkedinUrl ? "border-destructive ring-1 ring-destructive" : ""}`} />
                <FieldError id="contact-form-linkedinUrl-error" error={errors.linkedinUrl?.message} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Instagram className="w-3 h-3" /> Instagram URL
                </label>
                <input id="contact-form-instagramUrl" type={linkInputType} inputMode="url" placeholder="https://instagram.com/..." {...register("instagramUrl")} aria-invalid={errors.instagramUrl ? true : undefined} aria-describedby={errors.instagramUrl ? "contact-form-instagramUrl-error" : undefined} className={`kf-input w-full ${errors.instagramUrl ? "border-destructive ring-1 ring-destructive" : ""}`} />
                <FieldError id="contact-form-instagramUrl-error" error={errors.instagramUrl?.message} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Twitter className="w-3 h-3" /> Twitter URL
                </label>
                <input id="contact-form-twitterUrl" type={linkInputType} inputMode="url" placeholder="https://twitter.com/..." {...register("twitterUrl")} aria-invalid={errors.twitterUrl ? true : undefined} aria-describedby={errors.twitterUrl ? "contact-form-twitterUrl-error" : undefined} className={`kf-input w-full ${errors.twitterUrl ? "border-destructive ring-1 ring-destructive" : ""}`} />
                <FieldError id="contact-form-twitterUrl-error" error={errors.twitterUrl?.message} />
              </div>
            </div>
          )}

          <SectionHeader label="Preferences" icon={Users} open={sections.preferences} onToggle={() => toggle("preferences")} />
          {sections.preferences && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Users className="w-3 h-3" /> Display Name
                </label>
                <input type="text" placeholder="How they prefer to be called" {...register("displayName")} className="kf-input w-full" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Users className="w-3 h-3" /> Language
                </label>
                <input type="text" placeholder="e.g. English, Spanish" {...register("language")} className="kf-input w-full" />
              </div>
              <div className="flex items-center gap-3">
                <Controller
                  name="marketingOptIn"
                  control={control}
                  render={({ field }) => (
                    <input
                      id="contact-form-marketingOptIn"
                      type="checkbox"
                      checked={field.value}
                      onChange={field.onChange}
                      className="h-4 w-4 rounded border-border"
                    />
                  )}
                />
                <label htmlFor="contact-form-marketingOptIn" className="text-sm text-muted-foreground">
                  Marketing opt-in
                </label>
              </div>
              <div className="flex items-center gap-3">
                <Controller
                  name="doNotContact"
                  control={control}
                  render={({ field }) => (
                    <input
                      id="contact-form-doNotContact"
                      type="checkbox"
                      checked={field.value}
                      onChange={field.onChange}
                      className="h-4 w-4 rounded border-border"
                    />
                  )}
                />
                <label htmlFor="contact-form-doNotContact" className="text-sm text-muted-foreground">
                  Do not contact
                </label>
              </div>
            </div>
          )}

          <SectionHeader label="Structured Custom Fields" icon={Zap} open={sections.typedCustomFields} onToggle={() => toggle("typedCustomFields")} />
          {sections.typedCustomFields && (
            <ContactCustomFields
              businessId={businessId}
              // The values the form will submit, seeded with the contact's stored
              // ones: a change is merged into them, so editing one field (adding a
              // MULTI_SELECT option) never submits the others blank.
              values={customFieldValues}
              onChange={setCustomFieldValues}
            />
          )}

          <SectionHeader label="Legacy Custom Fields" icon={Zap} open={sections.customFieldsSection} onToggle={() => toggle("customFieldsSection")} />
          {sections.customFieldsSection && (
            <div className="space-y-3">
              {fields.map((field, index) => (
                <div key={field.id} className="flex flex-wrap gap-2">
                  <input
                    placeholder="Field name"
                    {...register(`customFields.${index}.key` as const)}
                    aria-invalid={errors.customFields?.[index]?.key ? true : undefined}
                    className={`kf-input flex-1 ${errors.customFields?.[index]?.key ? "border-destructive ring-1 ring-destructive" : ""}`}
                  />
                  <input
                    placeholder="Value"
                    {...register(`customFields.${index}.value` as const)}
                    className="kf-input flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  {errors.customFields?.[index]?.key?.message && (
                    <p role="alert" className="basis-full text-xs text-destructive">{errors.customFields[index]?.key?.message}</p>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => append({ key: "", value: "" })}
                className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80"
              >
                <Plus className="h-3 w-3" /> Add custom field
              </button>
            </div>
          )}

          <SectionHeader label="Internal Notes" icon={FileText} open={sections.internalNotes} onToggle={() => toggle("internalNotes")} />
          {sections.internalNotes && (
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground flex items-center gap-1">
                <FileText className="w-3 h-3" /> Internal Notes
              </label>
              <textarea
                placeholder="Notes visible only to your team..."
                {...register("notesInternal")}
                className="kf-input w-full min-h-[80px] resize-none"
                rows={3}
              />
            </div>
          )}
            </>
          )}

          {refusal && (
            <p role="alert" data-testid="contact-form-refusal" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {refusal.message}
            </p>
          )}

          <div className="pt-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={loading || submitting || checkingDuplicates || pendingSubmit || !firstName.trim() || hasErrors}
              className="kf-btn-primary flex-1 disabled:opacity-50"
            >
              {loading || submitting || checkingDuplicates || pendingSubmit ? "Saving..." : isEditing ? "Save Changes" : "Add Contact"}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="kf-btn-secondary flex-1"
            >
              Cancel
            </button>
          </div>
        </form>
      </motion.div>

      <ConfirmDialog
        open={showDiscardDialog}
        title="Unsaved Changes"
        message="You have unsaved changes. Discard?"
        confirmLabel="Discard"
        cancelLabel="Keep Editing"
        variant="danger"
        onConfirm={() => {
          setShowDiscardDialog(false);
          onCancel();
        }}
        onCancel={() => setShowDiscardDialog(false)}
      />

      <ConfirmDialog
        open={duplicateDialog.open}
        title="Possible duplicate contact"
        message={
          duplicateDialog.duplicates.length > 0
            ? `We found ${duplicateDialog.duplicates.length} similar contact(s): ${duplicateDialog.duplicates.map((d) => d.name).join(", ")}. Do you want to save anyway?`
            : ""
        }
        confirmLabel="Save Anyway"
        cancelLabel="Cancel"
        onConfirm={confirmDuplicateSubmit}
        onCancel={() => setDuplicateDialog({ open: false, duplicates: [] })}
      />
    </motion.div>
  );
}

export function ContactForm(props: ContactFormProps) {
  if (typeof document === "undefined") return null;
  return createPortal(<ContactFormInner {...props} />, document.body);
}
