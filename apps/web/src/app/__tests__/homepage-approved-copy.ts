/**
 * P238 R6: the homepage's approved copy. Every string the page shows or says, and every string of its head, is here;
 * homepage-true-only.test.tsx fails on any rendered string that is not, and on any entry here that is no longer
 * rendered, over http and https. The claim classes there run over this list too, as a second net.
 *
 * Approved means approved to ship, not checked as true. The entries marked "P279" are claims board row P279 is to check
 * against the product (the owner rules on any that is aspirational); they stay as they are until it does.
 *
 * Text is read as the tests read it: each shown text node (not script, style, noscript or template), NFKC, with format
 * characters removed and white space collapsed; empty nodes are left out. The order is the page's.
 */

/** Every shown text node over http, in order. Over https, HTTPS_ONLY_TEXT is shown as well, after "Local currency". */
export const APPROVED_TEXT: readonly string[] = [
  // header
  "KeyFlowOS", "Directory", "Pricing", "Log in", "Start Free",
  // hero (the typed word is read from APPROVED_HERO_WORDS)
  "AI-Powered Business Operating System", // P279
  "Run your business", "with",
  "KeyFlowOS is built to automate your daily operations. CRM, invoicing, bookings, marketing — managed by AI so you can focus on growth.", // P279 ("managed by AI")
  "Get Started Free", "View Demo",
  // stats and badge
  "6", "Core Engines", "TTD", "Local currency", "Caribbean-Native",
  // modules
  "Everything You Need", "Six engines. One platform.",
  "Every module works together seamlessly — from first contact to recurring revenue.", // P279
  "AI Command Center",
  "Voice-powered AI assistant that manages your daily operations, creates tasks, and answers questions about how your business is doing.", // P279 ("Voice-powered")
  "Smart CRM",
  "Full pipeline management with AI-powered lead scoring, engagement sequences, and automated follow-ups.", // P279
  "Commerce Engine",
  "Products, quotes, invoices, and recurring billing — all with automatic TTD formatting and Caribbean payment gateways.", // P279
  "Smart Bookings",
  "Online booking pages, automated confirmations, Google Calendar sync, and staff scheduling built in.", // P279
  "ProfitLens Analytics",
  "Revenue forecasts, expense tracking, cash flow projections, and actionable insights.", // P279
  "Marketing Hub",
  "Email campaigns, lead capture forms, WhatsApp integration, and audience segmentation.", // P279
  // how it works
  "How It Works", "Live in 3 steps",
  "From sign-up to your first automated workflow, in three steps.", // P279
  "01", "Create your account",
  "Create your workspace with email or Google. No credit card required.", // P279 (policy)
  "02", "Tell us about your business",
  "Our AI detects your industry and pre-configures everything automatically.", // P279
  "03", "Go live",
  "Start accepting bookings, sending invoices, and managing clients.", // R6: "— all automated" removed (autonomy class)
  // closing call to action
  "Ready to automate your business?",
  "Spend less of your day on operations and more on your customers.", // P279
  "Start Free — No Credit Card", // P279 (policy)
  "Free forever plan", // P279
  "No credit card", // P279 (policy)
  "Guided setup",
  // footer
  "KeyFlowOS", "Your business, in one place.", "Directory", "Pricing", "Log in", "Sign up",
];

/** Shown only when the page is served over https (P238: the scheme check). */
export const HTTPS_ONLY_TEXT: readonly string[] = ["SSL Encrypted"];

/** Every attribute value that is not markup (the tests' MARKUP_ATTRIBUTES), in order. The page has none. */
export const APPROVED_ATTRIBUTES: readonly string[] = [];

/** The hero's typed words (hero-words.ts), each typed from empty, in order. */
export const APPROVED_HERO_WORDS: readonly string[] = ["clarity", "confidence", "intelligence", "ease"];

/** Every string of the layout's metadata, in order (paths, sizes and types included: the list is exact). */
export const APPROVED_METADATA: readonly string[] = [
  "KEYFLOWOS",
  "The Operating System for Service Businesses - Manage bookings, payments, contacts, and automations",
  "/manifest.webmanifest", "black-translucent", "KEYFLOWOS",
  "/icons/icon-192x192.png", "192x192", "image/png", "/icons/icon-512x512.png", "512x512", "image/png",
  "/icons/icon-192x192.png", "192x192", "image/png",
];

/** Every string of the layout's viewport, in order. */
export const APPROVED_VIEWPORT: readonly string[] = ["#F97316", "device-width", "cover"];

/** Every string of the web app manifest, in order. */
export const APPROVED_MANIFEST: readonly string[] = [
  "/app", "KEYFLOWOS - Business AI Assistant", "KEYFLOWOS",
  "Your business AI assistant, with bookings, payments, contacts and daily operations in one place.",
  "/app", "/", "standalone", "en", "ltr", "#000000", "#F97316", "portrait-primary", "business", "productivity", "finance",
  "/icons/icon-72x72.png", "72x72", "image/png", "/icons/icon-96x96.png", "96x96", "image/png",
  "/icons/icon-128x128.png", "128x128", "image/png", "/icons/icon-144x144.png", "144x144", "image/png",
  "/icons/icon-152x152.png", "152x152", "image/png", "/icons/icon-192x192.png", "192x192", "image/png", "any",
  "/icons/icon-384x384.png", "384x384", "image/png", "/icons/icon-512x512.png", "512x512", "image/png", "any",
  "/icons/icon-maskable-512x512.png", "512x512", "image/png", "maskable",
];

/** The name, content and property of each of the layout's own <meta> tags, read from its source, in order. */
export const APPROVED_LAYOUT_META: readonly string[] = [
  "apple-mobile-web-app-capable", "yes", "apple-mobile-web-app-status-bar-style", "black-translucent",
  "mobile-web-app-capable", "yes",
];
