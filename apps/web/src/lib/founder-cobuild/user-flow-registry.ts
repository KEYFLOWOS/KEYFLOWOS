/**
 * KEY Omnipresent Co-Builder & End-to-End Real User Flow Registry.
 *
 * Pure deterministic engine (`D-388` zero-hardcode):
 *  - Maps all 7 End-to-End Real User Flows (28 concrete screens/checkpoints)
 *    so the Founder can systematically test & polish every real user journey.
 *  - Maps any live browser pathname to its Next.js App Router source file.
 *  - Parses instant <50ms Live CSS Visual Tweaks & builds structured multi-LLM
 *    refinement packets for Local Qwen/Llama ($0), Antigravity, Claude, and GPT.
 */

export type FlowStepStatus = "untested" | "passed" | "polish" | "broken";

export type RefinementBrain = "qwen-local" | "llama-local" | "live-css" | "antigravity" | "claude-gpt";

export interface UserFlowStep {
  id: string;
  label: string;
  href: string;
  verifyHint: string;
}

export interface UserFlowDefinition {
  id: string;
  number: number;
  title: string;
  goal: string;
  steps: readonly UserFlowStep[];
}

export interface ObservedElementSnapshot {
  tag: string;
  text: string;
  selector: string;
  width: number;
  height: number;
  fontSize?: string;
  backgroundColor?: string;
  color?: string;
}

export interface CoBuildObservation {
  pathname: string;
  sourceFile: string;
  viewportWidth: number;
  viewportHeight: number;
  horizontalOverflowPx: number;
  consoleErrors: string[];
  selectedElement?: ObservedElementSnapshot | null;
}

export interface FlowRefinementPacket {
  id: string;
  createdAt: string;
  brain: RefinementBrain;
  prompt: string;
  flowId?: string | null;
  stepId?: string | null;
  observation: CoBuildObservation;
  aiResponse?: string;
  modelUsed?: string;
  costUsd?: number;
  cssPatch?: Record<string, string>;
  handoffMarkdown?: string;
}

