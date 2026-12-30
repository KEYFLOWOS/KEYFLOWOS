/**
 * Tier-0 Pure Computational Command, Route & Live Form-Patch Engine (`<5ms`, `$0` LLM cost).
 *
 * Powers the KEYFLOWOS Void + Synced Lyrics OS:
 *   1. Deterministic deep-link navigation to real app routes (zero hallucinated URLs).
 *   2. Real-time live-filling draft state machine (`invoice`, `expense`, `website_plugin`, `campaign`, `outreach`).
 *   3. Mid-sentence interruption delta-patching (`"wait make it 3800 and send on WhatsApp"`, `"add VAT"`, `"undo"`).
 */

export type VoidDraftKind =
  | "invoice"
  | "quote"
  | "expense"
  | "contact"
  | "product"
  | "contact_note"
  | "mark_paid"
  | "whatsapp_reminder"
  | "website_plugin"
  | "campaign"
  | "outreach";

export type VoidLiveQueryKind =
  | "unpaid_invoices"
  | "money_summary"
  | "customers"
  | "bookings"
  | "products"
  | "business_overview"
  | "overdue_reminder_chain"
  | "mark_invoice_paid_lookup";

export interface VoidLiveQueryRequest {
  kind: VoidLiveQueryKind;
  search?: string;
  invoiceId?: string;
  amount?: number;
  method?: string;
}

import type { VoidShareAction } from "@/lib/key-void/quick-sale-share";

export interface VoidPortalLink {
  label: string;
  href: string;
  tone?: "amber" | "teal";
}

export interface VoidDraftField {
  key: string;
  label: string;
  value: string;
  justUpdated?: boolean;
}

export interface VoidDraftCard {
  id: string;
  kind: VoidDraftKind;
  title: string;
  subtitle: string;
  status: "filling" | "ready" | "approved" | "cancelled";
  fields: VoidDraftField[];
  embedSnippet?: string;
  primaryActionLabel: string;
  portalLink?: VoidPortalLink;
  shareAction?: VoidShareAction;
  meta?: Record<string, string>;
}

export interface VoidEngineResult {
  handledBy: "tier-0-code" | "needs-ai";
  latencyMs: number;
  reply: string;
  portalLinks: VoidPortalLink[];
  nextDraft: VoidDraftCard | null;
  draftMutated: boolean;
  shouldPushUndo: boolean;
  shouldUndo: boolean;
  liveQuery?: VoidLiveQueryRequest;
}

interface RouteRule {
  keywords: RegExp;
  label: string;
  href: string;
  reply: string;
  tone?: "amber" | "teal";
}

