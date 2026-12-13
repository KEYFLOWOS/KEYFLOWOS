/**
 * Deterministic Genome Mobile Morph configuration across 12 SMB archetypes.
 *
 * Maps a business's archetype or industry string to:
 *  - industry-native nouns (workUnit, customer, inventory, team, primaryActionLabel)
 *  - mobile bottom-bar hub label morphs (layered cleanly over NAV-A1's permission-gated hubs)
 *  - 5-tab mobile routes & 3 recommended quick actions — EVERY route strictly outside V1_HIDDEN_MODULES.
 *
 * Zero schema changes: reads existing `business.archetype` / `business.industry` and stays
 * purely additive when no archetype matches.
 */

export type GenomeArchetypeId =
  | "salon"
  | "fitness"
  | "photography"
  | "consulting"
  | "food"
  | "retail"
  | "trades"
  | "cleaning"
  | "events"
  | "bookkeeping"
  | "pet_care"
  | "childcare";

export type GenomeMobileHubId =
  | "today"
  | "customers"
  | "sales"
  | "schedule"
  | "money"
  | "store"
  | "settings";

export interface GenomeVocabulary {
  readonly workUnit: string;
  readonly customer: string;
  readonly inventory: string;
  readonly team: string;
  readonly primaryActionLabel: string;
}

export interface GenomeMobileTab {
  readonly slot: "today" | "primary" | "capture" | "secondary" | "more";
  readonly label: string;
  readonly href: string;
}

export interface GenomeQuickAction {
  readonly id: string;
  readonly label: string;
  readonly href: string;
}

export interface GenomeMobileMorph {
  readonly id: GenomeArchetypeId;
  readonly label: string;
  readonly sells: "services" | "products" | "both";
  readonly keywords: readonly string[];
  readonly nouns: GenomeVocabulary;
  readonly hubLabelOverrides: Partial<Record<GenomeMobileHubId, string>>;
  readonly mobileTabs: readonly [
    GenomeMobileTab,
    GenomeMobileTab,
    GenomeMobileTab,
    GenomeMobileTab,
    GenomeMobileTab,
  ];
  readonly recommendedQuickActions: readonly GenomeQuickAction[];
}

export const GENOME_ARCHETYPE_IDS: readonly GenomeArchetypeId[] = [
  "salon",
  "fitness",
  "photography",
  "consulting",
  "food",
  "retail",
  "trades",
  "cleaning",
  "events",
  "bookkeeping",
  "pet_care",
  "childcare",
] as const;