export const END_TO_END_USER_FLOWS: readonly UserFlowDefinition[] = [
  {
    id: "flow-1-acquisition-auth",
    number: 1,
    title: "Discovery → Auth → Onboarding",
    goal: "First impression, frictionless account creation, magic link / OAuth, and onboarding completion.",
    steps: [
      { id: "f1-home", label: "Flagship Homepage", href: "/", verifyHint: "Obsidian Void x Aurora hero, 3D KEY orb, KEYFLOWOS all caps, 0 overflow" },
      { id: "f1-signup", label: "Create Account", href: "/auth/signup", verifyHint: "2-step signup, password rules, clean mobile keyboard fit" },
      { id: "f1-login", label: "Sign In & Magic Link", href: "/auth/login", verifyHint: "Password, Magic Link, Google OAuth, zero dev banners" },
      { id: "f1-onboard", label: "Genesis Onboarding", href: "/app/onboarding", verifyHint: "Idea extraction -> template -> configure -> redirect to workspace" },
    ],
  },
  {
    id: "flow-2-zero-to-live-launch",
    number: 2,
    title: "Zero-to-Live Brand, Site, SEO & Campaigns",
    goal: "Any new business gets logo, brand palette, website/store (or plugs in existing site), SEO, socials & first campaign.",
    steps: [
      { id: "f2-launch", label: "KEY Launch Studio", href: "/app/key/void", verifyHint: "Say 'launch my business' -> 5 steps -> SVG mark -> Build or Plug-In -> Save" },
      { id: "f2-presence", label: "Site & Presence Studio", href: "/app/presence", verifyHint: "Brand colors, tagline, pages, live preview" },
      { id: "f2-store", label: "Online Storefront", href: "/app/store", verifyHint: "Products, pricing, checkout link, mobile layout" },
      { id: "f2-marketing", label: "Marketing & Campaigns", href: "/app/marketing", verifyHint: "Campaign builder, social channels, outbound content" },
    ],
  },
  {
    id: "flow-3-crm-to-cash",
    number: 3,
    title: "Lead → Contact → Quote → Invoice → Paid",
    goal: "Full revenue loop from customer capture to cash collected & WhatsApp receipt.",
    steps: [
      { id: "f3-contacts", label: "Customers & CRM", href: "/app/crm/contacts", verifyHint: "Add/find contact, clean list density, quick Invoice/WhatsApp" },
      { id: "f3-quotes", label: "Commerce & Quotes", href: "/app/commerce", verifyHint: "Create quote, convert to invoice cleanly" },
      { id: "f3-invoices", label: "Invoices & Payment", href: "/app/commerce/invoices", verifyHint: "Create invoice, record payment, send WhatsApp reminder" },
      { id: "f3-money", label: "Money Hub", href: "/app/money", verifyHint: "Collected vs unpaid totals match real Postgres data" },
    ],
  },
  {
    id: "flow-4-bookings-calendar",
    number: 4,
    title: "Bookings → Schedule → Fulfillment",
    goal: "Service scheduling, calendar conflict clarity, and client follow-through.",
    steps: [
      { id: "f4-bookings", label: "Bookings Dashboard", href: "/app/bookings", verifyHint: "Upcoming appointments, clean mobile cards, status actions" },
      { id: "f4-calendar", label: "Calendar & Schedule", href: "/app/calendar", verifyHint: "Day/week view readability, New Event sheet timezone" },
      { id: "f4-products", label: "Services & Catalog", href: "/app/commerce/products", verifyHint: "Add service/product with price & duration" },
      { id: "f4-today", label: "Today Command Center", href: "/app/command-center", verifyHint: "Daily priorities, instant jump back to KEY" },
    ],
  },
  {
    id: "flow-5-finance-expenses",
    number: 5,
    title: "Expenses → Finance → Accounting & Reports",
    goal: "Full business financial control, budgeting, expenses, reconciliation, and P&L truth.",
    steps: [
      { id: "f5-expenses", label: "Expenses & Receipts", href: "/app/expenses", verifyHint: "Log expense fast, category totals accurate" },
      { id: "f5-finance", label: "Finance & Ledger", href: "/app/finance", verifyHint: "Revenue/expense pulse, clean obsidian surfaces" },
      { id: "f5-budget", label: "Budgeting & Cashflow", href: "/app/budgeting", verifyHint: "Budgets vs actuals clarity" },
      { id: "f5-reports", label: "Reports & Analytics", href: "/app/reports", verifyHint: "Exportable summaries, readable numbers on phone" },
    ],
  },
  {
    id: "flow-6-key-voice-brain",
    number: 6,
    title: "KEY Voice, Barge-In, Micro-Apps & Memory",
    goal: "Voice-first conversational OS with 60fps 3D orb, live micro-apps, history, and zero lost chats.",
    steps: [
      { id: "f6-void", label: "KEY Center (/app/key/void)", href: "/app/key/void", verifyHint: "Ask 'how's my money?' & 'show contacts' -> inline micro-apps + 145ms Ollama" },
      { id: "f6-voice", label: "Voice & Barge-In", href: "/key-void", verifyHint: "Single stitched voice turn, 5-bar equalizer, interrupt mid-reply" },
      { id: "f6-chat", label: "KEY Full Chat", href: "/app/key/chat", verifyHint: "Mode tabs, markdown links navigate cleanly, history survives reload" },
      { id: "f6-genome", label: "Business Genome Hub", href: "/app/genome", verifyHint: "3D DNA constellation, integrity ring, recommendations" },
    ],
  },
  {
    id: "flow-7-founder-admin-chamber",
    number: 7,
    title: "Founder Admin, 3D Studio & Code Chamber",
    goal: "Private SUPER_ADMIN command plane, 3D KEY wardrobe, and self-aware codebase chamber.",
    steps: [
      { id: "f7-admin-login", label: "Separate Admin Sign-In", href: "/admin/login", verifyHint: "Isolated SUPER_ADMIN sign-in (D-290)" },
      { id: "f7-admin", label: "Owner Admin Console", href: "/admin", verifyHint: "System metrics, zero user leakage" },
      { id: "f7-chamber", label: "Founder Code Chamber", href: "/founder-chamber", verifyHint: "3D codebase graph, live file X-ray, DNA & heal" },
      { id: "f7-studio", label: "3D KEY Wardrobe Studio", href: "/key-studio", verifyHint: "Admin-gated 3D KEY customization & presets" },
    ],
  },
];

const STATIC_ROUTE_TO_FILE: Readonly<Record<string, string>> = {
  "/": "apps/web/src/app/page.tsx",
  "/key-void": "apps/web/src/app/key-void/page.tsx",
  "/key-studio": "apps/web/src/app/key-studio/page.tsx",
  "/founder-chamber": "apps/web/src/app/founder-chamber/page.tsx",
  "/auth/login": "apps/web/src/app/auth/login/page.tsx",
  "/auth/signup": "apps/web/src/app/auth/signup/page.tsx",
  "/admin": "apps/web/src/app/admin/page.tsx",
  "/admin/login": "apps/web/src/app/admin/login/page.tsx",
  "/app": "apps/web/src/app/app/page.tsx",
};

/**
 * Deterministically maps any live KEYFLOWOS pathname to its Next.js App Router source file.
 */
export function resolveRouteSourceFile(pathname: string): string {
  const clean = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  if (STATIC_ROUTE_TO_FILE[clean]) return STATIC_ROUTE_TO_FILE[clean];
  if (/^\/app\/crm\/contacts\/.+/.test(clean)) {
    return "apps/web/src/app/app/crm/contacts/[contactId]/page.tsx";
  }
  if (/^\/app\/commerce\/invoices\/.+/.test(clean) && clean !== "/app/commerce/invoices/new") {
    return "apps/web/src/app/app/commerce/invoices/[id]/page.tsx";
  }
  if (/^\/book\/.+/.test(clean)) {
    return "apps/web/src/app/book/[slug]/page.tsx";
  }
  return `apps/web/src/app${clean}/page.tsx`;
}

