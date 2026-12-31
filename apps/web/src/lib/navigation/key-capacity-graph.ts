/**
 * Authoritative declarative graph for the KEY 3D Capacity Constellation.
 *
 * Maps 1:1 to real, existing `/app/*` routes in KEYFLOWOS and models
 * multidirectional cross-domain business relationships across 360° 3D space.
 */

export type KeyDomainId =
  | "finance"
  | "people"
  | "temporal"
  | "marketing"
  | "operations"
  | "governance";

export interface KeySubCapacity {
  id: string;
  domainId: KeyDomainId;
  label: string;
  shortDesc: string;
  href: string;
  keyPrompt: string;
}

export interface KeyDomainNode {
  id: KeyDomainId;
  label: string;
  subtitle: string;
  color: string;
  glow: string;
  href: string;
  keyPrompt: string;
  capacities: readonly KeySubCapacity[];
}

export interface KeyDomainRelation {
  from: KeyDomainId;
  to: KeyDomainId;
  label: string;
}

export const KEY_CAPACITY_DOMAINS: readonly KeyDomainNode[] = [
  {
    id: "finance",
    label: "Finance & Commerce",
    subtitle: "Invoices, quotes, payments, expenses & accounting",
    color: "#ff9b30",
    glow: "#fde047",
    href: "/app/finance",
    keyPrompt: "Show my finance overview and any unpaid invoices.",
    capacities: [
      {
        id: "fin-invoicing",
        domainId: "finance",
        label: "Invoicing & Quotes",
        shortDesc: "Create, send, and track TTD/USD invoices and quotes",
        href: "/app/commerce",
        keyPrompt: "Draft an invoice or quote for a client.",
      },
      {
        id: "fin-payments",
        domainId: "finance",
        label: "Payments & Money",
        shortDesc: "Collect payments, deposits, and settlement balances",
        href: "/app/payments",
        keyPrompt: "Summarize recent payments and pending payouts.",
      },
      {
        id: "fin-expenses",
        domainId: "finance",
        label: "Expenses & Budgeting",
        shortDesc: "Track operating costs, receipts, and budget caps",
        href: "/app/expenses",
        keyPrompt: "Review my expenses and budget variance this month.",
      },
      {
        id: "fin-accounting",
        domainId: "finance",
        label: "Accounting & Payroll",
        shortDesc: "Ledger reconciliation, payroll runs, and tax readiness",
        href: "/app/accounting",
        keyPrompt: "Check ledger health and upcoming payroll obligations.",
      },
      {
        id: "fin-retainers",
        domainId: "finance",
        label: "Retainers & Store",
        shortDesc: "Recurring client retainers and storefront products",
        href: "/app/retainers",
        keyPrompt: "List active retainers and renewal dates.",
      },
    ],
  },
  {
    id: "people",
    label: "People & CRM",
    subtitle: "Contacts, pipeline, inbox, WhatsApp & client portal",
    color: "#14e6cc",
    glow: "#67e8f9",
    href: "/app/crm",
    keyPrompt: "Show my CRM contacts and priority follow-ups.",
    capacities: [
      {
        id: "ppl-crm",
        domainId: "people",
        label: "Contacts & Pipeline",
        shortDesc: "Manage leads, customers, segments, and deal stages",
        href: "/app/crm",
        keyPrompt: "Summarize active CRM leads needing follow-up.",
      },
      {
        id: "ppl-inbox",
        domainId: "people",
        label: "Unified Inbox",
        shortDesc: "All client threads and KEY-drafted replies in one stream",
        href: "/app/inbox",
        keyPrompt: "Triage unread messages in my unified inbox.",
      },
      {
        id: "ppl-whatsapp",
        domainId: "people",
        label: "WhatsApp",
        shortDesc: "Direct WhatsApp client messaging and quick responses",
        href: "/app/whatsapp",
        keyPrompt: "Check recent WhatsApp inquiries from clients.",
      },
      {
        id: "ppl-helpdesk",
        domainId: "people",
        label: "Helpdesk & Portal",
        shortDesc: "Client support tickets and self-service client portal",
        href: "/app/helpdesk",
        keyPrompt: "Review open support tickets and response SLAs.",
      },
    ],
  },
  {
    id: "temporal",
    label: "Temporal & Bookings",
    subtitle: "Bookings, calendar, schedules, events & time tracking",
    color: "#38bdf8",
    glow: "#bae6fd",
    href: "/app/temporal-flow",
    keyPrompt: "Show today's bookings, schedule, and upcoming deadlines.",
    capacities: [
      {
        id: "tmp-bookings",
        domainId: "temporal",
        label: "Bookings",
        shortDesc: "Client appointments, service slots, and confirmations",
        href: "/app/bookings",
        keyPrompt: "List today's confirmed and pending bookings.",
      },
      {
        id: "tmp-calendar",
        domainId: "temporal",
        label: "Calendar & Schedule",
        shortDesc: "Unified timeline of commitments, staff shifts, and blocks",
        href: "/app/calendar",
        keyPrompt: "Check my availability for the rest of this week.",
      },
      {
        id: "tmp-events",
        domainId: "temporal",
        label: "Events & Call Tasks",
        shortDesc: "Scheduled calls, workshops, and timed reminders",
        href: "/app/events",
        keyPrompt: "Prepare a briefing for my next scheduled event.",
      },
      {
        id: "tmp-time",
        domainId: "temporal",
        label: "Time Tracking",
        shortDesc: "Billable hours and project time logs",
        href: "/app/time-tracking",
        keyPrompt: "Summarize billable hours logged this week.",
      },
    ],
  },
  {
    id: "marketing",
    label: "Marketing & Presence",
    subtitle: "Campaigns, social, content ops, SEO & storefront",
    color: "#fb7185",
    glow: "#fda4af",
    href: "/app/marketing",
    keyPrompt: "Review active marketing campaigns and content schedule.",
    capacities: [
      {
        id: "mkt-campaigns",
        domainId: "marketing",
        label: "Campaigns & Social",
        shortDesc: "Email broadcasts, social posts, and audience growth",
        href: "/app/marketing",
        keyPrompt: "Draft a marketing campaign for my top service.",
      },
      {
        id: "mkt-content",
        domainId: "marketing",
        label: "Content Ops & SEO",
        shortDesc: "Content calendar, search visibility, and local SEO",
        href: "/app/content-ops",
        keyPrompt: "Suggest this week's content plan and SEO updates.",
      },
      {
        id: "mkt-site",
        domainId: "marketing",
        label: "Site & Storefront",
        shortDesc: "Public booking site, storefront, and brand presence",
        href: "/app/presence",
        keyPrompt: "Audit my public storefront and booking link.",
      },
      {
        id: "mkt-marketplace",
        domainId: "marketing",
        label: "Marketplace",
        shortDesc: "Directory listings, offers, and partner discovery",
        href: "/app/marketplace",
        keyPrompt: "Check my marketplace listing status and leads.",
      },
    ],
  },
  {
    id: "operations",
    label: "Operations & Flows",
    subtitle: "Projects, automations, workflows, inventory & documents",
    color: "#34d399",
    glow: "#a7f3d0",
    href: "/app/operations",
    keyPrompt: "Show active projects, workflows, and operational bottlenecks.",
    capacities: [
      {
        id: "ops-projects",
        domainId: "operations",
        label: "Projects & Work",
        shortDesc: "Client deliverables, milestones, and team execution",
        href: "/app/projects",
        keyPrompt: "Summarize active project milestones and due tasks.",
      },
      {
        id: "ops-automations",
        domainId: "operations",
        label: "Automations & Flows",
        shortDesc: "Event-driven rules and recurring business workflows",
        href: "/app/automations",
        keyPrompt: "Review active automations and recent run status.",
      },
      {
        id: "ops-inventory",
        domainId: "operations",
        label: "Inventory & Assets",
        shortDesc: "Stock levels, equipment, and supplier procurement",
        href: "/app/inventory",
        keyPrompt: "Check low-stock items and procurement alerts.",
      },
      {
        id: "ops-documents",
        domainId: "operations",
        label: "Documents & AI Docs",
        shortDesc: "Document intelligence, templates, and workspace files",
        href: "/app/documents",
        keyPrompt: "Find recent workspace documents and templates.",
      },
    ],
  },
  {
    id: "governance",
    label: "Governance & Genome",
    subtitle: "Business Genome, approvals, reports, contracts & goals",
    color: "#a78bfa",
    glow: "#ddd6fe",
    href: "/app/genome",
    keyPrompt: "Show my Business Genome integrity and pending approvals.",
    capacities: [
      {
        id: "gov-genome",
        domainId: "governance",
        label: "Business Genome",
        shortDesc: "Core identity, operating model, and DNA constellation",
        href: "/app/genome",
        keyPrompt: "Inspect my Business Genome gaps and recommendations.",
      },
      {
        id: "gov-approvals",
        domainId: "governance",
        label: "Approvals & Control",
        shortDesc: "Human-in-the-loop governance for every KEY action",
        href: "/app/approvals",
        keyPrompt: "List all pending KEY action proposals awaiting approval.",
      },
      {
        id: "gov-reports",
        domainId: "governance",
        label: "Reports & Intelligence",
        shortDesc: "Executive cash-flow, performance, and KPI reports",
        href: "/app/reports",
        keyPrompt: "Generate an executive summary of this week's metrics.",
      },
      {
        id: "gov-contracts",
        domainId: "governance",
        label: "Contracts & Legal",
        shortDesc: "Client agreements, compliance, and evidence vault",
        href: "/app/contracts",
        keyPrompt: "Check contracts awaiting signature or renewal.",
      },
      {
        id: "gov-goals",
        domainId: "governance",
        label: "Goals & Command",
        shortDesc: "Strategic goals, KPIs, and Command Center overview",
        href: "/app/command-center",
        keyPrompt: "Review my active goals and today's command briefing.",
      },
    ],
  },
];

