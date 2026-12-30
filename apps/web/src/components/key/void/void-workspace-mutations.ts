import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  parseVoidAmount,
  resolveVoidDueDateIso,
  type VoidDraftCard,
} from "@/lib/key-void/void-command-engine";
import { buildQuickSaleShareAction } from "@/lib/key-void/quick-sale-share";
import type { LoggedActionRecord } from "@/lib/key-void/key-interaction-journal";
import { apiPost } from "@/lib/client/transport";
import { createInvoice, createProduct } from "@/lib/client/crm-custom-fields-bookings";
import { createQuote, createQuotePublicLink, updateQuoteStatus } from "@/lib/client/quotes-identity-services";
import { createExpense } from "@/lib/client/expenses-ai-chat";
import { addContactNote, createContact, fetchContacts } from "@/lib/client/crm-contacts";
import { ensureWorkspace, getStoredBusinessId, getStoredToken } from "@/lib/workspace";
import type { LyricTurn } from "./void-speech.helpers";

export interface VoidMutationCallbacks {
  onCopiedEmbed: () => void;
  onUpdateDraft: (draft: VoidDraftCard) => void;
  onAppendTurn: (turn: LyricTurn) => void;
  onSpeak: (reply: string) => void;
  onRecordAction: (record: LoggedActionRecord) => void;
  onSavingChange: (saving: boolean) => void;
}

/**
 * Pure async workspace mutation executor extracted from `KeyVoidLyricsOS` (Wave 14).
 * Commits live-filled KEY draft cards directly to Postgres via authenticated APIs ($0 AI spend).
 */
