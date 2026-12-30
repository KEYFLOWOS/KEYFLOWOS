import type { VoidDraftCard, VoidEngineResult } from "./void-command.types";
import { extractAmount, extractClientName } from "./void-entity-extractors";

export function tryRouteMultiStepChain(
  input: string,
  activeDraft: VoidDraftCard | null,
  elapsed: () => number,
): VoidEngineResult | null {
  // Phase B Multi-Step Chain: Mark Invoice Paid
  if (/\b(mark|record|set)\b.*\b(paid|payment)\b/i.test(input) && /\b(invoice|inv|#|bill)\b/i.test(input)) {
    const invRef = input.match(/#?([A-Za-z0-9_-]{3,24})(?=\s+(?:as\s+)?paid|\s*$)/i)?.[1];
    const methodMatch = input.match(/\b(cash|card|bank transfer|bank|wipay|stripe|paypal|linx)\b/i);
    const amount = extractAmount(input) ?? undefined;
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Looking up that unpaid invoice in Postgres to stage payment confirmation…",
      portalLinks: [{ label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: {
        kind: "mark_invoice_paid_lookup",
        search: invRef,
        amount,
        method: methodMatch ? methodMatch[1] : undefined,
      },
    };
  }

  // Phase B Multi-Step Chain: Overdue Invoice -> WhatsApp Reminder
  if (
    (/\b(remind|reminder|chase|nudge|whatsapp)\b/i.test(input) && /\b(unpaid|overdue|owes|invoice|payment)\b/i.test(input)) ||
    (/\b(who owes)\b/i.test(input) && /\b(remind|whatsapp|message|send)\b/i.test(input))
  ) {
    const search = extractClientName(input) ?? input.match(/#([A-Za-z0-9_-]{2,20})/)?.[1] ?? undefined;
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Running multi-step chain: finding unpaid invoice + customer phone in Postgres to draft your WhatsApp reminder…",
      portalLinks: [{ label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "overdue_reminder_chain", search },
    };
  }

  return null;
}

export function tryRouteLiveDataQuery(
  input: string,
  activeDraft: VoidDraftCard | null,
  elapsed: () => number,
  isDataQuestion: boolean,
  isExplicitOpenOnly: boolean,
): VoidEngineResult | null {
  if (isExplicitOpenOnly) return null;

  if (
    /\b(unpaid|overdue|owes me|who owes|open invoices|my invoices)\b/i.test(input) ||
    (isDataQuestion && /\b(invoice|invoices|billing)\b/i.test(input))
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Checking your live invoices in Postgres…",
      portalLinks: [{ label: "Open Invoices", href: "/app/commerce/invoices", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "unpaid_invoices" },
    };
  }

  if (
    /\b(how'?s my money|money summary|cash\s*flow|revenue|profit|my finances|financial snapshot|spending summary)\b/i.test(
      input,
    ) ||
    (isDataQuestion && /\b(money|expense|expenses|spent|spend|income|earned|make|sales|balance)\b/i.test(input))
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Pulling your live Money & Cash Flow numbers from Postgres…",
      portalLinks: [
        { label: "Open Money Hub", href: "/app/money", tone: "amber" },
        { label: "Open Reports", href: "/app/reports", tone: "teal" },
      ],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "money_summary" },
    };
  }

  if (
    /\b(show my customers|show my contacts|my clients|my contacts|find customer|find client|find contact|search contacts|list customers|list clients|list contacts)\b/i.test(
      input,
    ) ||
    (isDataQuestion && /\b(contact|contacts|customer|customers|client|clients|lead|leads|crm)\b/i.test(input))
  ) {
    const searchName = /\b(find|search|for|named)\b/i.test(input) ? (extractClientName(input) ?? undefined) : undefined;
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: searchName ? `Searching your live CRM for ${searchName}…` : "Checking your live contacts in Postgres…",
      portalLinks: [{ label: "Open Customers & CRM", href: "/app/crm/contacts", tone: "teal" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "customers", search: searchName },
    };
  }

  if (
    /\b(my bookings|today'?s bookings|upcoming bookings|my schedule|what'?s on my calendar)\b/i.test(input) ||
    (isDataQuestion && /\b(booking|bookings|appointment|appointments|schedule|calendar)\b/i.test(input))
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Checking your live Bookings & Schedule in Postgres…",
      portalLinks: [
        { label: "Open Bookings", href: "/app/bookings", tone: "teal" },
        { label: "Open Calendar", href: "/app/schedule/calendar", tone: "amber" },
      ],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "bookings" },
    };
  }

  if (
    /\b(my products|my services|my catalog|what do i sell)\b/i.test(input) ||
    (isDataQuestion && /\b(product|products|service|services|catalog|offering|offerings)\b/i.test(input))
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Checking your live Products & Services catalog in Postgres…",
      portalLinks: [{ label: "Open Products & Catalog", href: "/app/store?tab=catalog", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "products" },
    };
  }

  if (
    /\b(business summary|business overview|give me an overview|my stats|my numbers|how is my business)\b/i.test(input)
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Pulling your full live KEYFLOWOS business pulse from Postgres…",
      portalLinks: [{ label: "Open Today", href: "/app/command-center", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
      liveQuery: { kind: "business_overview" },
    };
  }

  return null;
}