const ROUTE_RULES: readonly RouteRule[] = [
  { keywords: /\b(register[\s\w]{0,10}business|legal[\s\w]{0,10}checklist|tax[\s\w]{0,10}reserve|vat[\s\w]{0,10}threshold|bir[\s\w]{0,8}number|ein[\s\w]{0,8}number|llc[\s\w]{0,8}setup)\b/i, label: "Open Legal, Tax & Registration", href: "/app/business-ops?tab=legal", reply: "Opening your Jurisdiction Legal Registration & Monthly Tax Reserve Engine.", tone: "teal" },
  { keywords: /\b(reorder[\s\w]{0,10}point|wilson[\s\w]{0,6}eoq|stockout|sku[\s\w]{0,10}margin|inventory[\s\w]{0,10}optimizer|low[\s\w]{0,8}stock)\b/i, label: "Open Inventory EOQ & Margins", href: "/app/business-ops?tab=inventory", reply: "Opening your Inventory EOQ, Reorder Point & Gross Margin Optimizer.", tone: "amber" },
  { keywords: /\b(triage[\s\w]{0,10}inbox|omnichannel[\s\w]{0,10}inbox|unified[\s\w]{0,10}inbox|sla[\s\w]{0,8}queue|reply to leads)\b/i, label: "Open Omnichannel Inbox Triage", href: "/app/business-ops?tab=inbox", reply: "Opening your SLA-Prioritized Omnichannel Inbox Triage Queue.", tone: "teal" },
  { keywords: /\b(business[\s\w]{0,10}readiness|launch[\s\w]{0,10}(?:score|checklist|os)|business[\s\w]{0,10}scoreboard|what should i do next)\b/i, label: "Open 0-100% Business Launch Scoreboard", href: "/app/launch-os?tab=readiness", reply: "Opening your live 0–100% Business Launch Scoreboard with your exact next tap.", tone: "amber" },
  { keywords: /\b(rfm|retention[\s\w]{0,12}autopilot|win[\s-]back[\s\w]{0,10}customers|referral[\s\w]{0,10}autopilot|churn[\s\w]{0,10}risk)\b/i, label: "Open RFM Retention & Win-Back", href: "/app/launch-os?tab=retention", reply: "Opening your RFM Customer Retention, Win-Back & Referral Autopilot.", tone: "teal" },
  { keywords: /\b(no[\s-]show|deposit[\s\w]{0,10}guard|booking[\s\w]{0,10}protection|field[\s\w]{0,8}ops)\b/i, label: "Open Bookings Deposit Guard", href: "/app/launch-os?tab=field-ops", reply: "Opening Bookings No-Show Protection & Exact-Cent Deposit Guard.", tone: "amber" },
  { keywords: /\b(snap[\s\w]{0,12}receipt|scan[\s\w]{0,12}receipt|bank[\s\w]{0,12}alert|bank[\s\w]{0,12}match|match[\s\w]{0,12}deposit|cpa[\s\w]{0,12}export|phone[\s\w]{0,12}books)\b/i, label: "Open Phone Receipt & Bank Match", href: "/app/ceo-ops?tab=capture", reply: "Opening 5-Second Phone Receipt Snap, Bank Alert Matcher & CPA Export.", tone: "amber" },
  { keywords: /\b(cash[\s\w]{0,10}runway|90[\s-]day[\s\w]{0,10}runway|runway[\s\w]{0,10}sim|monte[\s\w]{0,10}carlo|cash[\s\w]{0,10}crunch|ceo[\s\w]{0,8}ops)\b/i, label: "Open 90-Day Cash Runway", href: "/app/ceo-ops?tab=runway", reply: "Opening your 90-Day Cashflow Runway Digital Twin & Bottleneck Detector.", tone: "teal" },
  { keywords: /\b(saas[\s\w]{0,12}saving|cancel[\s\w]{0,16}(?:old[\s\w]{0,8})?(?:saas|apps|bills|subscriptions)|replace[\s\w]{0,12}saas|saas[\s\w]{0,10}eliminator|old[\s\w]{0,10}saas)\b/i, label: "Open SaaS Bill Eliminator", href: "/app/ceo-ops?tab=savings", reply: "Opening your SaaS Bill Eliminator & Live Monthly Savings Meter.", tone: "amber" },
  { keywords: /\b(content autopilot|30[\s-]day content|ad roi|ad roas|paid ads roi|conversion loop|capi)\b/i, label: "Open Content Autopilot & Ad ROI", href: "/app/brand-setup?step=campaigns", reply: "Opening your 30-Day Phone Content Autopilot and Live Paid Ads ROI Loop.", tone: "teal" },
  { keywords: /\b(create[\s\w]{0,16}logo|upload[\s\w]{0,16}logo|brand setup|brand kit|branding|google workspace|meta ads|tiktok ads|setup[\s\w]{0,16}social|connect[\s\w]{0,16}google|connect[\s\w]{0,16}social|ads marketing)\b/i, label: "Open Brand & Channels Studio", href: "/app/brand-setup", reply: "Opening your complete Brand, Logo, Google Workspace, Socials, SEO & Ads Setup Studio.", tone: "amber" },
  { keywords: /\b(store|storefront|shop|online store|e-?commerce|merchandising)\b/i, label: "Open Store & Website", href: "/app/store", reply: "Opening your Online Store & Website studio.", tone: "amber" },
  { keywords: /\b(design.*site|website design|brand design|theme|customize.*store)\b/i, label: "Open Website Design", href: "/app/store?tab=design", reply: "Opening Website Design & Brand styling.", tone: "teal" },
  { keywords: /\b(product|products|catalog|services list|offerings)\b/i, label: "Open Products & Catalog", href: "/app/store?tab=catalog", reply: "Opening your Products & Services catalog.", tone: "amber" },
  { keywords: /\b(unpaid|overdue|invoice|invoices|billing)\b/i, label: "Open Invoices", href: "/app/commerce/invoices", reply: "Here is your Invoices console — tap below to jump straight in.", tone: "amber" },
  { keywords: /\b(quote|quotes|sales|sell|commerce)\b/i, label: "Open Sales & Quotes", href: "/app/commerce", reply: "Opening your Sales & Quotes workspace.", tone: "amber" },
  { keywords: /\b(payment gateway|gateway|stripe|wipay|paylink|checkout)\b/i, label: "Open Payment Gateway", href: "/app/commerce/gateway", reply: "Opening your Payment Gateway console.", tone: "teal" },
  { keywords: /\b(marketing|campaign|campaigns|social|instagram|facebook|tiktok|linkedin|content|posts|broadcast)\b/i, label: "Open Marketing & Socials", href: "/app/communicate/campaigns", reply: "Here is your Marketing, Social Links & Campaign studio.", tone: "teal" },
  { keywords: /\b(seo|search ranking|keywords|meta tags)\b/i, label: "Open SEO Studio", href: "/app/seo", reply: "Opening your SEO & Search visibility studio.", tone: "teal" },
  { keywords: /\b(presence|directory|public page|google business|pr|virtual presence)\b/i, label: "Open Virtual Presence", href: "/app/presence", reply: "Opening your Virtual Presence & Directory hub.", tone: "teal" },
  { keywords: /\b(customer|customers|client|clients|crm|contacts|leads|prospects)\b/i, label: "Open Customers & CRM", href: "/app/crm/contacts", reply: "Jumping to your Customers & Lifecycle CRM.", tone: "teal" },
  { keywords: /\b(deal|deals|pipeline|opportunities)\b/i, label: "Open Sales Pipeline", href: "/app/crm/deals", reply: "Opening your Sales Pipeline & Deals board.", tone: "amber" },
  { keywords: /\b(sequence|sequences|drip|follow-?up sequence|retention plan)\b/i, label: "Open Retention Sequences", href: "/app/crm/sequences", reply: "Opening your Follow-Up & Retention Sequences.", tone: "teal" },
  { keywords: /\b(segment|segments|audience|lifecycle|people flow)\b/i, label: "Open Customer Lifecycle", href: "/app/people-flow", reply: "Opening your Customer Segments & Lifecycle hub.", tone: "teal" },
  { keywords: /\b(support|helpdesk|ticket|tickets)\b/i, label: "Open Support Desk", href: "/app/helpdesk", reply: "Opening your Customer Support desk.", tone: "teal" },
  { keywords: /\b(money|finance|finances)\b/i, label: "Open Money Hub", href: "/app/money", reply: "Here is your Money & Business Control hub.", tone: "amber" },
  { keywords: /\b(cash\s*flow|financial flow|revenue overview)\b/i, label: "Open Cash Flow", href: "/app/financial-flow", reply: "Opening your live Cash Flow overview.", tone: "amber" },
  { keywords: /\b(expense|expenses|receipt|bills|spending)\b/i, label: "Open Expenses", href: "/app/money/expenses", reply: "Here is your Expenses ledger.", tone: "amber" },
  { keywords: /\b(accounting|books|ledger|bookkeeping|journal)\b/i, label: "Open Accounting & Books", href: "/app/money/books", reply: "Opening your Accounting & Books ledger.", tone: "amber" },
  { keywords: /\b(budget|budgets|budgeting)\b/i, label: "Open Budgets", href: "/app/budgeting", reply: "Here are your Budgets & spending targets.", tone: "amber" },
  { keywords: /\b(payroll|salaries|staff pay)\b/i, label: "Open Payroll", href: "/app/payroll", reply: "Opening Payroll management.", tone: "amber" },
  { keywords: /\b(retainer|retainers|recurring)\b/i, label: "Open Retainers", href: "/app/retainers", reply: "Opening Retainers & recurring billing.", tone: "teal" },
  { keywords: /\b(report|reports|p&l|profit and loss|balance sheet)\b/i, label: "Open Financial Reports", href: "/app/reports", reply: "Here are your live Profit & Loss and Cash Flow reports.", tone: "teal" },
  { keywords: /\b(booking|bookings|appointments)\b/i, label: "Open Bookings", href: "/app/bookings", reply: "Here is your Bookings console.", tone: "teal" },
  { keywords: /\b(calendar|schedule)\b/i, label: "Open Calendar", href: "/app/schedule/calendar", reply: "Opening your Schedule & Calendar.", tone: "teal" },
  { keywords: /\b(project|projects|deliverables)\b/i, label: "Open Projects", href: "/app/work/projects", reply: "Opening your Projects workspace.", tone: "teal" },
  { keywords: /\b(genome|dna|brand identity|business profile|logo)\b/i, label: "Open Business Genome", href: "/app/genome", reply: "Here is your 3D Business Genome & Brand Identity hub.", tone: "teal" },
  { keywords: /\b(approval|approvals|pending)\b/i, label: "Open Pending Approvals", href: "/app/approvals", reply: "Here is your Human-in-the-Loop Approvals queue.", tone: "amber" },
  { keywords: /\b(integration|integrations|connect|connectors|whatsapp setup|link apps)\b/i, label: "Open Integrations", href: "/app/key-connect", reply: "Opening Integrations & Connected Channels.", tone: "teal" },
  { keywords: /\b(automation|automations|workflow|workflows)\b/i, label: "Open Automations", href: "/app/automations", reply: "Here is your Automations studio.", tone: "teal" },
  { keywords: /\b(today|command center|dashboard|home)\b/i, label: "Open Today Briefing", href: "/app/command-center", reply: "Here is your Today workspace briefing.", tone: "amber" },
  { keywords: /\b(setting|settings|preferences|account)\b/i, label: "Open Settings", href: "/app/settings", reply: "Here are your workspace Settings.", tone: "teal" },
];