export async function executeVoidDraftCommit(
  draft: VoidDraftCard,
  cb: VoidMutationCallbacks,
): Promise<void> {
  const getField = (key: string) => draft.fields.find((f) => f.key === key)?.value ?? "";

  // Website plug-in & growth drafts don't need a DB write first
  if (draft.kind === "website_plugin") {
    if (draft.embedSnippet && typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(draft.embedSnippet).catch(() => {});
      cb.onCopiedEmbed();
    }
    cb.onUpdateDraft({ ...draft, status: "approved" });
    const reply = draft.embedSnippet
      ? "Copied your 1-line website plug-in snippet. Drop it on your site or open Store & Website studio below."
      : "Website & Store studio is ready to launch — tap below to open it.";
    cb.onAppendTurn({
      id: `k-save-${Date.now()}`,
      role: "key",
      text: reply,
      tier: "code",
      portalLinks: [{ label: "Open Store & Website", href: "/app/store", tone: "teal" }],
      timestamp: Date.now(),
    });
    cb.onSpeak(reply);
    return;
  }

  if (draft.kind === "campaign" || draft.kind === "outreach") {
    cb.onUpdateDraft({ ...draft, status: "approved" });
    const target = draft.portalLink ?? {
      label: "Open Marketing & Socials",
      href: "/app/communicate/campaigns",
      tone: "teal" as const,
    };
    const reply = `Staged "${draft.title}". Tap below to launch it in your workspace.`;
    cb.onAppendTurn({
      id: `k-save-${Date.now()}`,
      role: "key",
      text: reply,
      tier: "code",
      portalLinks: [target],
      timestamp: Date.now(),
    });
    cb.onSpeak(reply);
    return;
  }

  const token = getStoredToken();
  if (!token) {
    const reply =
      "You’re in public preview mode — sign in once so I can save this directly into your live Postgres database.";
    cb.onAppendTurn({
      id: `k-auth-${Date.now()}`,
      role: "key",
      text: reply,
      tier: "code",
      portalLinks: [{ label: "Sign In to KEYFLOWOS", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
      timestamp: Date.now(),
    });
    cb.onSpeak(reply);
    return;
  }

  cb.onSavingChange(true);
  const t0 = Date.now();
  try {
    let businessId = getStoredBusinessId();
    if (!businessId) {
      businessId = await ensureWorkspace();
    }
    if (!businessId) {
      throw new Error("No active workspace found — open Today once to select your business.");
    }

    if (draft.kind === "invoice") {
      const clientName = getField("client") || "Client";
      const itemDesc = getField("item") || "Services";
      const amount = parseVoidAmount(getField("amount")) ?? 0;
      if (amount <= 0) {
        throw new Error("Invoice amount must be greater than 0.");
      }
      const dueIso = resolveVoidDueDateIso(getField("due") || "Friday");
      const hasVat = draft.fields.some((f) => f.key === "tax");
      const channel = getField("channel") || "Email";

      let contactId: string | undefined;
      const existing = await fetchContacts(businessId, { search: clientName });
      const matched = existing.data?.contacts?.find((c) => {
        const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim().toLowerCase();
        return full === clientName.toLowerCase() || (c.displayName ?? "").toLowerCase() === clientName.toLowerCase();
      });
      if (matched?.id) {
        contactId = matched.id;
      } else {
        const parts = clientName.trim().split(/\s+/);
        const firstName = parts[0] || clientName;
        const lastName = parts.slice(1).join(" ") || undefined;
        const createdContact = await createContact({
          businessId,
          firstName,
          lastName,
          source: "key-void",
        });
        contactId = createdContact.data?.id;
      }

      const invRes = await createInvoice({
        businessId,
        contactId,
        items: [{ description: itemDesc, quantity: 1, unitPrice: amount }],
        dueDate: dueIso,
        taxRate: hasVat ? 12.5 : undefined,
        notes: `Created via KEYFLOWOS KEY (preferred delivery: ${channel})`,
        idempotencyKey: draft.id,
      });

      if (invRes.error || !invRes.data) {
        throw new Error(invRes.error || "Could not create invoice.");
      }

      const inv = invRes.data;
      const invHref = `/app/commerce/invoices/${encodeURIComponent(inv.id)}`;
      const invLabel = inv.invoiceNumber ? `Open Invoice #${inv.invoiceNumber}` : "Open Saved Invoice";
      const invPublicUrl =
        (inv as { paymentUrl?: string | null; publicUrl?: string | null }).paymentUrl ??
        (inv as { paymentUrl?: string | null; publicUrl?: string | null }).publicUrl ??
        invHref;
      const shareAction = buildQuickSaleShareAction({
        kind: "invoice",
        documentNumber: inv.invoiceNumber,
        clientName,
        clientPhone: matched?.phone,
        itemDescription: itemDesc,
        amountLabel: getField("amount") || `$${amount}`,
        dueLabel: getField("due") || undefined,
        publicUrl: invPublicUrl,
      });
      const reply = `Saved real invoice ${inv.invoiceNumber ? `#${inv.invoiceNumber} ` : ""}for ${clientName} in your database ($0 AI spend). Tap Send on WhatsApp below to deliver it in 1 tap.`;

      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "invoice",
        title: inv.invoiceNumber ? `Invoice #${inv.invoiceNumber}` : `Invoice · ${clientName}`,
        summary: `${getField("amount")} for ${clientName}`,
        recordId: inv.id,
        href: invHref,
      });

      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: invLabel, href: invHref, tone: "amber" },
        shareAction,
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [
          { label: invLabel, href: invHref, tone: "amber" },
          { label: "All Invoices", href: "/app/commerce/invoices", tone: "teal" },
        ],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "quote") {
      const clientName = getField("client") || "Client";
      const itemDesc = getField("item") || "Project Scope";
      const amount = parseVoidAmount(getField("amount")) ?? 0;
      if (amount <= 0) throw new Error("Quote amount must be greater than 0.");
      const expiryIso = resolveVoidDueDateIso(getField("due") || "Next week");
      const hasVat = draft.fields.some((f) => f.key === "tax");
      const channel = getField("channel") || "WhatsApp";

      let contactId: string | undefined;
      const existing = await fetchContacts(businessId, { search: clientName });
      const matched = existing.data?.contacts?.find((c) => {
        const full = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim().toLowerCase();
        return full === clientName.toLowerCase() || (c.displayName ?? "").toLowerCase() === clientName.toLowerCase();
      });
      if (matched?.id) {
        contactId = matched.id;
      } else {
        const parts = clientName.trim().split(/\s+/);
        const createdContact = await createContact({
          businessId,
          firstName: parts[0] || clientName,
          lastName: parts.slice(1).join(" ") || undefined,
          source: "key-void",
        });
        contactId = createdContact.data?.id;
      }
      if (!contactId) throw new Error("Could not resolve or create a customer for this quote.");

      const qtRes = await createQuote({
        businessId,
        contactId,
        items: [{ description: itemDesc, quantity: 1, unitPrice: amount }],
        expiryDate: expiryIso,
        taxRate: hasVat ? 12.5 : undefined,
        notes: `Created via KEYFLOWOS KEY (preferred delivery: ${channel})`,
        idempotencyKey: draft.id,
      });
      if (qtRes.error || !qtRes.data) {
        throw new Error(qtRes.error || "Could not create quote.");
      }

      let quotePublicUrl: string | undefined;
      try {
        await updateQuoteStatus(qtRes.data.id, "SENT", businessId);
        const linkRes = await createQuotePublicLink(businessId, qtRes.data.id);
        if (linkRes.data?.url) quotePublicUrl = linkRes.data.url;
        else if (linkRes.data?.token) quotePublicUrl = `/quote/${encodeURIComponent(linkRes.data.token)}`;
      } catch {
        // Quote stays saved even if public link minting is unavailable
      }

      const shareAction = buildQuickSaleShareAction({
        kind: "quote",
        documentNumber: qtRes.data.quoteNumber,
        clientName,
        clientPhone: matched?.phone,
        itemDescription: itemDesc,
        amountLabel: getField("amount") || `$${amount}`,
        dueLabel: getField("due") || undefined,
        publicUrl: quotePublicUrl ?? "/app/commerce",
      });

      const reply = `Saved real quote ${qtRes.data.quoteNumber ? `#${qtRes.data.quoteNumber} ` : ""}for ${clientName}${quotePublicUrl ? " with a live clickable acceptance link" : ""} ($0 AI spend). Tap Send on WhatsApp below to deliver it in 1 tap.`;
      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: "Open Sales & Quotes", href: "/app/commerce", tone: "amber" },
        shareAction,
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [{ label: "Open Sales & Quotes", href: "/app/commerce", tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "contact") {
      const clientName = getField("client") || "New Customer";
      const rawEmail = getField("email");
      const rawPhone = getField("phone");
      const email = rawEmail.includes("@") ? rawEmail : undefined;
      const phone = /\d{7}/.test(rawPhone.replace(/\D/g, "")) ? rawPhone : undefined;
      const channel = getField("channel") || undefined;
      const parts = clientName.trim().split(/\s+/);
      const ctRes = await createContact({
        businessId,
        firstName: parts[0] || clientName,
        lastName: parts.slice(1).join(" ") || undefined,
        email,
        phone,
        preferredChannel: channel,
        source: "key-void",
      });
      if (ctRes.error || !ctRes.data) {
        throw new Error(ctRes.error || "Could not save customer.");
      }
      const contactHref = `/app/crm/contacts/${encodeURIComponent(ctRes.data.id)}`;
      const reply = `Saved ${clientName} into your live Postgres CRM ($0 AI spend).`;
      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: `Open ${clientName}`, href: contactHref, tone: "teal" },
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [
          { label: `Open ${clientName}`, href: contactHref, tone: "teal" },
          { label: "All Customers", href: "/app/crm/contacts", tone: "amber" },
        ],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "mark_paid") {
      const invoiceId = draft.meta?.invoiceId;
      const invoiceLabel = getField("invoice") || "Invoice";
      const amount = parseVoidAmount(getField("amount")) ?? 0;
      const method = getField("method") || "Bank Transfer";
      if (!invoiceId || amount <= 0) {
        throw new Error("Missing invoice ID or valid payment amount.");
      }
      const payRes = await apiPost({
        path: `/commerce/businesses/${encodeURIComponent(businessId)}/invoices/${encodeURIComponent(invoiceId)}/payments`,
        body: {
          amount,
          method,
          notes: "Recorded via KEYFLOWOS KEY",
          idempotencyKey: draft.id,
        },
      });
      if (payRes.error) {
        throw new Error(payRes.error);
      }
      const invHref = `/app/commerce/invoices/${encodeURIComponent(invoiceId)}`;
      const reply = `Payment recorded — ${invoiceLabel} (${getField("amount")} via ${method}) is now logged in Postgres ($0 AI spend).`;
      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "mark_paid",
        title: `Paid · ${invoiceLabel}`,
        summary: `${getField("amount")} via ${method}`,
        recordId: invoiceId,
        href: invHref,
      });
      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: `Open ${invoiceLabel}`, href: invHref, tone: "amber" },
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · paid · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [{ label: `Open ${invoiceLabel}`, href: invHref, tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "whatsapp_reminder") {
      const clientName = getField("client") || "Customer";
      const message = getField("message") || "Friendly reminder about your open invoice.";
      const phoneDigits = (draft.meta?.phone || getField("phone") || "").replace(/\D/g, "");
      const contactId = draft.meta?.contactId;

      if (contactId) {
        await addContactNote(contactId, `WhatsApp payment reminder staged via KEY: "${message}"`, businessId, "key-void");
      }
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        void navigator.clipboard.writeText(message).catch(() => {});
      }
      const waHref = buildWhatsAppLink({
        to: phoneDigits || undefined,
        text: message,
        country: ownBusinessCountry(),
      });

      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "whatsapp_reminder",
        title: `WhatsApp Reminder · ${clientName}`,
        summary: `${getField("invoice")} (${getField("amount")}) logged to CRM`,
        recordId: contactId,
        href: contactId ? `/app/crm/contacts/${encodeURIComponent(contactId)}` : "/app/commerce/invoices",
      });
      if (typeof window !== "undefined") {
        window.open(waHref, "_blank", "noopener,noreferrer");
      }
      const reply = `Copied reminder for ${clientName}, logged it to your CRM timeline, and opened WhatsApp ready to send.`;
      cb.onUpdateDraft({ ...draft, status: "approved" });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "CRM logged · WhatsApp ready · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [
          { label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" },
          { label: "Open Customers", href: "/app/crm/contacts", tone: "teal" },
        ],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "product") {
      const name = getField("name") || "New Offering";
      const price = parseVoidAmount(getField("amount")) ?? 0;
      const category = getField("category") || "PRODUCT";
      if (price <= 0) throw new Error("Product price must be greater than 0.");
      const prodRes = await createProduct({
        businessId,
        name,
        price,
        category,
        isActive: true,
      });
      if (prodRes.error || !prodRes.data) {
        throw new Error(prodRes.error || "Could not create product.");
      }
      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "product",
        title: `Added ${name}`,
        summary: `${getField("amount")} (${category})`,
        recordId: prodRes.data.id,
        href: "/app/store?tab=catalog",
      });
      const reply = `Added "${name}" (${getField("amount")}) to your live Postgres catalog ($0 AI spend).`;
      cb.onUpdateDraft({ ...draft, status: "approved" });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [{ label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "contact_note") {
      const clientName = getField("client") || "Customer";
      const noteBody = getField("note") || "Logged via KEY";
      const existing = await fetchContacts(businessId, { search: clientName });
      const matched = existing.data?.contacts?.[0];
      if (!matched?.id) {
        throw new Error(`Could not find "${clientName}" in your CRM — add them first or check the spelling.`);
      }
      const noteRes = await addContactNote(matched.id, noteBody, businessId, "key-void");
      if (noteRes.error) {
        throw new Error(noteRes.error);
      }
      const contactHref = `/app/crm/contacts/${encodeURIComponent(matched.id)}`;
      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "contact_note",
        title: `CRM Note · ${clientName}`,
        summary: noteBody.slice(0, 80),
        recordId: matched.id,
        href: contactHref,
      });
      const reply = `Saved that note onto ${clientName}’s live CRM timeline ($0 AI spend).`;
      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: `Open ${clientName}`, href: contactHref, tone: "teal" },
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [{ label: `Open ${clientName}`, href: contactHref, tone: "teal" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
      return;
    }

    if (draft.kind === "expense") {
      const category = getField("category") || "Operating Expense";
      const amount = parseVoidAmount(getField("amount")) ?? 0;
      if (amount <= 0) {
        throw new Error("Expense amount must be greater than 0.");
      }
      const expRes = await createExpense(businessId, {
        description: category,
        amount,
        date: new Date().toISOString().slice(0, 10),
        notes: "Logged via KEYFLOWOS KEY",
      });

      if (expRes.error || !expRes.data) {
        throw new Error(expRes.error || "Could not log expense.");
      }

      const reply = `Logged real ${getField("amount")} expense (${category}) in Postgres ($0 AI spend).`;
      cb.onRecordAction({
        id: draft.id,
        at: Date.now(),
        kind: "expense",
        title: `Expense · ${category}`,
        summary: getField("amount"),
        recordId: expRes.data.id,
        href: "/app/money/expenses",
      });
      cb.onUpdateDraft({
        ...draft,
        status: "approved",
        portalLink: { label: "Open Expenses", href: "/app/money/expenses", tone: "amber" },
      });
      cb.onAppendTurn({
        id: `k-pg-${Date.now()}`,
        role: "key",
        text: reply,
        tier: "postgres",
        engineLabel: "Postgres · saved · $0",
        latencyMs: Date.now() - t0,
        portalLinks: [{ label: "Open Expenses", href: "/app/money/expenses", tone: "amber" }],
        timestamp: Date.now(),
      });
      cb.onSpeak(reply);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Save failed";
    const reply = `Couldn’t save yet: ${msg}`;
    cb.onAppendTurn({
      id: `k-err-${Date.now()}`,
      role: "key",
      text: reply,
      tier: "code",
      portalLinks: [{ label: "Sign In", href: "/auth/login?from=%2Fapp%2Fkey%2Fvoid", tone: "amber" }],
      timestamp: Date.now(),
    });
  } finally {
    cb.onSavingChange(false);
  }
}
