import type { VoidDraftCard, VoidEngineResult, VoidPortalLink, VoidRouteRule } from "./void-command.types";

export const ROUTE_RULES: readonly VoidRouteRule[] = [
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

interface DirectIntentRule {
  pattern: RegExp;
  reply: string;
  portalLinks: VoidPortalLink[];
}

const DIRECT_INTENT_RULES: readonly DirectIntentRule[] = [
  {
    pattern: /\b(register[\s\w]{0,10}business|legal[\s\w]{0,10}checklist|tax[\s\w]{0,10}reserve|vat[\s\w]{0,10}threshold|bir[\s\w]{0,8}number|ein[\s\w]{0,8}number|llc[\s\w]{0,8}setup)\b/i,
    reply: "Opening your Jurisdiction Business Registration Checklist & Monthly Tax Reserve calculator.",
    portalLinks: [{ label: "Open Legal & Tax Engine", href: "/app/business-ops?tab=legal", tone: "teal" }],
  },
  {
    pattern: /\b(reorder[\s\w]{0,10}point|wilson[\s\w]{0,6}eoq|stockout|sku[\s\w]{0,10}margin|inventory[\s\w]{0,10}optimizer|low[\s\w]{0,8}stock)\b/i,
    reply: "Opening your Inventory EOQ, Reorder Point & Exact-Cent Gross Margin Optimizer.",
    portalLinks: [{ label: "Open Inventory EOQ & Margins", href: "/app/business-ops?tab=inventory", tone: "amber" }],
  },
  {
    pattern: /\b(triage[\s\w]{0,10}inbox|omnichannel[\s\w]{0,10}inbox|unified[\s\w]{0,10}inbox|sla[\s\w]{0,8}queue|reply to leads)\b/i,
    reply: "Opening your SLA-Prioritized Omnichannel Inbox Triage Queue so you answer hot leads first.",
    portalLinks: [{ label: "Open Omnichannel Inbox", href: "/app/business-ops?tab=inbox", tone: "teal" }],
  },
  {
    pattern: /\b(business[\s\w]{0,10}readiness|launch[\s\w]{0,10}(?:score|checklist|os)|business[\s\w]{0,10}scoreboard|what should i do next)\b/i,
    reply: "Opening your live 0–100% Business Launch Scoreboard so you see every active pillar and your exact next tap.",
    portalLinks: [{ label: "Open 0-100% Launch Scoreboard", href: "/app/launch-os?tab=readiness", tone: "amber" }],
  },
  {
    pattern: /\b(rfm|retention[\s\w]{0,12}autopilot|churn[\s\w]{0,10}risk)\b/i,
    reply: "Opening your live RFM Retention & Win-Back Autopilot to turn one-time buyers into VIP repeat clients.",
    portalLinks: [{ label: "Open RFM Retention & Win-Back", href: "/app/launch-os?tab=retention", tone: "teal" }],
  },
  {
    pattern: /\b(no[\s-]show|deposit[\s\w]{0,10}guard|booking[\s\w]{0,10}protection|field[\s\w]{0,8}ops)\b/i,
    reply: "Opening your Bookings No-Show Risk & Exact-Cent Deposit Guard.",
    portalLinks: [{ label: "Open Bookings Deposit Guard", href: "/app/launch-os?tab=field-ops", tone: "amber" }],
  },
  {
    pattern: /\b(snap[\s\w]{0,12}receipt|scan[\s\w]{0,12}receipt|bank[\s\w]{0,12}alert|match[\s\w]{0,12}deposit|cpa[\s\w]{0,12}export)\b/i,
    reply: "Opening 5-Second Phone Receipt Snap, Bank Alert Deposit Matcher & CPA CSV Export.",
    portalLinks: [{ label: "Open Phone Receipt & Bank Match", href: "/app/ceo-ops?tab=capture", tone: "amber" }],
  },
  {
    pattern: /\b(cash[\s\w]{0,10}runway|90[\s-]day[\s\w]{0,10}runway|runway[\s\w]{0,10}sim|cash[\s\w]{0,10}crunch)\b/i,
    reply: "Opening your live 90-Day Cashflow Runway Digital Twin powered by your Postgres numbers.",
    portalLinks: [{ label: "Open 90-Day Cash Runway", href: "/app/ceo-ops?tab=runway", tone: "teal" }],
  },
  {
    pattern: /\b(saas[\s\w]{0,12}saving|cancel[\s\w]{0,16}(?:old[\s\w]{0,8})?(?:saas|apps|bills|subscriptions)|replace[\s\w]{0,12}saas|old[\s\w]{0,10}saas)\b/i,
    reply: "Opening your SaaS Bill Eliminator so you can see exactly which monthly subscriptions KEYFLOWOS replaces.",
    portalLinks: [{ label: "Open SaaS Bill Eliminator", href: "/app/ceo-ops?tab=savings", tone: "amber" }],
  },
];

export function matchDirectBusinessIntent(
  input: string,
  activeDraft: VoidDraftCard | null,
  elapsed: () => number,
): VoidEngineResult | null {
  const normalizedGreeting = input
    .trim()
    .replace(/[!?.]+$/g, "")
    .replace(/\s+/g, " ");
  if (
    /^(?:hi|hey|hello|yo|sup|heya|hiya|howdy|good\s+(?:morning|afternoon|evening)|what'?s\s+up|whats\s+up|wassup|wazzup|how\s+are\s+you(?:\s+doing)?|how'?s\s+it\s+going|hows\s+it\s+going|are\s+you\s+(?:there|online|up)|what\s+can\s+you\s+do|help)(?:\s+key)?$/i.test(
      normalizedGreeting,
    )
  ) {
    return {
      handledBy: "tier-0-code",
      latencyMs: elapsed(),
      reply:
        "I’m online and connected to your KEYFLOWOS workspace. Ask for live numbers ('how many contacts', 'how's my money?'), draft an invoice ('invoice Marcus $3,400'), or tap a workspace below.",
      portalLinks: [
        { label: "Open Today", href: "/app/command-center", tone: "amber" },
        { label: "Start Brand & Socials", href: "/app/brand-setup", tone: "teal" },
        { label: "Open Money Hub", href: "/app/money", tone: "amber" },
      ],
      nextDraft: activeDraft,
      draftMutated: false,
      shouldPushUndo: false,
      shouldUndo: false,
    };
  }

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

  for (const rule of DIRECT_INTENT_RULES) {
    if (rule.pattern.test(input)) {
      return {
        handledBy: "tier-0-code",
        latencyMs: elapsed(),
        reply: rule.reply,
        portalLinks: rule.portalLinks,
        nextDraft: activeDraft,
        draftMutated: false,
        shouldPushUndo: false,
        shouldUndo: false,
      };
    }
  }

  return null;
}

export function matchExplicitRouteNavigation(
  input: string,
  activeDraft: VoidDraftCard | null,
  elapsed: () => number,
  isDataQuestion: boolean,
): VoidEngineResult | null {
  const isNavCommand =
    /^(open|go to|take me|show me|navigate|launch|switch to|jump to|view)\b/i.test(input) ||
    input.split(/\s+/).length <= 2;

  if (!isNavCommand || isDataQuestion) return null;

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

  if (matchedRoutes.length === 0) return null;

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