export const VOID_VERIFIED_ROUTES: readonly VoidPortalLink[] = ROUTE_RULES.map((r) => ({
  label: r.label,
  href: r.href,
  tone: r.tone ?? "teal",
}));

export function parseVoidAmount(text: string): number | null {
  return extractAmount(text);
}

export function resolveVoidDueDateIso(label: string): string {
  const now = new Date();
  const lower = label.trim().toLowerCase();
  const target = new Date(now);
  if (lower === "today") {
    // keep today
  } else if (lower === "tomorrow") {
    target.setDate(target.getDate() + 1);
  } else if (lower === "next week") {
    target.setDate(target.getDate() + 7);
  } else if (lower === "end of month") {
    target.setMonth(target.getMonth() + 1, 0);
  } else {
    const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const idx = weekdays.indexOf(lower);
    if (idx >= 0) {
      let diff = (idx - target.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      target.setDate(target.getDate() + diff);
    } else if (/^\d{4}-\d{2}-\d{2}/.test(lower)) {
      return lower.slice(0, 10);
    } else {
      target.setDate(target.getDate() + 7);
    }
  }
  return target.toISOString().slice(0, 10);
}

export interface VoidDraftActionPayload {
  kind: VoidDraftKind;
  fields: Record<string, string>;
}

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
        { key: "amount", label: "Amount", value: amountNum > 0 ? formatTTD(amountNum) : String(f.amount ?? "TT$0"), justUpdated: true },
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
        { key: "amount", label: "Amount", value: amountNum > 0 ? formatTTD(amountNum) : String(f.amount ?? "TT$0"), justUpdated: true },
        { key: "date", label: "Date", value: date, justUpdated: true },
      ],
      primaryActionLabel: "Approve & Log Expense",
      portalLink: { label: "Open Expenses", href: "/app/money/expenses", tone: "amber" },
    };
  }
  return null;
}

