import type { VoidDraftActionPayload, VoidDraftCard, VoidEngineResult } from "./void-command.types";
import {
  clearUpdateFlags,
  extractAmount,
  extractChannel,
  extractClientName,
  extractDueDate,
  extractEmail,
  extractPhone,
  extractServiceItem,
  extractUrl,
  formatTTD,
  patchField,
} from "./void-entity-extractors";

export function buildVoidDraftFromAiAction(action: VoidDraftActionPayload): VoidDraftCard | null {
  const f = action.fields ?? {};
  if (action.kind === "invoice") {
    const client = (f.client || f.customer || "Client").trim();
    const amountNum = extractAmount(String(f.amount ?? "")) ?? 0;
    const item = (f.item || f.description || "Services").trim();
    const due = (f.due || f.dueDate || "Friday").trim();
    const channel = (f.channel || "Email").trim();
    return {
      id: `draft-inv-${Date.now()}`,
      kind: "invoice",
      title: `Invoice Draft · ${client}`,
      subtitle: "Drafted locally via Ollama ($0) — interrupt to change or tap Approve to save to Postgres",
      status: "ready",
      fields: [
        { key: "client", label: "Client", value: client, justUpdated: true },
        { key: "item", label: "Description", value: item, justUpdated: true },
        { key: "amount", label: "Amount", value: amountNum > 0 ? formatTTD(amountNum) : String(f.amount ?? formatTTD(0)), justUpdated: true },
        { key: "due", label: "Due", value: due, justUpdated: true },
        { key: "channel", label: "Delivery", value: channel, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Create Invoice",
      portalLink: { label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" },
    };
  }
  if (action.kind === "expense") {
    const category = (f.category || f.description || "Operating Expense").trim();
    const amountNum = extractAmount(String(f.amount ?? "")) ?? 0;
    const date = (f.date || "Today").trim();
    return {
      id: `draft-exp-${Date.now()}`,
      kind: "expense",
      title: `Expense · ${category}`,
      subtitle: "Drafted locally via Ollama ($0) — tap Approve to save to Postgres",
      status: "ready",
      fields: [
        { key: "category", label: "Category", value: category, justUpdated: true },
        { key: "amount", label: "Amount", value: amountNum > 0 ? formatTTD(amountNum) : String(f.amount ?? formatTTD(0)), justUpdated: true },
        { key: "date", label: "Date", value: date, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Log Expense",
      portalLink: { label: "Open Expenses", href: "/app/money/expenses", tone: "amber" },
    };
  }
  return null;
}

export function tryHandleActiveDraftCommand(
  input: string,
  activeDraft: VoidDraftCard | null,
  elapsed: () => number,
): VoidEngineResult | null {
  if (!activeDraft || activeDraft.status === "approved" || activeDraft.status === "cancelled") {
    return null;
  }

  if (/^(undo|go back|revert|never\s*mind that change)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Reverted your last edit on the draft.",
      portalLinks: activeDraft.portalLink ? [activeDraft.portalLink] : [],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: true,
    };
  }

  if (/^(cancel|scrap|discard|delete draft|clear)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Draft cancelled. What would you like to do next?",
      portalLinks: [],
      nextDraft: { ...activeDraft, status: "cancelled" },
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  if (/^(approve|send it|looks good|confirm|publish|launch it|save it|do it)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Confirmed — ${activeDraft.title} is queued and ready in your workspace.`,
      portalLinks: activeDraft.portalLink ? [activeDraft.portalLink] : [],
      nextDraft: { ...activeDraft, status: "approved", fields: clearUpdateFlags(activeDraft.fields) },
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  const isPatchIntent =
    /\b(wait|actually|change|make it|switch|update|set|add vat|include vat|remove vat|due|via|send on|channel|email|phone|number|friendlier|warmer|softer|polite|firmer|direct|urgent|formal|cash|card|bank|wipay|stripe|linx)\b/i.test(
      input,
    ) ||
    Boolean(extractEmail(input)) ||
    Boolean(extractPhone(input));

  if (!isPatchIntent) return null;

  let fields = clearUpdateFlags(activeDraft.fields);
  const changes: string[] = [];

  const newEmail = extractEmail(input);
  if (newEmail && activeDraft.kind === "contact") {
    fields = patchField(fields, "email", "Email", newEmail);
    changes.push(`email to ${newEmail}`);
  }

  const newPhone = extractPhone(input);
  if (newPhone && activeDraft.kind === "contact") {
    fields = patchField(fields, "phone", "Phone", newPhone);
    changes.push(`phone to ${newPhone}`);
  }

  const newAmount = extractAmount(input);
  if (newAmount !== null && activeDraft.kind !== "contact") {
    fields = patchField(fields, "amount", "Amount", formatTTD(newAmount));
    changes.push(`amount to ${formatTTD(newAmount)}`);
  }

  if (/\b(add|include|with)\s+vat\b/i.test(input)) {
    const curAmtStr = fields.find((f) => f.key === "amount")?.value ?? "";
    const baseAmt = extractAmount(curAmtStr) ?? 0;
    const vat = Math.round(baseAmt * 0.125 * 100) / 100;
    fields = patchField(
      fields,
      "tax",
      "VAT (12.5%)",
      baseAmt > 0 ? `+${formatTTD(vat)} (Total ${formatTTD(baseAmt + vat)})` : "12.5% VAT included",
    );
    changes.push("12.5% VAT");
  }

  const newChannel = extractChannel(input);
  if (newChannel) {
    fields = patchField(fields, "channel", "Delivery", newChannel);
    changes.push(`delivery to ${newChannel}`);
  }

  const newDue = extractDueDate(input);
  if (newDue) {
    fields = patchField(fields, "due", "Due", newDue);
    changes.push(`due date to ${newDue}`);
  }

  const newClient = extractClientName(input);
  if (newClient && /\b(for|to|client|customer)\b/i.test(input)) {
    fields = patchField(fields, "client", "Client", newClient);
    changes.push(`client to ${newClient}`);
  }

  const newUrl = extractUrl(input);
  if (newUrl && activeDraft.kind === "website_plugin") {
    fields = patchField(fields, "siteUrl", "Connected Website", newUrl);
    changes.push(`website to ${newUrl}`);
  }

  if (activeDraft.kind === "mark_paid") {
    const methodMatch = input.match(/\b(cash|card|bank transfer|bank|wipay|stripe|paypal|linx|cheque|check)\b/i);
    if (methodMatch) {
      const pretty = methodMatch[1].charAt(0).toUpperCase() + methodMatch[1].slice(1).toLowerCase();
      fields = patchField(fields, "method", "Payment Method", pretty);
      changes.push(`payment method to ${pretty}`);
    }
  }

  if (activeDraft.kind === "whatsapp_reminder") {
    if (/\b(friendlier|warmer|softer|polite)\b/i.test(input)) {
      const client = fields.find((f) => f.key === "client")?.value ?? "there";
      const amt = fields.find((f) => f.key === "amount")?.value ?? "your balance";
      const inv = fields.find((f) => f.key === "invoice")?.value ?? "your invoice";
      fields = patchField(
        fields,
        "message",
        "Message",
        `Hi ${client}! Hope your week is going great — just a quick friendly check-in on ${inv} (${amt}) whenever you get a moment. Thank you!`,
      );
      changes.push("tone to friendly");
    } else if (/\b(firmer|direct|urgent|formal)\b/i.test(input)) {
      const client = fields.find((f) => f.key === "client")?.value ?? "there";
      const amt = fields.find((f) => f.key === "amount")?.value ?? "the balance";
      const inv = fields.find((f) => f.key === "invoice")?.value ?? "the invoice";
      fields = patchField(
        fields,
        "message",
        "Message",
        `Hello ${client}, this is a reminder that ${inv} for ${amt} is now overdue. Please confirm payment today so we can keep your account current.`,
      );
      changes.push("tone to firm");
    }
  }

  if (changes.length === 0) return null;

  return {
    handledBy: "tier-0-code",
    latencyMs: elapsed(),
    reply: `Updated ${changes.join(" and ")}. Keep talking to tweak anything else, or tap approve.`,
    portalLinks: activeDraft.portalLink ? [activeDraft.portalLink] : [],
    nextDraft: { ...activeDraft, fields },
    draftMutated: true,
    shouldPushUndo: true,
    shouldUndo: false,
  };
}

export function tryBuildLiveDraftFromUtterance(
  input: string,
  elapsed: () => number,
): VoidEngineResult | null {
  // Create Product / Service
  if (/\b(add|create|new)\b.*\b(product|service|offering|package)\b/i.test(input)) {
    const price = extractAmount(input) ?? 500;
    const rawName =
      input
        .replace(/^.*?\b(product|service|offering|package)\b\s*/i, "")
        .replace(/\b(for|at|priced|costing)\s*(?:tt\$|\$|ttd\s*)?[\d,.]+.*$/i, "")
        .replace(/(?:tt\$|\$|ttd\s*)[\d,.]+.*$/i, "")
        .trim() || "New Offering";
    const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    const category = /\bservice|call|consult|session|audit|design\b/i.test(input) ? "SERVICE" : "PRODUCT";

    const draft: VoidDraftCard = {
      id: `draft-prod-${Date.now()}`,
      kind: "product",
      title: `New ${category === "SERVICE" ? "Service" : "Product"} · ${name}`,
      subtitle: "Live-filling — interrupt to change price, then tap Approve to save in Postgres catalog",
      status: "ready",
      fields: [
        { key: "name", label: "Name", value: name, justUpdated: true },
        { key: "amount", label: "Price", value: formatTTD(price), justUpdated: true },
        { key: "category", label: "Type", value: category, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Add to Catalog",
      portalLink: { label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Staged "${name}" at ${formatTTD(price)} (${category}). Interrupt to tweak the price or tap Approve to add it live.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Add CRM Contact Note
  if (/\b(note on|note for|add note|log note)\b/i.test(input)) {
    const colonParts = input.split(":");
    const head = colonParts[0] ?? input;
    const body =
      (colonParts.slice(1).join(":").trim() ||
        input
          .replace(/^.*?\b(?:note on|note for|add note|log note)\s+[a-z]+(?:\s+[a-z]+)?\s*(?:about|that|-)?\s*/i, "")
          .trim()) ||
      "Logged via KEY";
    const client =
      head.match(/\b(?:note on|note for|on|for)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)/i)?.[1]?.trim() ||
      extractClientName(head) ||
      "Customer";
    const prettyClient = client
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

    const draft: VoidDraftCard = {
      id: `draft-note-${Date.now()}`,
      kind: "contact_note",
      title: `CRM Note · ${prettyClient}`,
      subtitle: "Saves directly to this customer's live Postgres CRM timeline",
      status: "ready",
      fields: [
        { key: "client", label: "Customer", value: prettyClient, justUpdated: true },
        { key: "note", label: "Note", value: body, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Save CRM Note",
      portalLink: { label: "Open Customers & CRM", href: "/app/crm/contacts", tone: "teal" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Ready to log that CRM note on ${prettyClient}. Tap Approve to save it to Postgres.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Live-Filling Quote Draft
  if (/\b(quote|estimate|proposal)\b/i.test(input) && !/\b(open|show|view|go to)\b/i.test(input)) {
    const client = extractClientName(input) ?? "Marcus Grant";
    const amount = extractAmount(input) ?? 5200;
    const item = extractServiceItem(input) ?? "Project Scope & Delivery";
    const expiry = extractDueDate(input) ?? "Next week";
    const channel = extractChannel(input) ?? "WhatsApp";

    const draft: VoidDraftCard = {
      id: `draft-qt-${Date.now()}`,
      kind: "quote",
      title: `Quote Draft · ${client}`,
      subtitle: "Live-filling — interrupt to adjust price, VAT, or channel, then tap Approve to save in Postgres",
      status: "ready",
      fields: [
        { key: "client", label: "Client", value: client, justUpdated: true },
        { key: "item", label: "Scope", value: item, justUpdated: true },
        { key: "amount", label: "Amount", value: formatTTD(amount), justUpdated: true },
        { key: "due", label: "Valid Until", value: expiry, justUpdated: true },
        { key: "channel", label: "Delivery", value: channel, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Save Quote",
      portalLink: { label: "Open Sales & Quotes", href: "/app/commerce", tone: "amber" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Drafted a ${formatTTD(amount)} quote for ${client} (${item}). Interrupt me to tweak anything or tap Approve to save it live.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Live-Filling Add Customer / Contact Draft
  if (/\b(add|create|new|save)\b.*\b(customer|client|contact|lead)\b/i.test(input)) {
    const name = extractClientName(input) ?? "New Customer";
    const email = extractEmail(input) ?? "Not set (say email to add)";
    const phone = extractPhone(input) ?? "Not set (say phone to add)";
    const channel = extractChannel(input) ?? "WhatsApp";

    const draft: VoidDraftCard = {
      id: `draft-ct-${Date.now()}`,
      kind: "contact",
      title: `New Customer · ${name}`,
      subtitle: "Live-filling — interrupt to add email or phone, then tap Approve to save in Postgres CRM",
      status: "ready",
      fields: [
        { key: "client", label: "Name", value: name, justUpdated: true },
        { key: "email", label: "Email", value: email, justUpdated: true },
        { key: "phone", label: "Phone", value: phone, justUpdated: true },
        { key: "channel", label: "Preferred", value: channel, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Save Customer",
      portalLink: { label: "Open Customers & CRM", href: "/app/crm/contacts", tone: "teal" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Ready to save ${name} to your CRM. Interrupt me to add an email or phone number, or tap Approve.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Live-Filling Invoice Draft
  if (/\b(invoice|bill|charge)\b/i.test(input) && !/\b(open|show|view|go to)\b/i.test(input)) {
    const client = extractClientName(input) ?? "Marcus Grant";
    const amount = extractAmount(input) ?? 3400;
    const item = extractServiceItem(input) ?? "Consulting & Services";
    const due = extractDueDate(input) ?? "Friday";
    const channel = extractChannel(input) ?? "Email";

    const draft: VoidDraftCard = {
      id: `draft-inv-${Date.now()}`,
      kind: "invoice",
      title: `Invoice Draft · ${client}`,
      subtitle: "Live-filling — interrupt anytime to change amount, tax, or channel",
      status: "ready",
      fields: [
        { key: "client", label: "Client", value: client, justUpdated: true },
        { key: "item", label: "Description", value: item, justUpdated: true },
        { key: "amount", label: "Amount", value: formatTTD(amount), justUpdated: true },
        { key: "due", label: "Due", value: due, justUpdated: true },
        { key: "channel", label: "Delivery", value: channel, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Create Invoice",
      portalLink: { label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Drafted a ${formatTTD(amount)} invoice for ${client} (${item}, due ${due} via ${channel}). Interrupt me to change anything or tap approve.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Live-Filling Expense Draft
  if (
    /\b(log|add|record)\b.*\b(expense|receipt|fuel|supplies|cost|paid)\b/i.test(input) ||
    /\bexpense\b.*\d+/i.test(input)
  ) {
    const amount = extractAmount(input) ?? 450;
    const category =
      /\bfuel|gas|transport\b/i.test(input)
        ? "Transport & Fuel"
        : /\bsupplies|stock|inventory\b/i.test(input)
          ? "Supplies & Inventory"
          : /\bsoftware|hosting|subscription\b/i.test(input)
            ? "Software & Tools"
            : /\bmarketing|ads|promo\b/i.test(input)
              ? "Marketing & Ads"
              : "Operating Expense";

    const draft: VoidDraftCard = {
      id: `draft-exp-${Date.now()}`,
      kind: "expense",
      title: `Expense · ${category}`,
      subtitle: "Live-filling — say a new amount or category to update instantly",
      status: "ready",
      fields: [
        { key: "category", label: "Category", value: category, justUpdated: true },
        { key: "amount", label: "Amount", value: formatTTD(amount), justUpdated: true },
        { key: "date", label: "Date", value: "Today", justUpdated: true },
      ],
      primaryActionLabel: "Approve & Log Expense",
      portalLink: { label: "Open Expenses", href: "/app/money/expenses", tone: "amber" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: `Ready to log ${formatTTD(amount)} under ${category}. Tap approve or tell me to adjust it.`,
      portalLinks: [draft.portalLink!],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Plug-In Existing Website OR Build Website With KEYFLOWOS
  if (
    /\b(plug\s*in|connect|link|embed|build)\b.*\b(website|site|web\s*page|storefront)\b/i.test(input) ||
    /\bwebsite\b/i.test(input)
  ) {
    const url = extractUrl(input);
    const isPlugIn = Boolean(url) || /\b(plug\s*in|connect|existing|embed)\b/i.test(input);
    const embedCode = `<script src="https://app.keyflowos.com/embed.js" data-business="live" async></script>`;

    const draft: VoidDraftCard = {
      id: `draft-site-${Date.now()}`,
      kind: "website_plugin",
      title: isPlugIn ? "Plug KEYFLOWOS Into Your Website" : "Build Your KEYFLOWOS Website & Store",
      subtitle: isPlugIn
        ? "Drop 1 line on any WordPress, Shopify, Wix, or custom site to wire CRM, bookings & checkout"
        : "Auto-built from your Business Genome, brand colors, services & products",
      status: "ready",
      fields: isPlugIn
        ? [
            { key: "mode", label: "Integration Mode", value: "Universal Plug-In Bridge", justUpdated: true },
            { key: "siteUrl", label: "Connected Website", value: url ?? "Tell me your domain (e.g. mybrand.com)", justUpdated: true },
            { key: "widgets", label: "Wired Modules", value: "Bookings · Checkout · Lead Capture · KEY Chat", justUpdated: true },
          ]
        : [
            { key: "mode", label: "Build Mode", value: "KEYFLOWOS Hosted Website + Store", justUpdated: true },
            { key: "seo", label: "SEO & Brand", value: "Auto-synced from Business Genome", justUpdated: true },
            { key: "payments", label: "Checkout", value: "TTD / USD Invoices & Instant Booking", justUpdated: true },
          ],
      embedSnippet: isPlugIn ? embedCode : undefined,
      primaryActionLabel: isPlugIn ? "Copy Plug-In Snippet & Save" : "Launch Hosted Site Studio",
      portalLink: { label: "Open Storefront & Website Studio", href: "/app/store", tone: "teal" },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: isPlugIn
        ? `Your universal website plug-in is ready${url ? ` for ${url}` : ""}. Drop that 1-line script onto your site or open the Storefront studio below.`
        : "I can launch a hosted website & online store from your brand right now, or say 'plug in my website' with your domain to connect an existing site.",
      portalLinks: [
        { label: "Open Website & Store Studio", href: "/app/store", tone: "teal" },
        { label: "Open SEO & Presence", href: "/app/presence", tone: "amber" },
      ],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  // Customer Outreach & Retention Plan
  if (
    /\b(follow\s*up|retain|retention|outreach|win\s*back|one-time|first-time|repeat customers|campaign|launch marketing)\b/i.test(
      input,
    )
  ) {
    const channel = extractChannel(input) ?? "WhatsApp + Email";
    const isCampaign = /\b(campaign|marketing|social|promo|sale)\b/i.test(input);
    const draft: VoidDraftCard = {
      id: `draft-growth-${Date.now()}`,
      kind: isCampaign ? "campaign" : "outreach",
      title: isCampaign ? "Multi-Channel Launch Campaign" : "Customer Retention Outreach Plan",
      subtitle: "Runs continuously with your approval — interrupt to change channel or audience",
      status: "ready",
      fields: [
        {
          key: "audience",
          label: "Audience Stage",
          value: isCampaign ? "Prospects + Engaged + Past Buyers" : "First-Time / One-Time Customers",
          justUpdated: true,
        },
        { key: "channel", label: "Delivery", value: channel, justUpdated: true },
        { key: "cadence", label: "Automation", value: "Day 1 Check-In → Day 7 Offer → Day 21 Referral", justUpdated: true },
      ],
      primaryActionLabel: isCampaign ? "Approve & Stage Campaign" : "Approve & Start Retention Plan",
      portalLink: {
        label: isCampaign ? "Open Marketing & Socials" : "Open Customer Lifecycle",
        href: isCampaign ? "/app/communicate/campaigns" : "/app/crm/contacts",
        tone: "teal",
      },
    };

    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: isCampaign
        ? `Staged a multi-channel campaign across ${channel}. Tap approve or jump into Marketing to connect your social accounts.`
        : `Built a retention follow-up plan for your first-time customers over ${channel}. Interrupt to change the channel or tap approve.`,
      portalLinks: [
        { label: "Open Marketing & Socials", href: "/app/communicate/campaigns", tone: "teal" },
        { label: "Open Customers", href: "/app/crm/contacts", tone: "amber" },
      ],
      nextDraft: draft,
      draftMutated: true,
      shouldPushUndo: true,
      shouldUndo: false,
    };
  }

  return null;
}