export function computeFlowProgress(
  statuses: Record<string, FlowStepStatus>,
): { total: number; passed: number; polish: number; broken: number; untested: number; percent: number } {
  let total = 0;
  let passed = 0;
  let polish = 0;
  let broken = 0;
  for (const flow of END_TO_END_USER_FLOWS) {
    for (const step of flow.steps) {
      total += 1;
      const st = statuses[step.id] ?? "untested";
      if (st === "passed") passed += 1;
      else if (st === "polish") polish += 1;
      else if (st === "broken") broken += 1;
    }
  }
  const untested = total - passed - polish - broken;
  const percent = total > 0 ? Math.round((passed / total) * 100) : 0;
  return { total, passed, polish, broken, untested, percent };
}

export interface LiveCssTweakResult {
  summary: string;
  cssVars: Record<string, string>;
  reset?: boolean;
}

/**
 * Instant <50ms deterministic live visual tuning parser (zero rebuild, $0.00).
 */
export function parseLiveCssTweak(utterance: string): LiveCssTweakResult | null {
  const q = utterance.toLowerCase();
  if (/\b(reset|default)\b.*\b(style|theme|css|tweak|visual|look)\b/.test(q) || q.trim() === "reset") {
    return { summary: "Reset live visual overrides back to canonical Obsidian Void × Aurora tokens.", cssVars: {}, reset: true };
  }
  const cssVars: Record<string, string> = {};
  const notes: string[] = [];

  if (/\b(darker|deeper void|pure black|pitch black)\b/.test(q)) {
    cssVars["--kf-background"] = "0 0% 0%";
    cssVars["--kf-card"] = "225 24% 2.5%";
    cssVars["--kf-surface"] = "225 24% 2.5%";
    notes.push("deeper Obsidian Void card surfaces");
  }
  if (/\b(more teal|teal glow|aurora|cyan)\b/.test(q)) {
    cssVars["--kf-accent2"] = "173 88% 46%";
    cssVars["--kf-glow"] = "173 88% 46% / 0.28";
    notes.push("boosted Sovereign Teal aurora glow");
  }
  if (/\b(more orange|warmer|solar|amber)\b/.test(q)) {
    cssVars["--kf-accent1"] = "24 98% 55%";
    cssVars["--kf-glow"] = "24 98% 55% / 0.28";
    notes.push("boosted Solar Amber accent energy");
  }
  if (/\b(higher contrast|brighter text|crisper text)\b/.test(q)) {
    cssVars["--kf-foreground"] = "0 0% 100%";
    cssVars["--kf-muted-foreground"] = "220 10% 74%";
    notes.push("increased text contrast");
  }

  if (notes.length === 0) return null;
  return { summary: `Applied live visual tuning (${notes.join(", ")}) in <50ms.`, cssVars };
}

/**
 * Builds a structured, file-pinned Refinement Packet ready for Antigravity,
 * Claude Code, Codex, GPT, or Local Qwen-Coder.
 */
export function buildRefinementHandoffPrompt(input: {
  prompt: string;
  brain: RefinementBrain;
  observation: CoBuildObservation;
  flowLabel?: string;
  stepLabel?: string;
  tasteRules?: readonly string[];
}): string {
  const { observation } = input;
  const lines = [
    `## KEYFLOWOS Founder Co-Build Refinement Packet`,
    `- **Target Brain:** \`${input.brain}\``,
    `- **Live Route:** \`${observation.pathname}\``,
    `- **Mapped Source File:** \`${observation.sourceFile}\``,
    `- **Viewport:** \`${observation.viewportWidth}x${observation.viewportHeight}\` (horizontal overflow: \`${observation.horizontalOverflowPx}px\`)`,
  ];
  if (input.flowLabel || input.stepLabel) {
    lines.push(`- **User Flow Checkpoint:** ${input.flowLabel ?? ""} → ${input.stepLabel ?? ""}`);
  }
  if (observation.selectedElement) {
    const el = observation.selectedElement;
    lines.push(
      `- **Tapped Element:** \`<${el.tag}>\` (\`${el.selector}\`, ${el.width}×${el.height}px) — "${el.text.slice(0, 120)}"`,
    );
  }
  if (observation.consoleErrors.length > 0) {
    lines.push(`- **Observed Runtime Errors:** ${observation.consoleErrors.slice(0, 3).join(" | ")}`);
  }
  if (input.tasteRules && input.tasteRules.length > 0) {
    lines.push(`- **Founder Taste Memory:** ${input.tasteRules.slice(0, 6).join(" · ")}`);
  }
  lines.push("", `### Founder Refinement Request`, input.prompt.trim());
  lines.push(
    "",
    `### Acceptance Rules`,
    `- Preserve Obsidian Void × Sovereign Aurora design tokens, WCAG AA contrast, 0px horizontal overflow, and \`D-388\` zero-hardcoding.`,
    `- Verify with \`eslint --max-warnings=0\`, \`tsc --noEmit\`, and live browser inspection on mobile + desktop.`,
  );
  return lines.join("\n");
}