function formatTTD(amount: number): string {
  return `TT$${amount.toLocaleString("en-TT", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function extractAmount(text: string): number | null {
  const m = text.match(/(?:tt\$|\$|ttd\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)/i);
  if (!m) return null;
  const num = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function extractChannel(text: string): string | null {
  if (/\bwhatsapp\b/i.test(text)) return "WhatsApp";
  if (/\bemail|gmail\b/i.test(text)) return "Email";
  if (/\binstagram|ig\b/i.test(text)) return "Instagram";
  if (/\bsms|text\b/i.test(text)) return "SMS";
  return null;
}

function extractDueDate(text: string): string | null {
  const m = text.match(/\b(?:due|by|for|on)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|end of month)\b/i);
  if (!m) return null;
  const raw = m[1];
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function extractUrl(text: string): string | null {
  const m = text.match(/(https?:\/\/[^\s]+|[a-z0-9-]+\.(?:com|co|tt|io|org|net|shop|store|app))/i);
  if (!m) return null;
  return m[1].startsWith("http") ? m[1] : `https://${m[1]}`;
}

function extractEmail(text: string): string | null {
  const m = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  return m ? m[0].toLowerCase() : null;
}

function extractPhone(text: string): string | null {
  const m = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/);
  return m ? m[0].trim() : null;
}

