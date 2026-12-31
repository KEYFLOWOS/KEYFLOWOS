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

/**
 * Every shown text node over http, in order: R7 (review A of R6) reads `/` as it is served, the real RootLayout's body
 * around the page (the offline banner, whose text is in the DOM even online, and the providers' toaster and install
 * prompt). Over https, HTTPS_ONLY_TEXT is shown as well, after "Local currency".
 */
export const APPROVED_TEXT: readonly string[] = [
  // the layout's offline banner (hidden off screen while online; the offline sync it promises is the service worker's)
  // SWP-SHELL-MINOR: the offline banner is unmounted while online, so no offline copy renders on `/` when online.
  // header
  "KEYFLOWOS", "Directory", "Pricing", "Log in", "Start Free",
  // floating KEY Control Pill (approaches with KEY dialogue box after keyhole opens)
  "KEY Control",
  // hero (the typed word is read from APPROVED_HERO_WORDS)
  "AI-Powered Business Operating System", // P279
  "Run your business", "with",
  "KEYFLOWOS is built to automate your daily operations. CRM, invoicing, bookings, marketing — managed by AI so you can focus on growth.", // P279 ("managed by AI")
  "Get Started Free", "See pricing", // R7 (D-187): the old "View Demo" went to /app; it goes to /pricing, and says so
  // interactive KEY Command Console preview (deterministic walkthrough of shipped approval & workflow capabilities)
  "KEY Command Console", "Interactive preview", "Human-in-the-loop approvals", "Sound off",
  "Invoice follow-up", "Today's schedule", "Business Genome", "Cash flow view",
  "You ask KEY",
  "Draft a polite follow-up for unpaid TTD invoices and hold it for my approval.",
  "Commerce Engine", "Business Genome tone applied",
  "Prepared a reminder draft using your workspace currency (TTD) and saved client history. Nothing is sent until you approve.",
  "Queued for your approval",
  "Send invoice reminder draft via email or WhatsApp",
  "KEY drafts the work and waits for your confirmation before touching clients, invoices, or bookings.",
  "Try approval step",
  // stats and badge
  "6", "Core Engines", "TTD", "Local currency", "Caribbean-Native",
  // modules
  "Everything You Need", "Six engines. One platform.",
  "Every module works together seamlessly — from first contact to recurring revenue.", // P279
  "AI Assistant", // R7 (D-337): /app/command-center is "Today"; the assistant is what the card describes
  "Voice-powered AI assistant that manages your daily operations, creates tasks, and answers questions about how your business is doing.", // P279 ("Voice-powered")
  "Smart CRM",
  "Full pipeline management with AI-powered lead scoring, engagement sequences, and automated follow-ups.", // P279
  "Commerce Engine",
  "Products, quotes, invoices, and recurring billing — all with automatic TTD formatting and Caribbean payment gateways.", // P279
  "Smart Bookings",
  "Online booking pages, automated confirmations, Google Calendar sync, and staff scheduling built in.", // P279
  "Reports", // R7 (D-303): the area is called Reports in the app (nav-config); nothing is called ProfitLens
  "Profit and loss, revenue and collections, cash flow forecasts, expenses, and the balance sheet.", // R7: the Reports tabs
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
  "KEYFLOWOS", "Your business, in one place.", "Directory", "Pricing", "Log in", "Sign up",
];

/** Shown only when the page is served over https (P238: the scheme check). */
export const HTTPS_ONLY_TEXT: readonly string[] = ["SSL Encrypted"];

/** Every attribute value that is not markup (the tests' MARKUP_ATTRIBUTES), in order: the toaster's region name. */
export const APPROVED_ATTRIBUTES: readonly string[] = ["Notifications alt+T"];

/**
 * R7: the install prompt, as shown (the browser offered an install, and two seconds passed). R7 rewords it: "instant
 * access" and "a native app experience" were claims nothing measures, and "offline support" is not given (the service
 * worker caches the shell, but the business data comes from the API's own origin, which it skips: see the offline
 * claims test). The home screen, and opening in its own window (the manifest's display: standalone), are what it gives.
 */
export const APPROVED_PWA_TEXT: readonly string[] = [
  "Install KEYFLOWOS",
  "Add it to your home screen to open it in its own window, like an app.",
  "Home screen", "Install",
];
/** R7: the install prompt's attributes that are not markup (its icon's alt). */
export const APPROVED_PWA_ATTRIBUTES: readonly string[] = ["KEYFLOWOS"];

/** R7: app/loading.tsx, shown while `/` loads. */
export const APPROVED_LOADING_TEXT: readonly string[] = ["Loading KEYFLOWOS..."];

/**
 * R7: every file directly in src/app (the `/` route's own folder). A new wrapper (template.tsx), a route group, or a
 * social or icon image with alt text (opengraph-image.*, twitter-image.*, icon.*, apple-icon.*, *.alt.txt) fails until
 * it is rendered or read here and its copy approved. favicon.ico has no alt text; error.tsx, global-error.ts,
 * global-error.tsx and not-found.tsx are not shown on `/`; robots.ts, sitemap.ts and manifest.ts are machine files
 * (the manifest's strings are listed above).
 */
export const APPROVED_APP_ROOT_FILES: readonly string[] = [
  "error.tsx", "favicon.ico", "global-error.ts", "global-error.tsx", "globals.css", "hero-words.ts", "layout.tsx",
  "loading.tsx", "manifest.ts", "not-found.tsx", "page.tsx", "robots.ts", "sitemap.ts",
];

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
  "New Booking", "Book", "Open Bookings schedule and add an appointment", "/app/bookings", "/icons/icon-192x192.png", "192x192", "image/png",
  "Add Contact", "Contact", "Save a customer in 3 fields", "/app/crm/contacts?new=1", "/icons/icon-192x192.png", "192x192", "image/png",
  "Log Expense", "Expense", "Record a receipt or supplier cost", "/app/expenses", "/icons/icon-192x192.png", "192x192", "image/png",
  "Share & Match Slip", "Slip", "Parse a bank-transfer slip or WhatsApp message", "/app/share-intake", "/icons/icon-192x192.png", "192x192", "image/png",
  "/app/share-intake", "POST", "multipart/form-data", "title", "text", "url", "files",
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
  "application/pdf", "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/vcard",
  "audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm", "audio/aac",
  "text/plain",
  ".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif",
  ".pdf", ".csv", ".xlsx", ".ofx", ".qfx", ".mt940", ".sta", ".qif",
  ".vcf", ".mp3", ".m4a", ".ogg", ".opus", ".wav", ".webm", ".aac", ".txt",
];

/** The name, content and property of each of the layout's own <meta> tags, read from its source, in order. */
export const APPROVED_LAYOUT_META: readonly string[] = [
  "apple-mobile-web-app-capable", "yes", "apple-mobile-web-app-status-bar-style", "black-translucent",
  "mobile-web-app-capable", "yes",
];
