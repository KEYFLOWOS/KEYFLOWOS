"use client";

import { ReadFailureNote } from "./read-failure-note";
import type { BlockRead } from "./use-expenses-data";
import React, { useState, useRef, useId, useCallback, useEffect } from "react";
import { X, Upload, Camera, Image as ImageIcon, Repeat, FileText, Sparkles, Loader2, HardDrive, Receipt, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Expense, ExpenseCategory, PAYMENT_METHODS, createExpense, updateExpense, extractReceipt, createRecurringExpense } from "@/lib/client";
import { createBill, type CreateBillBody } from "@/lib/api/finance";
import { formatCurrency as formatMoney } from "@/lib/currency";
import { businessCurrency, businessTimeZone, dayInZone, dayInZoneWithin, FIRST_EXPENSE_YEAR, latestExpenseDay, recurringScheduleBody, todayInBusinessZone, useShownBusiness, canStartFor, refusedStart, startRefusal, BUSINESS_CHANGED_ELSEWHERE, writeFailure } from "./expense-utils";
import { useUpload } from "@/hooks/use-upload";
import { useDriveUpload } from "@/hooks/use-drive-upload";
import { API_BASE } from "@/lib/api";
import { SideSheet } from "../../commerce/components/side-sheet";
import type { ProjectOption, ContactOption, ServiceOption } from "./use-expenses-data";
import { motion, AnimatePresence } from "framer-motion";
import { readDateValue, isOwnUploadPath, isCalendarDate, echoed, receiptKind, RECEIPT_STORED_NOTE, RECEIPT_UNAVAILABLE_NOTE } from "./expense-form-helpers";
import { DrivePickerLazy } from "./expense-drive-picker-lazy";

export { isOwnUploadPath, receiptKind, RECEIPT_UNAVAILABLE_NOTE, RECEIPT_STORED_NOTE, readDateValue } from "./expense-form-helpers";
export type { ReceiptKind } from "./expense-form-helpers";

interface ExpenseFormSideSheetProps {
  businessId: string;
  categories: ExpenseCategory[];
  editingExpense: Expense | null;
  projects?: ProjectOption[];
  contacts?: ContactOption[];
  services?: ServiceOption[];
  prefill?: ExpensePrefill | null;
  /** EXPENSES-HUB-2 (BUG-059): "bill" opens the sheet as a bill to pay later (the page's Record bill). */
  initialKind?: "expense" | "bill";
  onClose: () => void;
  onSaved: () => void;
  /**
   * R14: the check that the business this was opened for is still the one shown. A parent with the data hook passes
   * its ref-based `isCurrentBusiness`; without it, the component's own latest `businessId` (useShownBusiness).
   */
  isCurrentBusiness?: (businessId: string) => boolean;
  /** R24b: the reads behind the category list and the links; a refused one is said, never shown as none. */
  categoriesRead?: BlockRead;
  onRetryCategories?: () => void;
  linksRead?: BlockRead;
  onRetryLinks?: () => void;
}

export interface ExpensePrefill {
  description?: string;
  amount?: number;
  date?: string;
  vendor?: string;
  receiptUrl?: string;
  /** The photo behind receiptUrl when the page uploaded it (EXPENSES-HUB-3 COR MINOR-2: the save makes its Drive copy). */
  receiptFile?: File;
}

const ACCENT = "rgb(244,63,94)";

 // rose-500
const ACCENT_BG = "rgba(244,63,94,0.15)";

const ACCENT_BORDER = "rgba(244,63,94,0.3)";