/**
 * Bidirectional cross-domain business relationships across the 360° Star-Sphere.
 * Selecting any domain illuminates all connected partner domains & directional arcs.
 */
export const KEY_DOMAIN_RELATIONS: readonly KeyDomainRelation[] = [
  { from: "finance", to: "people", label: "Invoices & quotes billed to CRM contacts" },
  { from: "finance", to: "temporal", label: "Bookings generate deposits & billable time" },
  { from: "finance", to: "operations", label: "Projects & inventory drive costs & retainers" },
  { from: "people", to: "temporal", label: "Contacts schedule appointments & follow-ups" },
  { from: "people", to: "marketing", label: "Campaigns & storefront capture new leads" },
  { from: "marketing", to: "operations", label: "Content ops & fulfillment workflows" },
  { from: "governance", to: "finance", label: "Budget rules & financial approvals" },
  { from: "governance", to: "people", label: "Outbound communication policy & DNC guards" },
  { from: "governance", to: "operations", label: "Autonomy boundaries & execution audit" },
];

export function getRelatedDomains(domainId: KeyDomainId): readonly { partner: KeyDomainNode; label: string }[] {
  const byId = new Map(KEY_CAPACITY_DOMAINS.map((d) => [d.id, d]));
  const out: { partner: KeyDomainNode; label: string }[] = [];
  for (const rel of KEY_DOMAIN_RELATIONS) {
    if (rel.from === domainId) {
      const p = byId.get(rel.to);
      if (p) out.push({ partner: p, label: rel.label });
    } else if (rel.to === domainId) {
      const p = byId.get(rel.from);
      if (p) out.push({ partner: p, label: rel.label });
    }
  }
  return out;
}
