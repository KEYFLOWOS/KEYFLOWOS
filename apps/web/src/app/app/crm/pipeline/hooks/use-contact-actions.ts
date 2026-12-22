"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ContactFormAccepted, ContactFormData, ContactFormRefusal } from "@/components/contacts/contact-form";
import type { QuickActionType } from "@/components/contacts";
import type { Contact, ContactDetail as ContactDetailAPI } from "@/lib/client";
import { memberModuleLevelsOf, type ModuleLevels } from "@/lib/nav-config";
import { apiGet } from "@/lib/api";
import {
  addContactNote,
  addContactTask,
  completeContactTask,
  reopenContactTask,
  createContact,
  deleteContact,
  importContactsFromFile,
  importContactsFromLink,
  logContactEvent,
  bulkUpdateContacts,
  deleteContactNote,
  deleteContactTask,
  updateContactNote,
  updateContactTask,
  addContactsToList,
} from "@/lib/client";
import { moduleEvents } from "@/lib/module-events";
import { showRefusal } from "@/lib/failure-kit";
import { deleteContactsWithUndo } from "./contacts-bulk-delete";
import { contactWriteBody, openContactEdit, saveContactEdit, saveContactStatus, settledWithin, withSavedContact, type ContactEdit } from "@/components/contacts/contact-edit";

/** One object for "no typed custom field values", so the form's props do not change between renders. */
const NO_CUSTOM_FIELD_VALUES: Record<string, unknown> = {};

/**
 * FU-CONTACT-SEND-QUOTE-DOOR (review SEC-SQD-1): whether a member with `levels` (useMemberModuleLevels) is offered a
 * contact's Send Quote: only one who may write quotes (revenue write or admin), as the WhatsApp sheet's New quote
 * (new-from-whatsapp.tsx). Unknown (no answer yet, a failed read, an answer that does not name revenue) hides nothing:
 * the server still refuses.
 */
export function offersQuote(levels: ModuleLevels): boolean {
  if (!levels) return true;
  const revenue = levels.revenue;
  return revenue === undefined || revenue === "write" || revenue === "admin";
}

/**
 * Whether the Customers screen offers Send Quote (offersQuote), for the member's level on the business the screen is
 * bound to: `businessId` is the screen's own (useContactsPipeline), read from my-access for that business only. Not
 * useMemberModuleLevels, which follows the live selection: after another tab selects another business that would ask
 * my-access for a business this screen does not work on (W9-CUSTOM-FIELDS-TENANT, SEC-R015c-1: the screen names only
 * its own business). Unknown until answered, and on a failed read: hides nothing.
 */
export function useOffersQuote(businessId: string | null): boolean {
  const [answered, setAnswered] = useState<{ businessId: string; levels: ModuleLevels } | null>(null);
  useEffect(() => {
    if (!businessId) return;
    let disposed = false;
    void apiGet(`/identity/businesses/${encodeURIComponent(businessId)}/my-access`)
      .then((res) => (res.error ? null : memberModuleLevelsOf(res.data)))
      .catch(() => null)
      .then((levels) => {
        if (!disposed) setAnswered({ businessId, levels });
      });
    return () => {
      disposed = true;
    };
  }, [businessId]);
  return offersQuote(answered !== null && answered.businessId === businessId ? answered.levels : null);
}

interface UseContactActionsParams {
  businessId: string | null;
  contacts: Contact[];
  setContacts: React.Dispatch<React.SetStateAction<Contact[]>>;
  selectedContactId: string | null;
  setSelectedContactId: (id: string | null) => void;
  contactDetail: ContactDetailAPI | null;
  setContactDetail: (d: ContactDetailAPI | null) => void;
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setSelectMode: React.Dispatch<React.SetStateAction<boolean>>;
  setShowMobileDetail: (v: boolean) => void;
  loadContacts: (opts?: { append?: boolean }) => Promise<void>;
  loadDetail: (contactId: string) => Promise<void>;
  loadFlowData: () => Promise<void>;
}