export function ExpenseFormSideSheet({
  businessId,
  categories,
  editingExpense,
  projects = [],
  contacts = [],
  services = [],
  prefill,
  initialKind = "expense",
  onClose,
  onSaved,
  isCurrentBusiness: hookCheck,
  categoriesRead,
  onRetryCategories,
  linksRead,
  onRetryLinks,
}: ExpenseFormSideSheetProps) {
  const shownCheck = useShownBusiness(businessId);
  const isCurrentBusiness = hookCheck ?? shownCheck;
  // R14 MAJOR: a reply for the business this sheet was opened for, landing after the switch to another, says
  // nothing and neither saves nor closes: the sheet now open may be the other business's.
  // R18-2: the same test as the start checks (the hook's or the sheet's own check, and the stored id another tab may
  // already have changed): nothing is said, closed or reloaded for a business no longer chosen.
  const live = () => canStartFor(businessId, isCurrentBusiness);
  // BUG-027: the business currency (the server writes it on the expense), never a literal TTD.
  const [currency] = useState(() => businessCurrency(businessId));
  const dueDateId = useId();
  const billToggleId = useId();
  // P267: each field's label is linked to it, so the field is named by its label (it was unnamed to assistive tech).
  const descriptionId = useId();
  const amountId = useId();
  const dateId = useId();
  const dateNoteId = useId();
  const vendorId = useId();
  const categoryFieldId = useId();
  // P267 R1-3: the rest of the sheet's fields, linked to their labels the same way
  const paymentMethodId = useId();
  const tagsId = useId();
  const projectFieldId = useId();
  const clientFieldId = useId();
  const serviceFieldId = useId();
  const notesId = useId();
  const submitHintId = useId();
  const { uploadFile, isUploading: uploading, progress } = useUpload();
  const { uploadToDrive } = useDriveUpload();
  const selectedFileRef = useRef<File | null>(prefill?.receiptFile ?? null);
  // P267 R11 (A1): a stored date that does not read, as first read on the edit path (null when there is none). The
  // saved-date note is about it: it is shown while that value is still the one held.
  // P267 R12-2b: the date input's own "cannot finish this date" state (validity.badInput).
  const [dateBadInput, setDateBadInput] = useState(false);
  // P267 R13 (D-340): the latest day an expense may have, today in the business's zone plus one year, inclusive.
  // R14-3: it is read on each render, so a sheet left open across the business's midnight keeps the earlier day's
  // ceiling (and its input's max) until it next renders; Save is judged on that same render, so no later date is let
  // through, and the first render after midnight (any change or keystroke) moves the ceiling on.
  const latestDay = latestExpenseDay(todayInBusinessZone(new Date(), businessId));
  // R13: a date value's day when it reads strictly (readDateValue) and is no later than latestDay; otherwise null, so
  // a date after the ceiling is refused wherever a date comes from, like any other refused value.
  const allowedDay = (value: string): string | null => {
    const day = readDateValue(value)?.day;
    return day !== undefined && day <= latestDay ? day : null;
  };
  // R11 (A1) / R13: a saved date the sheet cannot use, as first read (null when there is none or it is usable).
  const [unreadStoredDate] = useState(() =>
    editingExpense?.date && allowedDay(editingExpense.date) === null ? editingExpense.date : null);
  // R13 (M1): true from a typed change until the field is left; a typed date's notes wait for it to be false.
  const [dateTyping, setDateTyping] = useState(false);
  // R14-2: the date as it was when the field was last left (taken when typing starts, so it is only read while a date
  // is being typed), which Save's status text speaks of then; Save's own block follows the value throughout.
  const [dateAtLeave, setDateAtLeave] = useState<string | null>(null);
  // R13 (N1): the date's live region is mounted empty on commit 1 and populated via ref in an effect so a note
  // present at open is announced by screen readers without triggering a cascading setState re-render.
  const dateNoteRef = useRef<HTMLParagraphElement | null>(null);
  const [formData, setFormData] = useState(() => {
    if (editingExpense) {
      return {
        description: editingExpense.description,
        amount: String(editingExpense.amount),
        // P267 R8 (item 9): a saved date read the same strict way, as a document date (its written date part); one that
        // does not read is kept as stored (shown as no date, so Save asks for one), never cut to a plausible day and
        // never replaced by today.
        date: editingExpense.date ? (allowedDay(editingExpense.date) ?? editingExpense.date) : "",
        vendor: editingExpense.vendor || "",
        categoryId: editingExpense.categoryId || "",
        notes: editingExpense.notes || "",
        receiptUrl: editingExpense.receiptUrl || "",
        receiptMimeType: "",
        paymentMethod: editingExpense.paymentMethod || "",
        tags: editingExpense.tags?.join(", ") || "",
        isRecurring: editingExpense.isRecurring,
        recurringFrequency: editingExpense.recurringFrequency || "MONTHLY",
        projectId: editingExpense.projectId || "",
        contactId: editingExpense.contactId || "",
        serviceId: editingExpense.serviceId || "",
        isBill: false,
        dueDate: "",
      };
    }
    // BUG-028: today in Trinidad (the business's zone), not the UTC date (tomorrow after 20:00 in Port of Spain).
    const dateValue = prefill?.date ?? todayInBusinessZone(new Date(), businessId);
    // P267 R6 / R7: a prefill's date, read strictly (readDateValue). A value with a zone is an instant: the
    // business's day of it. With no zone, its written date part (the date the owner wrote; the device's zone never
    // moves it). Anything else starts on today in the business's zone: new Date would read "2026-02-30" as 2026-03-02
    // and "12/03/2026" as 3 December, plausible days the owner never saw.
    const prefillDay = (value: string): string => {
      const read = readDateValue(value);
      const today = todayInBusinessZone(new Date(), businessId);
      // R10-3 / R12 / R13: the day (a zoned instant's day in the business's zone) must lie in 1900-01-01..latestDay,
      // or today.
      const day = !read ? null : read.instant ? dayInZoneWithin(read.instant, businessTimeZone(businessId)) : read.day;
      return day !== null && day <= latestDay ? day : today;
    };
    return {
      description: prefill?.description ?? "",
      amount: typeof prefill?.amount === "number" ? String(prefill.amount) : "",
      date: prefillDay(String(dateValue)),
      vendor: prefill?.vendor ?? "",
      categoryId: "",
      notes: "",
      receiptUrl: prefill?.receiptUrl ?? "",
      receiptMimeType: "",
      paymentMethod: "",
      tags: "" as string,
      isRecurring: false,
      recurringFrequency: "MONTHLY",
      projectId: "",
      contactId: "",
      serviceId: "",
      isBill: initialKind === "bill",
      dueDate: "",
    };
  });
  // A bill is recorded new; an expense being edited stays what it is.
  const isBill = !editingExpense && formData.isBill;

  const [extracting, setExtracting] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showDrivePicker, setShowDrivePicker] = useState(false);

  /**
   * EXPENSES-HUB-2 (BUG-061): a recurring expense (new, or an edit that makes
   * it recurring) creates its schedule through the existing route; the expense
   * saved now is this period's, so the schedule is next due one period later.
   * Answers the refusal, if any.
   */
  const createSchedule = async (bill: boolean, zone?: string): Promise<string | null> => {
    const body = recurringScheduleBody({
      description: formData.description.trim(),
      amount: parseFloat(formData.amount),
      date: formData.date,
      frequency: formData.recurringFrequency,
      vendor: formData.vendor.trim() || null,
      paymentMethod: formData.paymentMethod || null,
      categoryId: formData.categoryId || null,
      notes: formData.notes.trim() || null,
      projectId: formData.projectId || null,
      contactId: formData.contactId || null,
      serviceId: formData.serviceId || null,
      bill: bill ? { dueDate: formData.dueDate || null } : null,
    }, businessId, zone);
    try {
      const res = await createRecurringExpense(businessId, body);
      // R24-1: a schedule that answers no row was not created either.
      return writeFailure(res, "create the schedule", true);
    } catch (err) {
      return err instanceof Error ? err.message : "the request failed";
    }
  };

  const submit = async () => {
    // P267 R2-1: Date is marked required, so it is required here too (an empty date was saved as today by the server).
    // R4-1 / R5-1: Save is aria-disabled (not disabled) while a required field is empty, so it stays focusable and
    // its "Still needed" description is heard. Activating it (a click, or Enter or Space, which a native button turns
    // into a click) is refused by handleSubmit before it takes the flight; this guard is defence in depth for any
    // other caller of submit(), unreachable through Save.
    if (missingRequired.length > 0) return;
    // R16-3: checked before anything is sent. Another tab's switch can reach the stored id before its storage event
    // reaches this tab (so before the page's own check knows): nothing is saved for the business no longer chosen.
    if (refusedStart(businessId, isCurrentBusiness)) return;
    // R18-8: this business's zone, taken now: a later step must not date itself in another business's zone.
    const zone = businessTimeZone(businessId);
    const tags = formData.tags ? formData.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
    // No currency: the server writes the business currency (FOLLOW3-B4, D-13).
    const payload: Partial<Expense> = {
      description: formData.description.trim(),
      amount: parseFloat(formData.amount),
      date: formData.date,
      vendor: formData.vendor.trim() || undefined,
      categoryId: formData.categoryId || undefined,
      notes: formData.notes.trim() || undefined,
      receiptUrl: formData.receiptUrl.trim() || undefined,
      paymentMethod: formData.paymentMethod || undefined,
      tags,
      isRecurring: formData.isRecurring,
      recurringFrequency: formData.isRecurring ? formData.recurringFrequency : undefined,
      projectId: formData.projectId || null,
      contactId: formData.contactId || null,
      serviceId: formData.serviceId || null,
    };
    const makesSchedule = formData.isRecurring && !(editingExpense && editingExpense.isRecurring);
    try {
      let expenseId = editingExpense?.id;
      const notices: string[] = [];
      if (isBill) {
        // BUG-059: a bill to pay later goes through the bill door (status BILL, payables), never as a paid expense.
        const billBody: CreateBillBody = {
          description: payload.description!,
          amount: payload.amount!,
          date: formData.date,
          dueDate: formData.dueDate || undefined,
          vendor: payload.vendor ?? undefined,
          notes: payload.notes ?? undefined,
          categoryId: formData.categoryId || undefined,
          contactId: formData.contactId || undefined,
        };
        const res = await createBill(businessId, billBody);
        if (res?.error || !res?.data) {
          if (live()) toast.error(res?.error || "Failed to record bill");
          return;
        }
        // R17-1: the first write has landed for this business. The rest of this save (the bill's extra fields, its
        // schedule, its Drive copy) completes for it even if the business shown changes now, so a bill is never left
        // without its schedule; nothing of it is said, closed or reloaded on another business (the checks below).
        expenseId = res.data.id;
        // The bill door takes no receipt, tags, project or service: they are written onto the bill it created.
        const extra: Partial<Expense> = {};
        if (payload.receiptUrl) extra.receiptUrl = payload.receiptUrl;
        if (tags.length) extra.tags = tags;
        if (formData.isRecurring) {
          extra.isRecurring = true;
          extra.recurringFrequency = formData.recurringFrequency;
        }
        if (formData.projectId) extra.projectId = formData.projectId;
        if (formData.serviceId) extra.serviceId = formData.serviceId;
        if (Object.keys(extra).length) {
          // R25-7: the notice names what this bill carried and was not saved (not a receipt it never had).
          const parts = [
            extra.receiptUrl ? "receipt" : null,
            extra.tags ? "tags" : null,
            extra.isRecurring ? "recurring frequency" : null,
            extra.projectId ? "project" : null,
            extra.serviceId ? "service" : null,
          ].filter((p): p is string => p !== null);
          const named = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
          const patched = await updateExpense(businessId, res.data.id, extra);
          const notSaved = writeFailure(patched, `save its ${named}`, true);
          if (notSaved) notices.push(`its ${named} ${parts.length > 1 || parts[0] === "tags" ? "were" : "was"} not saved: ${notSaved}`);
        }
      } else {
        const res = editingExpense
          ? await updateExpense(businessId, editingExpense.id, payload)
          : await createExpense(businessId, payload);
        // FOLLOW3-B7 (D-67): a refused save (409 on a posted expense's amount) is shown, never reported as saved.
        if (res?.error) {
          if (live()) toast.error(res.error);
          return;
        }
        // R24-1: a create or an update that answers no row did not save.
        if (!res?.data) {
          if (live()) toast.error("Failed to save expense");
          return;
        }
        // R17-1: the first write has landed; the schedule and Drive copy below still complete for this business.
        if (!editingExpense && res.data) expenseId = res.data.id;
      }

      if (makesSchedule) {
        const refused = await createSchedule(isBill, zone);
        if (refused) notices.push(`its recurring schedule was not created: ${refused}`);
      }

      // Upload receipt to Google Drive if a file was selected
      if (expenseId && selectedFileRef.current && formData.receiptUrl) {
        const file = selectedFileRef.current;
        // R2-1: the expense is saved by now. A Drive copy that cannot be made is said with it, never as a failed save
        // (which kept the sheet open, so a second Save made a duplicate).
        let arr: ArrayBuffer | null = null;
        try {
          arr = await file.arrayBuffer();
        } catch (__nfErr) { console.warn(`[expense-form-sidesheet] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
          notices.push("its Drive copy was not made");
        }
        if (arr) uploadToDrive({
          businessId,
          entityType: "expense",
          entityId: expenseId,
          fileName: `Receipt-${formData.description || "Expense"}-${dayInZone(new Date(), zone)}.${file.name.split(".").pop()}`,
          mimeType: file.type || "application/octet-stream",
          content: arr,
          contentFormat: "binary",
          silent: true,
        }).then((ok) => {
          if (!live()) return;
          // R24-1: the Drive hook answers its failure as false (it does not throw): said, as a throw is.
          if (ok) toast.success("Receipt saved to Drive");
          else toast.error("Expense saved, but its Drive copy was not made");
        }).catch(() => { if (live()) toast.error("Expense saved, but its Drive copy was not made"); });
      }

      // The schedule and Drive steps await too: the business is checked again before anything is said or closed.
      if (!live()) return;
      const what = isBill ? "Bill recorded" : "Expense saved";
      if (notices.length) toast.error(`${what}, but ${notices.join("; and ")}`);
      else toast.success(isBill ? "Bill recorded: pay it when it is due" : what);
      selectedFileRef.current = null;
      onSaved();
      onClose();
    } catch (_err) {
      if (live()) toast.error(isBill ? "Failed to record bill" : "Failed to save expense");
    }
  };

  // COR-F3: one save at a time: a double click (or a second tap while the first is in flight) sends nothing.
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const handleSubmit = async () => {
    // P267 R5-1: a press on a blocked Save is refused before it takes the flight, so nothing goes busy for a render
    // (Close and Cancel would be disabled, P257). submit() keeps its own guard for any other caller.
    if (missingRequired.length > 0) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await submit();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  // P256: while a save is submitting the sheet stays open (as Pay does): Cancel is disabled, and Escape, the overlay
  // and the header's Close do nothing. A sheet closed mid-save and reopened on the same read was then closed by the
  // first save's late reply, losing what had been typed. The save's own success still closes it (submit calls onClose).
  // P257 R1-1: memoised (belt-and-braces; the SideSheet reads onClose through a ref).
  const closeUnlessSaving = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // S-m3 / R17-2: the presign is sent for the stored business (hooks/use-upload.ts); a sheet for another one, or one
    // no longer shown, refuses first.
    {
      const refusal = startRefusal(businessId, isCurrentBusiness);
      if (refusal) {
        toast.error(refusal === BUSINESS_CHANGED_ELSEWHERE ? "The business changed in another tab. Close this sheet and reload, then add the receipt." : refusal);
        return;
      }
    }
    selectedFileRef.current = file;
    try {
      const uploaded = await uploadFile(file);
      if (!live()) return;
      if (uploaded && !isOwnUploadPath(uploaded.objectPath, businessId)) {
        // SEC-EXH3-1: a path issued for another business is never attached to this one's expense.
        selectedFileRef.current = null;
        toast.error("Couldn't attach the receipt: it was stored for another business. Try again.");
      } else if (uploaded) {
        const path = uploaded.objectPath;
        const receiptUrl = path.startsWith("http") ? path : `${API_BASE}${path}`;
        setFormData((prev) => ({ ...prev, receiptUrl, receiptMimeType: file.type }));
        toast.success("Receipt uploaded");
        setScanError(null);
      } else {
        toast.error("Failed to upload receipt");
      }
    } catch (_err) {
      if (live()) toast.error("Failed to upload receipt");
    }
  };

  const handleDriveSelect = (file: { id: string; name: string; mimeType: string }) => {
    const receiptUrl = `https://drive.google.com/file/d/${file.id}/view`;
    setFormData((prev) => ({ ...prev, receiptUrl, receiptMimeType: file.mimeType }));
    setShowDrivePicker(false);
    setScanError(null);
  };

  const handleExtractReceipt = async () => {
    if (!formData.receiptUrl) return;
    if (refusedStart(businessId, isCurrentBusiness)) return;
    setExtracting(true);
    setScanError(null);
    try {
      const res = await extractReceipt(businessId, { url: formData.receiptUrl, filename: "receipt.jpg" });
      // R23-1: a reply after a switch says and writes nothing; the button is freed in the finally below.
      if (!live()) return;
      if (res.error) {
        setScanError(res.error);
        toast.error(res.error);
        return;
      }
      const data = res.data;
      if (data?.invoiceData) {
        const inv = data.invoiceData;
        setFormData((prev) => ({
          ...prev,
          description: inv.lineItems?.[0]?.description || prev.description,
          amount: String(inv.total || inv.subtotal || prev.amount),
          vendor: inv.contactName || prev.vendor,
          // P267 R3-1: only a plain date is taken; "12/03/2026" would leave the date input looking empty while held.
          // P267 R7-4: a receipt's issueDate is a document date: its written date part when the whole value reads
          // strictly (readDateValue), otherwise the form's date is kept. R8-3: deliberately unlike a prefill, whose zoned
          // value is an instant (the business's day of it): a receipt's date is the day printed on it.
          // R13 (D-340): and no later than latestDay
          date: (typeof inv.issueDate === "string" && allowedDay(inv.issueDate)) || prev.date,
        }));
        toast.success(`Receipt extracted (${Math.round((data.confidence || 0) * 100)}% confidence)`);
      } else {
        toast.info("Could not extract data from receipt");
      }
    } catch (_err) {
      // R22-2: as the reply above, a failure answering after the switch says nothing.
      if (live()) toast.error("Extraction failed");
    } finally {
      // R23-1: whatever answered, and whichever business is shown now, Extract is usable again: another tab can
      // switch away and back while it is out, and the sheet is then this business's again.
      setExtracting(false);
    }
  };

  const selectedCategory = categories.find((c) => c.id === formData.categoryId);
  const hasLinking = projects.length > 0 || contacts.length > 0 || services.length > 0;
  const amountNum = parseFloat(formData.amount || "0");
  // P267 R2-1/R3-2: the required fields left empty, in the form's order. Date counts as filled only as a calendar day
  // written YYYY-MM-DD, from 1900-01-01 to latestDay (isCalendarDate, R4-2 / R10-3 / R12; R13, D-340).
  // R10-4 / R11 / R12 / R13: what the sheet says about a date it cannot use. A stored date that cannot be used, still
  // held, is named (N2: on the edit path only), at once. A typed date is judged once the field is left (R13, M1: a
  // date input sends 0002, 0020, 0202 while 2026 is typed): a date the browser holds but cannot finish
  // (validity.badInput: in Chromium, a fifth year digit restarts the year field) is asked to be finished; a date before
  // 1900 is told the floor; a calendar day after latestDay, or a year of five or more digits, is told the ceiling (a
  // date input takes years up to 275760; Chromium keeps the last four digits of a longer one); anything else is told
  // the range. An empty date says nothing (M1 of R10). Save's block follows the value throughout.
  const usableDate = isCalendarDate(formData.date) && formData.date <= latestDay;
  const storedDateHeld = unreadStoredDate !== null && formData.date === unreadStoredDate;
  const storedDay = storedDateHeld ? readDateValue(unreadStoredDate)?.day : undefined;
  const dateNote = storedDateHeld
    ? storedDay !== undefined
      ? `The saved date "${echoed(unreadStoredDate)}" is more than a year ahead. Choose a date within the next year.`
      : `The saved date "${echoed(unreadStoredDate)}" could not be read as a day from 1900-01-01 to ${latestDay}. Choose the expense's date to save it.`
    : dateTyping
      ? null
      : dateBadInput
        ? "Finish the date (day, month and 4-digit year)."
        : formData.date !== "" && !usableDate
          ? /^\d{4}-/.test(formData.date) && Number(formData.date.slice(0, 4)) < FIRST_EXPENSE_YEAR
            ? `Choose a date from ${FIRST_EXPENSE_YEAR} onward.`
            : isCalendarDate(formData.date) || /^\d{5,}-/.test(formData.date)
              ? "Choose a date within the next year."
              : `The date could not be read. Choose a date from 1900-01-01 to ${latestDay}.`
          : null;
  // R13 (N1): populate the live region after the first commit (it mounts empty) so a note present at open is announced.
  useEffect(() => {
    if (dateNoteRef.current) {
      dateNoteRef.current.textContent = dateNote ?? "";
    }
  }, [dateNote]);
  const missingRequired = [
    !formData.description.trim() && "Description",
    !formData.amount && "Amount",
    !usableDate && "Date",
  ].filter((f): f is string => Boolean(f));
  // R14-2: what Save's polite status says: the same list, but while a date is being typed its Date entry is the one
  // the date had when the field was last left (a year typed 2, 20, 202 is not announced as missing three times)
  const usableAtLeave = (d: string) => isCalendarDate(d) && d <= latestDay;
  const statusMissing = dateTyping && dateAtLeave !== null
    ? [
      !formData.description.trim() && "Description",
      !formData.amount && "Amount",
      !usableAtLeave(dateAtLeave) && "Date",
    ].filter((f): f is string => Boolean(f))
    : missingRequired;

  return (
    <>
      <SideSheet
        open={true}
        onClose={closeUnlessSaving}
        // P257: the header Close shows it is held while the save is out; closeUnlessSaving stays as the guard for an
        // Escape or click in the same tick as the submit, before this render lands.
        closeDisabled={submitting}
        title={editingExpense ? "Edit Expense" : isBill ? "New Bill" : "New Expense"}
        subtitle={editingExpense ? `Editing ${editingExpense.description}` : isBill ? "Record a bill to pay later" : "Record a business expense"}
        width="md"
        icon={
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: ACCENT_BG, border: `1px solid ${ACCENT_BORDER}` }}
          >
            <Receipt className="w-5 h-5" style={{ color: ACCENT }} />
          </div>
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              <span className="block">Amount</span>
              <span className="font-semibold" style={{ color: ACCENT }}>
                {amountNum > 0 ? formatMoney(amountNum, currency) : "—"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {/* R4-1: a polite status, always present so that its changes are announced; empty when nothing is missing. */}
              <span id={submitHintId} role="status" className="text-[10px] text-muted-foreground text-right">
                {statusMissing.length > 0 ? `Still needed: ${statusMissing.join(", ")}` : ""}
              </span>
              <button
                onClick={closeUnlessSaving}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-white/[0.05] transition-colors border border-border/40 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                aria-disabled={missingRequired.length > 0 || undefined}
                aria-describedby={statusMissing.length > 0 ? submitHintId : undefined}
                aria-busy={submitting || undefined}
                className="px-4 py-2.5 rounded-xl text-xs font-medium transition-colors disabled:opacity-50 aria-disabled:opacity-50 aria-disabled:cursor-not-allowed"
                style={{
                  background: ACCENT_BG,
                  color: ACCENT,
                  border: `1px solid ${ACCENT_BORDER}`,
                }}
              >
                {editingExpense ? "Update Expense" : isBill ? "Record bill" : "Add Expense"}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* EXPENSES-HUB-2 (BUG-059): a bill to pay later, or an expense paid now */}
          {!editingExpense && (
            <div className="p-3 rounded-xl bg-white/[0.02] border border-border/40">
              <label htmlFor={billToggleId} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  id={billToggleId}
                  type="checkbox"
                  checked={formData.isBill}
                  onChange={(e) => setFormData({ ...formData, isBill: e.target.checked })}
                  className="accent-rose-500"
                />
                <FileText className="w-3.5 h-3.5 text-blue-400" />
                Bill to pay later
              </label>
              <p className="text-[10px] text-muted-foreground mt-1 ml-6">
                {formData.isBill ? "Recorded as owed, not paid. Pay it from the bill when it is due." : "Leave unticked for an expense already paid."}
              </p>
            </div>
          )}

          {/* P267 R3-2: what the star means, said once (assistive technology reads aria-required instead). */}
          <p className="text-[10px] text-muted-foreground" aria-hidden="true">* = required</p>

          {/* Description */}
          <div>
            <label htmlFor={descriptionId} className="text-xs text-muted-foreground mb-1.5 block">Description<span aria-hidden="true"> *</span></label>
            <input
              id={descriptionId}
              aria-required="true"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="What was this expense for?"
              className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
            />
          </div>

          {/* Amount + Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={amountId} className="text-xs text-muted-foreground mb-1.5 block">Amount ({currency})<span aria-hidden="true"> *</span></label>
              <input
                id={amountId}
                aria-required="true"
                type="number"
                step="0.01"
                min="0"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                placeholder="0.00"
                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
              />
            </div>
            <div>
              <label htmlFor={dateId} className="text-xs text-muted-foreground mb-1.5 block">Date<span aria-hidden="true"> *</span></label>
              <input
                id={dateId}
                aria-required="true"
                type="date"
                value={formData.date}
                // R12-2b: the browser's own "cannot finish this date" state, read on every input (React's onChange is the
                // native input event) and when the field is left
                onChange={(e) => {
                  if (!dateTyping) setDateAtLeave(formData.date);
                  setFormData({ ...formData, date: e.target.value });
                  setDateBadInput(e.currentTarget.validity?.badInput === true);
                  setDateTyping(true);
                }}
                onBlur={(e) => {
                  setDateBadInput(e.currentTarget.validity?.badInput === true);
                  setDateTyping(false);
                }}
                min="1900-01-01"
                max={latestDay}
                aria-invalid={dateNote ? true : undefined}
                aria-describedby={dateNote ? dateNoteId : undefined}
                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
              />
              {/* P267 R10-4 / R11 / R12: a saved date the sheet cannot read is kept as stored (never cut to a plausible
                  day, never today) and named here, as the input may show it empty (a malformed value) or as a date it
                  cannot save (a five-digit year). R12-3: the live region is always rendered, empty with no note, so a
                  note put into it is announced (a region mounted with its text is not). R13 (N1): a note there at
                  open is put in after the first commit. */}
              <p id={dateNoteId} ref={dateNoteRef} aria-live="polite" className={dateNote ? "mt-1.5 text-xs text-muted-foreground" : undefined} />
            </div>
          </div>

          {/* Vendor + Category */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={vendorId} className="text-xs text-muted-foreground mb-1.5 block">Vendor</label>
              <input
                id={vendorId}
                value={formData.vendor}
                onChange={(e) => setFormData({ ...formData, vendor: e.target.value })}
                placeholder="Vendor name"
                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
              />
            </div>
            <div>
              <label htmlFor={categoryFieldId} className="text-xs text-muted-foreground mb-1.5 block">Category</label>
              <div className="relative">
                <select
                  id={categoryFieldId}
                  value={formData.categoryId}
                  onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
                >
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ReadFailureNote read={categoriesRead} onRetry={onRetryCategories} className="mt-1 text-xs text-muted-foreground" />
                {selectedCategory && (
                  <div
                    className="absolute right-8 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full"
                    style={{ background: selectedCategory.color || "#6366f1" }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Payment Method + Tags */}
          <div className="grid grid-cols-2 gap-3">
            {isBill ? (
              <div>
                <label htmlFor={dueDateId} className="text-xs text-muted-foreground mb-1.5 block">Due date</label>
                <input
                  id={dueDateId}
                  type="date"
                  value={formData.dueDate}
                  min={formData.date || undefined}
                  onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
                />
              </div>
            ) : (
              <div>
                <label htmlFor={paymentMethodId} className="text-xs text-muted-foreground mb-1.5 block">Payment Method</label>
                <select
                  id={paymentMethodId}
                  value={formData.paymentMethod}
                  onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
                >
                  <option value="">Select method</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor={tagsId} className="text-xs text-muted-foreground mb-1.5 block">Tags</label>
              <input
                id={tagsId}
                value={formData.tags}
                onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                placeholder="tag1, tag2, ..."
                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40"
              />
            </div>
          </div>

          {/* Linking. R24b: links that could not be read are said, never left out as if there were none. */}
          <ReadFailureNote read={linksRead} onRetry={onRetryLinks} />
          {hasLinking && (
            <div className="p-3 rounded-xl bg-white/[0.02] border border-border/40 space-y-3">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                Link to Business Entity
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {projects.length > 0 && (
                  <div>
                    <label htmlFor={projectFieldId} className="text-xs text-muted-foreground mb-1 block">Project</label>
                    <select
                      id={projectFieldId}
                      value={formData.projectId}
                      onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                      className="w-full px-2 py-2 rounded-xl bg-white/[0.03] border border-border/40 text-xs text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
                    >
                      <option value="">None</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {contacts.length > 0 && (
                  <div>
                    <label htmlFor={clientFieldId} className="text-xs text-muted-foreground mb-1 block">Client</label>
                    <select
                      id={clientFieldId}
                      value={formData.contactId}
                      onChange={(e) => setFormData({ ...formData, contactId: e.target.value })}
                      className="w-full px-2 py-2 rounded-xl bg-white/[0.03] border border-border/40 text-xs text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
                    >
                      <option value="">None</option>
                      {contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {services.length > 0 && (
                  <div>
                    <label htmlFor={serviceFieldId} className="text-xs text-muted-foreground mb-1 block">Service</label>
                    <select
                      id={serviceFieldId}
                      value={formData.serviceId}
                      onChange={(e) => setFormData({ ...formData, serviceId: e.target.value })}
                      className="w-full px-2 py-2 rounded-xl bg-white/[0.03] border border-border/40 text-xs text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
                    >
                      <option value="">None</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label htmlFor={notesId} className="text-xs text-muted-foreground mb-1.5 block">Notes</label>
            <textarea
              id={notesId}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Additional notes..."
              rows={2}
              className="w-full px-3 py-2.5 rounded-xl bg-white/[0.03] border border-border/40 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-rose-500/40 resize-none"
            />
          </div>

          {/* Recurring */}
          <div className="flex items-center gap-4 p-3 rounded-xl bg-white/[0.02] border border-border/40">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={formData.isRecurring}
                onChange={(e) => setFormData({ ...formData, isRecurring: e.target.checked })}
                className="accent-rose-500"
              />
              <Repeat className="w-3.5 h-3.5 text-blue-400" />
              Recurring expense
            </label>
            {formData.isRecurring && (
              <select
                aria-label="Recurring frequency"
                value={formData.recurringFrequency}
                onChange={(e) => setFormData({ ...formData, recurringFrequency: e.target.value })}
                className="px-3 py-1.5 rounded-xl bg-white/[0.03] border border-border/40 text-xs text-foreground focus:outline-none focus:border-rose-500/40 appearance-none"
              >
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Bi-weekly</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="YEARLY">Yearly</option>
              </select>
            )}
          </div>

          {/* Receipt import */}
          <div className="p-3 rounded-xl bg-white/[0.02] border border-border/40 space-y-3">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Receipt</p>

            {!formData.receiptUrl ? (
              <div className="grid grid-cols-3 gap-2">
                {/* EXPENSES-HUB-3 (journey H4): on a phone a receipt is a photo, so Take photo opens the camera
                    (capture); Upload file keeps any image or PDF from the gallery or the disk. */}
                <label className="flex flex-col items-center gap-1.5 px-3 py-3 min-h-[44px] rounded-xl border border-border/40 hover:border-rose-500/40 hover:bg-rose-500/5 transition-all cursor-pointer text-center">
                  <Camera className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  <span className="text-[10px] font-medium text-muted-foreground">Take photo</span>
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleReceiptUpload} />
                </label>
                <label className="flex flex-col items-center gap-1.5 px-3 py-3 min-h-[44px] rounded-xl border border-border/40 hover:border-rose-500/40 hover:bg-rose-500/5 transition-all cursor-pointer text-center">
                  <Upload className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  <span className="text-[10px] font-medium text-muted-foreground">Upload file</span>
                  <input type="file" accept="image/*,.pdf" className="sr-only" onChange={handleReceiptUpload} />
                </label>
                <button
                  onClick={() => setShowDrivePicker(true)}
                  className="flex flex-col items-center gap-1.5 px-3 py-3 rounded-xl border border-border/40 hover:border-rose-500/40 hover:bg-rose-500/5 transition-all text-center"
                >
                  <HardDrive className="w-4 h-4 text-muted-foreground" />
                  <span className="text-[10px] font-medium text-muted-foreground">Google Drive</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.03] border border-border/30">
                  {formData.receiptUrl.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? (
                    <ImageIcon className="w-4 h-4 text-purple-400 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <span className="text-xs flex-1 min-w-0">
                    <span className="block truncate">Receipt attached</span>
                    {receiptKind(formData.receiptUrl, businessId) === "stored" && (
                      <span className="block text-[10px] text-muted-foreground">{RECEIPT_STORED_NOTE}</span>
                    )}
                    {receiptKind(formData.receiptUrl, businessId) === "unavailable" && (
                      <span className="block text-[10px] text-muted-foreground">{RECEIPT_UNAVAILABLE_NOTE}</span>
                    )}
                  </span>
                  <button
                    onClick={() => setFormData((prev) => ({ ...prev, receiptUrl: "", receiptMimeType: "" }))}
                    className="p-1 rounded hover:bg-white/[0.05] shrink-0"
                  >
                    <X className="w-3 h-3 text-muted-foreground" />
                  </button>
                </div>

                {!scanError && (
                  <button
                    onClick={handleExtractReceipt}
                    disabled={extracting || uploading}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                  >
                    {extracting || uploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {uploading ? `Uploading ${progress}%` : extracting ? "Extracting…" : "Extract with AI"}
                  </button>
                )}

                {scanError && (
                  <div className="flex items-start gap-2 p-2 rounded-lg bg-red-500/5 border border-red-500/20 text-xs text-red-400">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    {scanError}
                  </div>
                )}
              </div>
            )}

            {!formData.receiptUrl && (
              <p className="text-[10px] text-muted-foreground/50">Attach receipts for tax compliance and audit readiness.</p>
            )}
          </div>
        </div>
      </SideSheet>

      {/* Google Drive Picker Modal */}
      <AnimatePresence>
        {showDrivePicker && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[var(--kf-z-stacked)] flex items-center justify-center p-4"
            onClick={() => setShowDrivePicker(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[80vh] bg-card rounded-2xl border border-border/60 shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-border/40">
                <h3 className="text-sm font-semibold">Select Receipt</h3>
                <button
                  onClick={() => setShowDrivePicker(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-muted rounded-xl transition-colors"
                >
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <DrivePickerLazy
                  businessId={businessId}
                  onSelect={handleDriveSelect}
                  allowedMimeTypes={["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