function extractClientName(text: string): string | null {
  const m = text.match(/\b(?:invoice|bill|charge|quote|estimate|add customer|add client|add contact|new customer|new client|new contact|find|for|to|client|customer)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  if (m) return m[1];
  const mLower = text.match(/\b(?:invoice|bill|quote|add customer|add client|add contact)\s+([a-z]+(?:\s+[a-z]+)?)\s+(?:for|\$|tt\$|\d|[a-z0-9._%+-]+@)/i);
  if (mLower) {
    return mLower[1]
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  return null;
}

function extractServiceItem(text: string): string | null {
  const m = text.match(/\bfor\s+([a-z0-9\s&-]{3,42}?)(?:\s+(?:due|by|on|via|and|send|\$|tt\$)|\s*$)/i);
  if (!m) return null;
  const clean = m[1].trim();
  if (/^\d/.test(clean)) return null;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function clearUpdateFlags(fields: VoidDraftField[]): VoidDraftField[] {
  return fields.map((f) => ({ ...f, justUpdated: false }));
}

function patchField(fields: VoidDraftField[], key: string, label: string, value: string): VoidDraftField[] {
  const idx = fields.findIndex((f) => f.key === key);
  if (idx >= 0) {
    return fields.map((f, i) => (i === idx ? { ...f, value, justUpdated: true } : f));
  }
  return [...fields, { key, label, value, justUpdated: true }];
}

/**
 * Evaluates a user voice/text utterance computationally in `<5ms` before deciding
 * whether a cloud/local LLM is even needed.
 */
export function evaluateVoidUtterance(
  rawInput: string,
  activeDraft: VoidDraftCard | null,
): VoidEngineResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const input = rawInput.trim();
  const elapsed = () => Math.max(0.4, Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10);

  // 1. Undo / Cancel / Approve on active draft (pure Tier-0 state machine)
  if (activeDraft && activeDraft.status !== "approved" && activeDraft.status !== "cancelled") {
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

    // Mid-sentence interruption / live field patching!
    const isPatchIntent =
      /\b(wait|actually|change|make it|switch|update|set|add vat|include vat|remove vat|due|via|send on|channel|email|phone|number|friendlier|warmer|softer|polite|firmer|direct|urgent|formal|cash|card|bank|wipay|stripe|linx)\b/i.test(input) ||
      Boolean(extractEmail(input)) ||
      Boolean(extractPhone(input));
    if (isPatchIntent) {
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
        fields = patchField(fields, "tax", "VAT (12.5%)", baseAmt > 0 ? `+${formatTTD(vat)} (Total ${formatTTD(baseAmt + vat)})` : "12.5% VAT included");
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

      if (changes.length > 0) {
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
    }
  }

  // 1b. End-to-End Business Setup & CEO Ops Direct Intents (<1ms Tier-0, $0 LLM — catches natural phrasing & common typos!)
  if (
    /\b(set\s*up|setup|start|launch|build|create)\b/i.test(input) &&
    /\b(business|company|brand|everything|eveeything|everthing|evrything|all i need|from scratch)\b/i.test(input) &&
    !/\b(invoice|quote|expense|receipt|customer|contact|product|service)\b/i.test(input)
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply:
        "Let’s set up your entire business end-to-end right from your phone — start with Logo, Brand Kit, Google Workspace & Socials, then flip on your 30-Day Content Autopilot and Phone Books.",
      portalLinks: [
        { label: "Start Brand, Logo & Socials", href: "/app/brand-setup", tone: "amber" },
        { label: "30-Day Content & Ads ROI", href: "/app/brand-setup?step=campaigns", tone: "teal" },
        { label: "Receipts, Runway & SaaS Savings", href: "/app/ceo-ops", tone: "amber" },
      ],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(register[\s\w]{0,10}business|legal[\s\w]{0,10}checklist|tax[\s\w]{0,10}reserve|vat[\s\w]{0,10}threshold|bir[\s\w]{0,8}number|ein[\s\w]{0,8}number|llc[\s\w]{0,8}setup)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your Jurisdiction Business Registration Checklist & Monthly Tax Reserve calculator.",
      portalLinks: [{ label: "Open Legal & Tax Engine", href: "/app/business-ops?tab=legal", tone: "teal" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(reorder[\s\w]{0,10}point|wilson[\s\w]{0,6}eoq|stockout|sku[\s\w]{0,10}margin|inventory[\s\w]{0,10}optimizer|low[\s\w]{0,8}stock)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your Inventory EOQ, Reorder Point & Exact-Cent Gross Margin Optimizer.",
      portalLinks: [{ label: "Open Inventory EOQ & Margins", href: "/app/business-ops?tab=inventory", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(triage[\s\w]{0,10}inbox|omnichannel[\s\w]{0,10}inbox|unified[\s\w]{0,10}inbox|sla[\s\w]{0,8}queue|reply to leads)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your SLA-Prioritized Omnichannel Inbox Triage Queue so you answer hot leads first.",
      portalLinks: [{ label: "Open Omnichannel Inbox", href: "/app/business-ops?tab=inbox", tone: "teal" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(business[\s\w]{0,10}readiness|launch[\s\w]{0,10}(?:score|checklist|os)|business[\s\w]{0,10}scoreboard|what should i do next)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your live 0–100% Business Launch Scoreboard so you see every active pillar and your exact next tap.",
      portalLinks: [{ label: "Open 0-100% Launch Scoreboard", href: "/app/launch-os?tab=readiness", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(rfm|retention[\s\w]{0,12}autopilot|churn[\s\w]{0,10}risk)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your live RFM Retention & Win-Back Autopilot to turn one-time buyers into VIP repeat clients.",
      portalLinks: [{ label: "Open RFM Retention & Win-Back", href: "/app/launch-os?tab=retention", tone: "teal" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(no[\s-]show|deposit[\s\w]{0,10}guard|booking[\s\w]{0,10}protection|field[\s\w]{0,8}ops)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your Bookings No-Show Risk & Exact-Cent Deposit Guard.",
      portalLinks: [{ label: "Open Bookings Deposit Guard", href: "/app/launch-os?tab=field-ops", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(snap[\s\w]{0,12}receipt|scan[\s\w]{0,12}receipt|bank[\s\w]{0,12}alert|match[\s\w]{0,12}deposit|cpa[\s\w]{0,12}export)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening 5-Second Phone Receipt Snap, Bank Alert Deposit Matcher & CPA CSV Export.",
      portalLinks: [{ label: "Open Phone Receipt & Bank Match", href: "/app/ceo-ops?tab=capture", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(cash[\s\w]{0,10}runway|90[\s-]day[\s\w]{0,10}runway|runway[\s\w]{0,10}sim|cash[\s\w]{0,10}crunch)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your live 90-Day Cashflow Runway Digital Twin powered by your Postgres numbers.",
      portalLinks: [{ label: "Open 90-Day Cash Runway", href: "/app/ceo-ops?tab=runway", tone: "teal" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  if (/\b(saas[\s\w]{0,12}saving|cancel[\s\w]{0,16}(?:old[\s\w]{0,8})?(?:saas|apps|bills|subscriptions)|replace[\s\w]{0,12}saas|old[\s\w]{0,10}saas)\b/i.test(input)) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply: "Opening your SaaS Bill Eliminator so you can see exactly which monthly subscriptions KEYFLOWOS replaces.",
      portalLinks: [{ label: "Open SaaS Bill Eliminator", href: "/app/ceo-ops?tab=savings", tone: "amber" }],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

  // 2a-0. Phase B Multi-Step Chain: Mark Invoice Paid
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

  // 2a-1. Phase B Multi-Step Chain: Overdue Invoice -> WhatsApp Reminder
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

  // 2a-2. Phase B Tool: Create Product / Service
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

  // 2a-3. Phase B Tool: Add CRM Contact Note
  if (/\b(note on|note for|add note|log note)\b/i.test(input)) {
    const colonParts = input.split(":");
    const head = colonParts[0] ?? input;
    const body =
      (colonParts.slice(1).join(":").trim() ||
        input.replace(/^.*?\b(?:note on|note for|add note|log note)\s+[a-z]+(?:\s+[a-z]+)?\s*(?:about|that|-)?\s*/i, "").trim()) ||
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

  // 2. Live-Filling Quote Draft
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

  // 2b. Live-Filling Add Customer / Contact Draft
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

  // 2c. Live-Filling Invoice Draft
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

  // 3. Live-Filling Expense Draft
  if (/\b(log|add|record)\b.*\b(expense|receipt|fuel|supplies|cost|paid)\b/i.test(input) || /\bexpense\b.*\d+/i.test(input)) {
    const amount = extractAmount(input) ?? 450;
    const category =
      /\bfuel|gas|transport\b/i.test(input) ? "Transport & Fuel" :
      /\bsupplies|stock|inventory\b/i.test(input) ? "Supplies & Inventory" :
      /\bsoftware|hosting|subscription\b/i.test(input) ? "Software & Tools" :
      /\bmarketing|ads|promo\b/i.test(input) ? "Marketing & Ads" :
      "Operating Expense";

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

  // 4. Plug-In Existing Website OR Build Website With KEYFLOWOS
  if (/\b(plug\s*in|connect|link|embed|build)\b.*\b(website|site|web\s*page|storefront)\b/i.test(input) || /\bwebsite\b/i.test(input)) {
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

  // 5. Customer Outreach & Retention Plan
  if (/\b(follow\s*up|retain|retention|outreach|win\s*back|one-time|first-time|repeat customers|campaign|launch marketing)\b/i.test(input)) {
    const channel = extractChannel(input) ?? "WhatsApp + Email";
    const isCampaign = /\b(campaign|marketing|social|promo|sale)\b/i.test(input);
    const draft: VoidDraftCard = {
      id: `draft-growth-${Date.now()}`,
      kind: isCampaign ? "campaign" : "outreach",
      title: isCampaign ? "Multi-Channel Launch Campaign" : "Customer Retention Outreach Plan",
      subtitle: "Runs continuously with your approval — interrupt to change channel or audience",
      status: "ready",
      fields: [
        { key: "audience", label: "Audience Stage", value: isCampaign ? "Prospects + Engaged + Past Buyers" : "First-Time / One-Time Customers", justUpdated: true },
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

  // 5b. Live End-to-End Business Data Reads (answers REAL questions from Postgres RIGHT HERE!)
  const isDataQuestion =
    /\b(how many|how much|what|who|which|tell me|can you|do i have|count|total|list|summary|overview|status|check|show my|find|search)\b|\?/i.test(input);
  const isExplicitOpenOnly =
    /^(open|go to|take me to|navigate to|launch|switch to|jump to)\b/i.test(input) && !isDataQuestion;

  if (!isExplicitOpenOnly) {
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
      /\b(how'?s my money|money summary|cash\s*flow|revenue|profit|my finances|financial snapshot|spending summary)\b/i.test(input) ||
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
      /\b(show my customers|show my contacts|my clients|my contacts|find customer|find client|find contact|search contacts|list customers|list clients|list contacts)\b/i.test(input) ||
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

    if (/\b(business summary|business overview|give me an overview|my stats|my numbers|how is my business)\b/i.test(input)) {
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
  }

  // 6. Instant Deterministic Route Navigation (ONLY for explicit navigation/open commands — NEVER hijack questions!)
  const isNavCommand =
    /^(open|go to|take me|show me|navigate|launch|switch to|jump to|view)\b/i.test(input) ||
    input.split(/\s+/).length <= 2;

  if (isNavCommand && !isDataQuestion) {
    const matchedRoutes: VoidPortalLink[] = [];
    let leadReply = "";
    for (const rule of ROUTE_RULES) {
      if (rule.keywords.test(input)) {
        if (!leadReply) leadReply = rule.reply;
        if (!matchedRoutes.some((r) => r.href === rule.href)) {
          matchedRoutes.push({ label: rule.label, href: rule.href, tone: rule.tone });
        }
      }
    }

    if (matchedRoutes.length > 0) {
      return {
        handledBy: "tier-0-code",
        latencyMs: elapsed(),
        reply: leadReply,
        portalLinks: matchedRoutes.slice(0, 3),
        nextDraft: activeDraft,
        draftMutated: false,
        shouldPushUndo: false,
        shouldUndo: false,
      };
    }
  }

  // 7. Anything genuinely open-ended escalates cleanly to Tier 2/3 AI!
  return {
    handledBy: "needs-ai",
    latencyMs: elapsed(),
    reply: "",
    portalLinks: [],
    nextDraft: activeDraft,
    draftMutated: false,
    shouldPushUndo: false,
    shouldUndo: false,
  };
}