export function useContactActions({
  businessId, contacts, setContacts,
  selectedContactId, setSelectedContactId,
  contactDetail, setContactDetail,
  selectedIds, setSelectedIds, setSelectMode,
  setShowMobileDetail,
  loadContacts, loadDetail, loadFlowData,
}: UseContactActionsParams) {
  const router = useRouter();

  const contactsRef = useRef(contacts);
  const selectedIdsRef = useRef(selectedIds);
  const selectedContactIdRef = useRef(selectedContactId);
  const contactDetailRef = useRef(contactDetail);
  const loadContactsRef = useRef(loadContacts);
  const loadFlowDataRef = useRef(loadFlowData);

  const [showAddForm, setShowAddForm] = useState(false);
  /** The edit the full form is open for, or null when it is adding a customer (or closed). */
  const [contactEdit, setContactEdit] = useState<ContactEdit | null>(null);
  const contactEditRef = useRef(contactEdit);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [confirmState, setConfirmState] = useState<{ open: boolean; action: () => void }>({ open: false, action: () => {} });

  useEffect(() => {
    contactsRef.current = contacts;
    selectedIdsRef.current = selectedIds;
    selectedContactIdRef.current = selectedContactId;
    contactDetailRef.current = contactDetail;
    loadContactsRef.current = loadContacts;
    loadFlowDataRef.current = loadFlowData;
    contactEditRef.current = contactEdit;
  });

  const handleSubmitContact = useCallback(async (formData: ContactFormData, typedCustomFieldValues?: Record<string, unknown>): Promise<boolean | void | ContactFormRefusal | ContactFormAccepted> => {
    if (!businessId) return;
    try {
      const edit = contactEditRef.current;
      if (edit) {
        // FU-CONTACT-EDIT-DOOR: the mapping and the submit are the customer page's too (components/contacts/contact-edit.ts).
        let refusal: ContactFormRefusal | null = null;
        const outcome = await saveContactEdit({
          businessId, edit, formData, typedCustomFieldValues,
          onRefused: (said) => { refusal = said; },
          // The row and the panel show the saved customer at once, from the server's answer.
          onSaved: (saved) => {
            setContacts((prev) => prev.map((c) => (c.id === edit.contactId ? withSavedContact(c, saved) : c)));
            const shown = contactDetailRef.current;
            if (shown?.contact && shown.contact.id === edit.contactId) {
              setContactDetail({ ...shown, contact: withSavedContact(shown.contact, saved) });
            }
          },
        });
        if (outcome === "refused") return refusal ?? false;
        if (outcome === "saved") {
          void loadContacts();
          toast.success("Contact updated");
          // The form stays up until the panel has read the customer again, so Edit cannot be opened on values from
          // before the save. The wait is bounded (REREAD_WAIT_MS): should the read fail or never answer, the panel
          // already shows what the save answered (onSaved), and the form closes on that.
          const closing = settledWithin(loadDetail(edit.contactId)).then(() => {
            // Only this edit's form: the member may have closed it and opened another meanwhile.
            if (contactEditRef.current !== edit) return;
            setShowAddForm(false);
            setContactEdit(null);
          });
          return { accepted: true, closing };
        }
        setShowAddForm(false);
        setContactEdit(null);
      } else {
        const res = await createContact({
          businessId, ...contactWriteBody(formData, typedCustomFieldValues),
          source: formData.source || "manual",
        });
        // SWP-CONTACT-QUICKADD (BUG-009, the full form's door): a refused save says why; the form stays open.
        if (showRefusal(res, { what: "add customers" })) return false;
        const { data } = res;
        if (data) {
          if (formData.initialNote.trim()) await addContactNote(data.id, formData.initialNote.trim(), businessId);
          setShowAddForm(false);
          void loadContacts();
          void loadFlowData();
          toast.success("Contact created");
        }
      }
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to save contact");
    }
  }, [businessId, loadContacts, loadDetail, loadFlowData, setContacts, setContactDetail]);

  const handleAddNote = useCallback(async (body: string, source?: string) => {
    const cid = selectedContactIdRef.current;
    const cd = contactDetailRef.current;
    if (!cid || !businessId) return;
    const tempId = `temp-${Date.now()}`;
    const optimisticNote = { id: tempId, body, source: source || "general", contactId: cid, createdAt: new Date().toISOString() };
    if (cd) {
      setContactDetail({ ...cd, notes: [optimisticNote, ...(cd.notes ?? [])] });
    }
    try {
      await addContactNote(cid, body, businessId, source);
      void loadDetail(cid);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      const cdNow = contactDetailRef.current;
      if (cdNow) {
        setContactDetail({ ...cdNow, notes: (cdNow.notes ?? []).filter((n) => n.id !== tempId) });
      }
      toast.error("Failed to add note");
    }
  }, [businessId, setContactDetail, loadDetail]);

  const handleAddTask = useCallback(async (title: string, options?: { dueDate?: string; priority?: string; remindAt?: string }) => {
    const cid = selectedContactIdRef.current;
    const cd = contactDetailRef.current;
    if (!cid || !businessId) return;
    const tempId = `temp-${Date.now()}`;
    const optimisticTask = {
      id: tempId, title, status: "OPEN", priority: options?.priority || "NORMAL",
      dueDate: options?.dueDate || null, remindAt: options?.remindAt || null,
      completedAt: null, source: null, contactId: cid, createdAt: new Date().toISOString(),
    };
    if (cd) {
      setContactDetail({ ...cd, tasks: [optimisticTask, ...(cd.tasks ?? [])] });
    }
    try {
      await addContactTask(cid, title, {
        dueDate: options?.dueDate,
        priority: options?.priority as "NORMAL" | "HIGH" | "LOW" | undefined,
        remindAt: options?.remindAt,
      }, businessId);
      void loadDetail(cid);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      const cdNow = contactDetailRef.current;
      if (cdNow) {
        setContactDetail({ ...cdNow, tasks: (cdNow.tasks ?? []).filter((t) => t.id !== tempId) });
      }
      toast.error("Failed to add task");
    }
  }, [businessId, setContactDetail, loadDetail]);

  const handleCompleteTask = useCallback(async (taskId: string, currentStatus?: string) => {
    if (!businessId) return;
    try {
      if (currentStatus === "DONE") await reopenContactTask(taskId, businessId);
      else await completeContactTask(taskId, businessId);
      const cid = selectedContactIdRef.current;
      if (cid) void loadDetail(cid);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to update task status");
    }
  }, [businessId, loadDetail]);

  const handleDeleteNote = useCallback(async (noteId: string) => {
    if (!businessId) return;
    const cd = contactDetailRef.current;
    const backup = cd ? [...(cd.notes ?? [])] : null;
    if (cd) {
      setContactDetail({ ...cd, notes: (cd.notes ?? []).filter((n) => n.id !== noteId) });
    }
    try {
      await deleteContactNote(noteId, businessId);
      const cid = selectedContactIdRef.current;
      if (cid) void loadDetail(cid);
      toast.success("Note deleted");
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      const cdNow = contactDetailRef.current;
      if (cdNow && backup) setContactDetail({ ...cdNow, notes: backup });
      toast.error("Failed to delete note");
    }
  }, [businessId, setContactDetail, loadDetail]);

  const handleDeleteTask = useCallback(async (taskId: string) => {
    if (!businessId) return;
    const cd = contactDetailRef.current;
    const backup = cd ? [...(cd.tasks ?? [])] : null;
    if (cd) {
      setContactDetail({ ...cd, tasks: (cd.tasks ?? []).filter((t) => t.id !== taskId) });
    }
    try {
      await deleteContactTask(taskId, businessId);
      const cid = selectedContactIdRef.current;
      if (cid) void loadDetail(cid);
      toast.success("Task deleted");
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      const cdNow = contactDetailRef.current;
      if (cdNow && backup) setContactDetail({ ...cdNow, tasks: backup });
      toast.error("Failed to delete task");
    }
  }, [businessId, setContactDetail, loadDetail]);

  const handleUpdateStatus = useCallback(async (status: string) => {
    const cid = selectedContactIdRef.current;
    const cd = contactDetailRef.current;
    if (!cid || !businessId) return;
    try {
      // FU-CONTACT-EDIT-DOOR: a refused change is said, and the row and the panel keep the stored status.
      if (!(await saveContactStatus({ businessId, contactId: cid, status }))) return;
      setContacts((prev) => prev.map((c) => (c.id === cid ? { ...c, status } : c)));
      if (cd) {
        setContactDetail({
          ...cd,
          contact: cd.contact ? { ...cd.contact, status } : null,
        });
      }
      void loadFlowData();
      toast.success("Status updated");
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err)); toast.error("Failed to update status"); }
  }, [businessId, setContacts, setContactDetail, loadFlowData]);

  const handleLogEvent = useCallback(async (type: string, description?: string) => {
    const cid = selectedContactIdRef.current;
    if (!cid || !businessId) return;
    try {
      await logContactEvent(cid, { type, description }, businessId);
      void loadDetail(cid);
    } catch (err) {
      console.error("Failed to log event:", err);
    }
  }, [businessId, loadDetail]);

  const handleEditContact = useCallback(() => {
    const c = contactDetailRef.current?.contact;
    if (!c) return;
    setSelectedContactId(c.id);
    setContactEdit(openContactEdit(c, contactDetailRef.current?.customFieldValues));
    setShowMobileDetail(false);
    setShowAddForm(true);
  }, [setSelectedContactId, setShowMobileDetail]);

  /**
   * Single deletes still in their Undo window, by contact id: each has its own timer, toast and send, so a second
   * delete, an Undo or leaving the page acts on that delete alone (FU-CONTACT-DELETE-LEAVE).
   */
  const pendingDeletesRef = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; toastId: string | number; send: () => void }>());
  /**
   * Reactive mirror of contact ids with a pending (or in-flight) single delete so the focus view and
   * next-action queue hide them throughout the Undo window and restore them on Undo (FU-FOCUS-QUEUE-PENDING-DELETE).
   */
  const [pendingDeleteIds, setPendingDeleteIds] = useState<ReadonlySet<string>>(() => new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const pending = pendingDeletesRef.current;
    return () => {
      mountedRef.current = false;
      // Leaving the page: the owner was told "Contact deleted", so what is pending is sent now, and its Undo goes.
      for (const entry of [...pending.values()]) {
        clearTimeout(entry.timer);
        toast.dismiss(entry.toastId);
        entry.send();
      }
    };
  }, []);

  const addPendingDeleteId = useCallback((id: string) => {
    setPendingDeleteIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const removePendingDeleteId = useCallback((id: string) => {
    if (!mountedRef.current) return;
    setPendingDeleteIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const handleDeleteContact = useCallback(async (contact?: { id: string }) => {
    const currentSelectedId = selectedContactIdRef.current;
    const id = contact?.id || currentSelectedId;
    if (!id || !businessId) return;
    const pending = pendingDeletesRef.current;
    if (pending.has(id)) return;
    const backup = contactsRef.current.find((c) => c.id === id);
    if (!backup) return;

    const wasSelected = currentSelectedId === id;
    addPendingDeleteId(id);
    setContacts((prev) => prev.filter((c) => c.id !== id));
    if (wasSelected) { setSelectedContactId(null); setContactDetail(null); }
    setShowMobileDetail(false);

    const restore = () => {
      removePendingDeleteId(id);
      setContacts((prev) => [backup, ...prev]);
      if (wasSelected) { setSelectedContactId(id); }
    };

    // This delete's own state: its Undo reads only this, never another delete of the same customer.
    let state: "pending" | "undone" | "sent" | "failed" = "pending";

    // Sent at most once: whichever comes first (the window ends, or the page is left) takes the entry.
    const send = () => {
      if (state !== "pending") return;
      state = "sent";
      pending.delete(id);
      void (async () => {
        try {
          await deleteContact(id, businessId);
          await loadFlowData();
          removePendingDeleteId(id);
        } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
          // Not deleted: the row is back, so a later Undo has nothing to do (and nothing is in Trash).
          state = "failed";
          restore();
          toast.error("Failed to delete contact — restored");
        }
      })();
    };

    const toastId = toast("Contact deleted", {
      action: {
        label: "Undo",
        onClick: () => {
          if (state === "sent") {
            // The window passed while the toast stayed up (hovered): the delete went; Trash can bring it back.
            toast.info("Already deleted — restore it from Trash");
            return;
          }
          if (state !== "pending") return;
          state = "undone";
          const entry = pending.get(id);
          if (entry) clearTimeout(entry.timer);
          pending.delete(id);
          restore();
          toast.success("Contact restored");
        },
      },
      duration: 5000,
    });

    pending.set(id, { timer: setTimeout(send, 5500), toastId, send });
  }, [businessId, loadFlowData, setContacts, setSelectedContactId, setContactDetail, setShowMobileDetail, addPendingDeleteId, removePendingDeleteId]);

  const handleImportFile = useCallback(async (type: "csv" | "xlsx" | "vcf" | "image", file: File) => {
    if (!businessId) return;
    try {
      const job = await importContactsFromFile({ businessId, type, file });
      void loadContacts();
      void loadFlowData();
      return { importId: job?.id };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Import failed";
      toast.error(msg);
      throw err;
    }
  }, [businessId, loadContacts, loadFlowData]);

  const handleImportLink = useCallback(async (url: string) => {
    if (!businessId) return;
    try {
      await importContactsFromLink(url, businessId);
      void loadContacts();
      void loadFlowData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Import from URL failed";
      toast.error(msg);
      throw err;
    }
  }, [businessId, loadContacts, loadFlowData]);

  const handleDeviceImport = useCallback(async (deviceContacts: { firstName?: string; lastName?: string; email?: string; phone?: string }[]) => {
    if (!businessId || deviceContacts.length === 0) return;
    let created = 0;
    for (const dc of deviceContacts) {
      try {
        await createContact({
          businessId,
          firstName: dc.firstName,
          lastName: dc.lastName,
          email: dc.email,
          phone: dc.phone,
          source: "device_contacts",
          status: "LEAD",
        });
        created++;
      } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
        // continue with remaining contacts
      }
    }
    if (created > 0) {
      void loadContacts();
      void loadFlowData();
    }
    if (created < deviceContacts.length) {
      const skipped = deviceContacts.length - created;
      toast.info(`${skipped} contact${skipped !== 1 ? "s" : ""} skipped (duplicates or errors)`);
    }
  }, [businessId, loadContacts, loadFlowData]);

  const handleUpdateNote = useCallback(async (noteId: string, data: { body?: string; source?: string }) => {
    if (!businessId) return;
    try {
      await updateContactNote(noteId, data, businessId);
      const cid = selectedContactIdRef.current;
      if (cid) void loadDetail(cid);
      toast.success("Note updated");
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to update note");
    }
  }, [businessId, loadDetail]);

  const handleUpdateTask = useCallback(async (taskId: string, data: { title?: string; dueDate?: string; priority?: string; remindAt?: string }) => {
    if (!businessId) return;
    try {
      await updateContactTask(taskId, data, businessId);
      const cid = selectedContactIdRef.current;
      if (cid) void loadDetail(cid);
      toast.success("Task updated");
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to update task");
    }
  }, [businessId, loadDetail]);

  const handleQuickAction = useCallback((contactId: string, action: QuickActionType) => {
    switch (action) {
      case "create-invoice":
        moduleEvents.emit("commerce:create_invoice_for_contact", "crm", { contactId });
        router.push(`/app/commerce?tab=billing&segment=invoices&contactId=${contactId}`);
        break;
      case "book-appointment": router.push(`/app/bookings?contactId=${contactId}`); break;
      case "send-quote":
        // FU-CONTACT-SEND-QUOTE-DOOR: the Quotes door for this customer, which the commerce page reads and turns into
        // an open New quote form with them chosen (page.tsx, ?tab=quotes&contactId=). ?tab=billing landed on the
        // Snapshot and opened nothing; the event it also sent had no listener, as the commerce page is not mounted
        // here. A client navigation is enough: the shell no longer remounts on a pathname change
        // (FU-REQUIRE-AUTH-REMOUNT), so the page mounts once and reads the one-shot id.
        router.push(`/app/commerce?tab=quotes&contactId=${encodeURIComponent(contactId)}`);
        break;
      case "refer":
        router.push(`/app/crm/contacts/${contactId}?action=refer`);
        break;
    }
  }, [router]);

  const handleViewExpiringQuotes = useCallback(() => {
    router.push("/app/commerce?tab=quotes&filter=expiring");
  }, [router]);

  const handleViewOverdueInvoices = useCallback(() => {
    router.push("/app/commerce?tab=invoices&filter=overdue");
  }, [router]);

  const [bulkLoading, setBulkLoading] = useState(false);

  const handleBulkStatusChange = useCallback(async (newStatus: string) => {
    const ids = selectedIdsRef.current;
    if (!businessId || ids.size === 0) return;
    setBulkLoading(true);
    try {
      await bulkUpdateContacts({ businessId, contactIds: Array.from(ids), status: newStatus });
      setContacts((prev) => prev.map((c) => ids.has(c.id) ? { ...c, status: newStatus } : c));
      setSelectedIds(new Set());
      setSelectMode(false);
      toast.success(`Updated ${ids.size} contact${ids.size !== 1 ? "s" : ""}`);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to update contacts");
    } finally {
      setBulkLoading(false);
    }
  }, [businessId, setContacts, setSelectedIds, setSelectMode]);

  const handleBulkTag = useCallback(async (tag: string) => {
    const ids = selectedIdsRef.current;
    if (!businessId || ids.size === 0 || !tag.trim()) return;
    setBulkLoading(true);
    try {
      await bulkUpdateContacts({ businessId, contactIds: Array.from(ids), addTags: [tag.trim()] });
      setContacts((prev) => prev.map((c) => {
        if (!ids.has(c.id)) return c;
        const tags = c.tags ?? [];
        return tags.includes(tag.trim()) ? c : { ...c, tags: [...tags, tag.trim()] };
      }));
      toast.success(`Tagged ${ids.size} contact${ids.size !== 1 ? "s" : ""}`);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to tag contacts");
    } finally {
      setBulkLoading(false);
    }
  }, [businessId, setContacts]);

  const handleBulkDelete = useCallback(async () => {
    const ids = selectedIdsRef.current;
    if (!businessId || ids.size === 0) return;
    setConfirmState({
      open: true,
      action: async () => {
        const currentIds = selectedIdsRef.current;
        const currentSelectedId = selectedContactIdRef.current;
        setBulkLoading(true);
        try {
          // FU-BULK-DELETE-UNDO (D-277b): sent at once; the toast offers Undo when the ids deleted are known, and
          // Undo re-reads the list through the latest loaders (the screen may have changed, or gone, by then).
          const outcome = await deleteContactsWithUndo({
            businessId,
            ids: Array.from(currentIds),
            onRestored: () => { void loadContactsRef.current(); void loadFlowDataRef.current(); },
          });
          if (!outcome) return;
          if (outcome.deletedIds) {
            const gone = new Set(outcome.deletedIds);
            setContacts((prev) => prev.filter((c) => !gone.has(c.id)));
            if (currentSelectedId && gone.has(currentSelectedId)) { setSelectedContactId(null); setContactDetail(null); }
          } else {
            // Which ids went is not known: read the list again rather than guess.
            void loadContacts();
          }
          setSelectedIds(new Set());
          setSelectMode(false);
          void loadFlowData();
        } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
          toast.error("Failed to delete contacts");
        } finally {
          setBulkLoading(false);
        }
      },
    });
  }, [businessId, loadContacts, loadFlowData, setContacts, setSelectedIds, setSelectMode, setSelectedContactId, setContactDetail]);

  const handleBulkAddToList = useCallback(async (listId: string) => {
    const ids = selectedIdsRef.current;
    if (!businessId || ids.size === 0 || !listId) return;
    setBulkLoading(true);
    try {
      await addContactsToList(businessId, listId, Array.from(ids));
      toast.success(`Added ${ids.size} contact${ids.size !== 1 ? "s" : ""} to list`);
    } catch (err) { console.warn(`[use-contact-actions] operation failed:`, err instanceof Error ? err.message : String(err));
      toast.error("Failed to add contacts to list");
    } finally {
      setBulkLoading(false);
    }
  }, [businessId]);

  return {
    showAddForm, setShowAddForm,
    editingContact: contactEdit?.initialValues ?? null,
    editingCustomFieldValues: contactEdit?.initialCustomFieldValues ?? NO_CUSTOM_FIELD_VALUES,
    /** The custom entries of the customer being edited that the form keeps and does not show. */
    editingReservedCustomKeys: contactEdit?.reservedCustomKeys,
    /** Only ever called with null, by the form's Cancel: the edit is over. */
    setEditingContact: useCallback((v: ContactFormData | null) => {
      if (!v) setContactEdit(null);
    }, []),
    showBroadcast, setShowBroadcast,
    showGuide, setShowGuide,
    confirmState, setConfirmState,
    handleSubmitContact, handleAddNote, handleAddTask, handleCompleteTask,
    handleDeleteNote, handleDeleteTask, handleUpdateStatus, handleLogEvent,
    handleEditContact, handleDeleteContact,
    handleImportFile, handleImportLink, handleDeviceImport,
    handleUpdateNote, handleUpdateTask,
    handleQuickAction, handleViewExpiringQuotes, handleViewOverdueInvoices,
    handleBulkStatusChange, handleBulkTag, handleBulkDelete, handleBulkAddToList,
    bulkLoading,
    pendingDeleteIds,
  };
}