export const GENOME_MOBILE_MORPHS: readonly GenomeMobileMorph[] = [
  {
    id: "salon",
    label: "Salon & Beauty",
    sells: "services",
    keywords: ["salon", "beauty", "hair", "nails", "spa", "barber", "braids", "makeup", "lashes", "wax", "esthetics"],
    nouns: {
      workUnit: "Appointment",
      customer: "Client",
      inventory: "Supplies",
      team: "Stylists",
      primaryActionLabel: "Book Chair",
    },
    hubLabelOverrides: { schedule: "Chair", customers: "Clients" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Chair", href: "/app/bookings" },
      { slot: "capture", label: "Book", href: "/app/bookings" },
      { slot: "secondary", label: "Clients", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "book-chair", label: "Book Appointment", href: "/app/bookings" },
      { id: "quick-checkout", label: "Checkout Sale", href: "/app/commerce/quick-sale" },
      { id: "add-client", label: "New Client", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "fitness",
    label: "Fitness & Wellness",
    sells: "services",
    keywords: ["fitness", "gym", "yoga", "personal trainer", "crossfit", "pilates", "wellness", "workout", "training", "massage"],
    nouns: {
      workUnit: "Session",
      customer: "Member",
      inventory: "Passes",
      team: "Coaches",
      primaryActionLabel: "Book Session",
    },
    hubLabelOverrides: { schedule: "Classes", customers: "Members" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Classes", href: "/app/bookings" },
      { slot: "capture", label: "Check-In", href: "/app/commerce/quick-sale" },
      { slot: "secondary", label: "Members", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "book-session", label: "Schedule Session", href: "/app/bookings" },
      { id: "sell-pack", label: "Sell Pass / Pack", href: "/app/commerce/quick-sale" },
      { id: "add-member", label: "New Member", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "photography",
    label: "Photography & Media",
    sells: "services",
    keywords: ["photo", "photography", "video", "videography", "media", "wedding photo", "portrait", "drone", "studio"],
    nouns: {
      workUnit: "Shoot",
      customer: "Client",
      inventory: "Packages",
      team: "Crew",
      primaryActionLabel: "Book Shoot",
    },
    hubLabelOverrides: { schedule: "Shoots", customers: "Clients", sales: "Quotes" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Shoots", href: "/app/bookings" },
      { slot: "capture", label: "Invoice", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Clients", href: "/app/crm/contacts" },
      { slot: "more", label: "Store", href: "/app/store" },
    ],
    recommendedQuickActions: [
      { id: "book-shoot", label: "Book Shoot", href: "/app/bookings" },
      { id: "send-deposit", label: "Send Deposit Invoice", href: "/app/commerce/invoices" },
      { id: "add-client", label: "Add Client", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "consulting",
    label: "Consulting & Advisory",
    sells: "services",
    keywords: ["consult", "consulting", "coach", "advisor", "freelance", "agency", "marketing", "legal", "design", "strategy"],
    nouns: {
      workUnit: "Engagement",
      customer: "Client",
      inventory: "Retainers",
      team: "Advisors",
      primaryActionLabel: "Send Invoice",
    },
    hubLabelOverrides: { schedule: "Calls", customers: "Clients", sales: "Billing" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Calls", href: "/app/bookings" },
      { slot: "capture", label: "Invoice", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Clients", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "send-invoice", label: "Send Invoice", href: "/app/commerce/invoices" },
      { id: "book-call", label: "Book Discovery Call", href: "/app/bookings" },
      { id: "add-lead", label: "Add Lead", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "food",
    label: "Food & Beverage",
    sells: "products",
    keywords: ["food", "restaurant", "catering", "bakery", "bar", "cafe", "kitchen", "doubles", "roti", "meal prep", "chef"],
    nouns: {
      workUnit: "Order",
      customer: "Guest",
      inventory: "Menu",
      team: "Kitchen",
      primaryActionLabel: "Ring Sale",
    },
    hubLabelOverrides: { sales: "Orders", customers: "Regulars", store: "Menu" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Orders", href: "/app/commerce" },
      { slot: "capture", label: "Ring Sale", href: "/app/commerce/quick-sale" },
      { slot: "secondary", label: "Regulars", href: "/app/crm/contacts" },
      { slot: "more", label: "Expenses", href: "/app/expenses" },
    ],
    recommendedQuickActions: [
      { id: "ring-order", label: "Quick Order Sale", href: "/app/commerce/quick-sale" },
      { id: "log-supplies", label: "Log Ingredients Expense", href: "/app/expenses" },
      { id: "catering-invoice", label: "Catering Invoice", href: "/app/commerce/invoices" },
    ],
  },
  {
    id: "retail",
    label: "Retail & E-commerce",
    sells: "products",
    keywords: ["retail", "shop", "store", "ecommerce", "sell", "product", "clothing", "jewelry", "craft", "handmade", "boutique"],
    nouns: {
      workUnit: "Order",
      customer: "Shopper",
      inventory: "Catalog",
      team: "Associates",
      primaryActionLabel: "Quick Sale",
    },
    hubLabelOverrides: { sales: "Sales", customers: "Shoppers", store: "Shop" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Sales", href: "/app/commerce" },
      { slot: "capture", label: "Quick Sale", href: "/app/commerce/quick-sale" },
      { slot: "secondary", label: "Shoppers", href: "/app/crm/contacts" },
      { slot: "more", label: "Shop", href: "/app/store" },
    ],
    recommendedQuickActions: [
      { id: "pos-sale", label: "Quick Sale", href: "/app/commerce/quick-sale" },
      { id: "add-shopper", label: "Save Shopper", href: "/app/crm/contacts?new=1" },
      { id: "log-stock-expense", label: "Log Stock Receipt", href: "/app/expenses" },
    ],
  },
  {
    id: "trades",
    label: "Home Trades & Field Service",
    sells: "both",
    keywords: [
      "trade", "trades", "electrician", "plumber", "plumbing", "hvac", "ac repair", "handyman",
      "carpenter", "mechanic", "auto repair", "contractor", "roofing", "welder", "technician", "field service",
    ],
    nouns: {
      workUnit: "Job",
      customer: "Homeowner",
      inventory: "Parts",
      team: "Crew",
      primaryActionLabel: "New Job",
    },
    hubLabelOverrides: { schedule: "Jobs", sales: "Quotes", customers: "Clients" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Jobs", href: "/app/bookings" },
      { slot: "capture", label: "Invoice", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Quotes", href: "/app/commerce" },
      { slot: "more", label: "Expenses", href: "/app/expenses" },
    ],
    recommendedQuickActions: [
      { id: "schedule-job", label: "Schedule Site Job", href: "/app/bookings" },
      { id: "send-job-invoice", label: "Send Job Invoice", href: "/app/commerce/invoices" },
      { id: "scan-parts", label: "Log Parts Receipt", href: "/app/expenses" },
    ],
  },
  {
    id: "cleaning",
    label: "Cleaning & Property Maintenance",
    sells: "services",
    keywords: [
      "cleaning", "cleaner", "maid", "janitorial", "landscaping", "lawn", "pool", "pressure wash",
      "pest control", "maintenance", "property care", "housekeeping",
    ],
    nouns: {
      workUnit: "Visit",
      customer: "Property",
      inventory: "Supplies",
      team: "Crew",
      primaryActionLabel: "Book Visit",
    },
    hubLabelOverrides: { schedule: "Visits", customers: "Properties" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Visits", href: "/app/bookings" },
      { slot: "capture", label: "Book", href: "/app/bookings" },
      { slot: "secondary", label: "Properties", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "book-visit", label: "Book Cleaning Visit", href: "/app/bookings" },
      { id: "bill-property", label: "Send Visit Invoice", href: "/app/commerce/invoices" },
      { id: "log-supplies", label: "Log Supplies Expense", href: "/app/expenses" },
    ],
  },
  {
    id: "events",
    label: "Events, DJs & Rentals",
    sells: "both",
    keywords: [
      "event", "events", "wedding planner", "dj", "sound", "decor", "party rental", "tent",
      "venue", "florist", "mc", "entertainment", "balloon",
    ],
    nouns: {
      workUnit: "Event",
      customer: "Host",
      inventory: "Gear",
      team: "Crew",
      primaryActionLabel: "Book Event",
    },
    hubLabelOverrides: { schedule: "Events", sales: "Deposits", customers: "Hosts" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Events", href: "/app/bookings" },
      { slot: "capture", label: "Deposit", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Hosts", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "book-event", label: "Reserve Event Date", href: "/app/bookings" },
      { id: "send-deposit", label: "Collect Deposit", href: "/app/commerce/invoices" },
      { id: "add-host", label: "Add Event Host", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "bookkeeping",
    label: "Bookkeeping, Tax & Admin",
    sells: "services",
    keywords: [
      "bookkeeping", "bookkeeper", "tax", "accounting", "accountant", "payroll service",
      "notary", "virtual assistant", "admin", "audit", "cpa", "compliance",
    ],
    nouns: {
      workUnit: "Filing",
      customer: "Client",
      inventory: "Packages",
      team: "Associates",
      primaryActionLabel: "Send Retainer",
    },
    hubLabelOverrides: { schedule: "Reviews", customers: "Clients", sales: "Billing" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Reviews", href: "/app/bookings" },
      { slot: "capture", label: "Invoice", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Clients", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "bill-retainer", label: "Bill Monthly Retainer", href: "/app/commerce/invoices" },
      { id: "book-review", label: "Book Tax Review", href: "/app/bookings" },
      { id: "add-client", label: "Onboard Client", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "pet_care",
    label: "Pet Grooming & Care",
    sells: "services",
    keywords: [
      "pet", "dog", "cat", "grooming", "groomer", "pet sitting", "dog walking", "kennel",
      "boarding", "vet", "animal", "canine",
    ],
    nouns: {
      workUnit: "Booking",
      customer: "Pet Parent",
      inventory: "Treats",
      team: "Groomers",
      primaryActionLabel: "Book Groom",
    },
    hubLabelOverrides: { schedule: "Grooms", customers: "Pet Parents" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Grooms", href: "/app/bookings" },
      { slot: "capture", label: "Book", href: "/app/bookings" },
      { slot: "secondary", label: "Pet Parents", href: "/app/crm/contacts" },
      { slot: "more", label: "Sales", href: "/app/commerce/quick-sale" },
    ],
    recommendedQuickActions: [
      { id: "book-groom", label: "Book Groom / Stay", href: "/app/bookings" },
      { id: "checkout-pet", label: "Quick Checkout", href: "/app/commerce/quick-sale" },
      { id: "add-pet-parent", label: "New Pet Parent", href: "/app/crm/contacts?new=1" },
    ],
  },
  {
    id: "childcare",
    label: "Tutoring, Lessons & Childcare",
    sells: "services",
    keywords: [
      "tutor", "tutoring", "daycare", "childcare", "preschool", "lessons", "music teacher",
      "swim", "academy", "after school", "driving school", "education",
    ],
    nouns: {
      workUnit: "Lesson",
      customer: "Family",
      inventory: "Term Packs",
      team: "Instructors",
      primaryActionLabel: "Book Lesson",
    },
    hubLabelOverrides: { schedule: "Lessons", customers: "Families" },
    mobileTabs: [
      { slot: "today", label: "Today", href: "/app/command-center" },
      { slot: "primary", label: "Lessons", href: "/app/bookings" },
      { slot: "capture", label: "Invoice", href: "/app/commerce/invoices" },
      { slot: "secondary", label: "Families", href: "/app/crm/contacts" },
      { slot: "more", label: "Money", href: "/app/commerce" },
    ],
    recommendedQuickActions: [
      { id: "book-lesson", label: "Schedule Lesson", href: "/app/bookings" },
      { id: "bill-term", label: "Send Term Invoice", href: "/app/commerce/invoices" },
      { id: "add-family", label: "Add Family", href: "/app/crm/contacts?new=1" },
    ],
  },
] as const;

const MORPH_BY_ID: Readonly<Record<GenomeArchetypeId, GenomeMobileMorph>> = GENOME_MOBILE_MORPHS.reduce(
  (acc, morph) => {
    acc[morph.id] = morph;
    return acc;
  },
  {} as Record<GenomeArchetypeId, GenomeMobileMorph>,
);

/**
 * Deterministic resolver from a business archetype id or free-text industry string
 * to one of the 12 GenomeMobileMorph configs. Returns null when input is empty or unmatched
 * so callers can preserve default universal D-151 labels cleanly.
 */
export function resolveGenomeMobileMorph(
  industryOrArchetype?: string | null,
): GenomeMobileMorph | null {
  if (!industryOrArchetype) return null;
  const normalized = industryOrArchetype.trim().toLowerCase();
  if (!normalized) return null;

  const exactId = normalized.replace(/[\s-]+/g, "_") as GenomeArchetypeId;
  if (exactId in MORPH_BY_ID) {
    return MORPH_BY_ID[exactId];
  }

  let best: GenomeMobileMorph | null = null;
  let bestScore = 0;

  for (const morph of GENOME_MOBILE_MORPHS) {
    const score = morph.keywords.reduce((sum, kw) => {
      if (normalized.includes(kw)) return sum + 1 + kw.split(/\s+/).length * 0.1;
      return sum;
    }, 0);
    if (score > bestScore) {
      bestScore = score;
      best = morph;
    }
  }

  return best;
}

/**
 * Resolves a hub's display label for the phone bottom bar: returns the archetype's
 * industry-native label when a business archetype/industry matches, or `fallbackLabel`
 * when unset/unmatched.
 */
export function morphHubLabel(
  hubId: GenomeMobileHubId,
  fallbackLabel: string,
  industryOrArchetype?: string | null,
): string {
  const morph = resolveGenomeMobileMorph(industryOrArchetype);
  if (!morph) return fallbackLabel;
  return morph.hubLabelOverrides[hubId] ?? fallbackLabel;
}
