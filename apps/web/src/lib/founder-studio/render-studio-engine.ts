/**
 * KEY Sovereign 6-Mode Omnimodal Render Engine (FOUNDER-ONLY Capacity Plane).
 *
 * Strictly governed so ALL culminated creative & software-building capacity
 * defaults to `FOUNDER_ONLY` — regular tenants only ever receive explicitly
 * regulated slices via feature flags & entitlements.
 *
 * Supports seamless, instant (<20ms deterministic + $0 local Qwen/Llama +
 * multi-LLM) iteration across 6 mediums:
 *   1. 3D & Animation
 *   2. Images & Brand Visuals (SVG + PNG Canvas Export)
 *   3. Content & Campaigns
 *   4. UI Components
 *   5. Websites & Storefronts (live sandboxed HTML/CSS preview)
 *   6. Software & App Flows
 */

export type RenderModeId = "3d" | "image" | "content" | "ui" | "website" | "software";

export type CapabilityAccessTier = "FOUNDER_ONLY" | "ADMIN_BETA" | "REGULATED_TENANT";

export interface RenderModeSpec {
  id: RenderModeId;
  label: string;
  shortLabel: string;
  description: string;
  defaultAccess: CapabilityAccessTier;
  placeholder: string;
}

export const RENDER_MODES: readonly RenderModeSpec[] = [
  {
    id: "3d",
    label: "3D & Animation",
    shortLabel: "3D",
    description: "Real-time Three.js scenes, shaders, orbital physics & motion states",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. Exploded obsidian orb in teal listening pulse with fast orbital spin…",
  },
  {
    id: "image",
    label: "Images & Brand",
    shortLabel: "Images",
    description: "Vector logos, hero artwork, social posters & 1-tap PNG/SVG export",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. Minimalist luxury dark-mode launch poster for an AI studio…",
  },
  {
    id: "content",
    label: "Content & Copy",
    shortLabel: "Content",
    description: "Carousels, short-form scripts, ad hooks, emails & SEO copy",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. 5-slide launch carousel + 30s reel script for a new flagship offer…",
  },
  {
    id: "ui",
    label: "UI Components",
    shortLabel: "UI",
    description: "Interactive Obsidian Void cards, headers, KPI strips & checkout blocks",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. Sleek obsidian pricing card with 3 tiers and solar-amber CTA…",
  },
  {
    id: "website",
    label: "Websites & Stores",
    shortLabel: "Website",
    description: "Live responsive multi-section landing pages & storefronts across viewports",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. High-converting dark landing page for a modern architecture firm…",
  },
  {
    id: "software",
    label: "Software & Flows",
    shortLabel: "Software",
    description: "App architecture blueprints, data models, API contracts & repo packets",
    defaultAccess: "FOUNDER_ONLY",
    placeholder: "e.g. Design a real-time client booking + automated deposit workflow…",
  },
];

export type RenderAspect = "16:9" | "1:1" | "9:16";

export interface ThreeDRenderState {
  mood: "amber" | "teal" | "violet" | "emerald";
  npcState: "idle" | "listening" | "thinking" | "speaking" | "confirmed";
  exploded: boolean;
  voiceEnergy: number;
  size: number;
}

export interface SovereignRenderArtifact {
  id: string;
  mode: RenderModeId;
  prompt: string;
  title: string;
  engineLabel: string;
  createdAt: string;
  accessTier: CapabilityAccessTier;
  aspect: RenderAspect;
  threeD?: ThreeDRenderState;
  svgMarkup?: string;
  htmlPreview?: string;
  codeSnippet?: string;
  contentBlocks?: Array<{ channel: string; headline: string; body: string }>;
  softwarePlan?: {
    architecture: string;
    modules: string[];
    apiEndpoints: string[];
    nextCommand: string;
  };
}

export function escapeXmlText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractTitleFromPrompt(prompt: string, fallback: string): string {
  const clean = prompt.trim().replace(/\s+/g, " ");
  if (!clean) return fallback;
  const words = clean.split(" ").slice(0, 6).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Parses natural language 3D animation controls deterministically (<1ms).
 */
export function synthesizeThreeDState(prompt: string, prev?: ThreeDRenderState): ThreeDRenderState {
  const q = prompt.toLowerCase();
  const base: ThreeDRenderState = prev ?? {
    mood: "amber",
    npcState: "idle",
    exploded: false,
    voiceEnergy: 0.35,
    size: 280,
  };
  let mood = base.mood;
  if (/\b(teal|cyan|aurora|ocean|ice)\b/.test(q)) mood = "teal";
  else if (/\b(violet|purple|cosmic|nebula)\b/.test(q)) mood = "violet";
  else if (/\b(emerald|green|mint|matrix)\b/.test(q)) mood = "emerald";
  else if (/\b(amber|orange|solar|gold|fire)\b/.test(q)) mood = "amber";

  let npcState = base.npcState;
  if (/\b(listen|listening|mic)\b/.test(q)) npcState = "listening";
  else if (/\b(think|thinking|fast|hyper|spin)\b/.test(q)) npcState = "thinking";
  else if (/\b(speak|speaking|talk|pulse|voice)\b/.test(q)) npcState = "speaking";
  else if (/\b(confirm|confirmed|burst|celebrate)\b/.test(q)) npcState = "confirmed";
  else if (/\b(calm|idle|rest|still)\b/.test(q)) npcState = "idle";

  const exploded = /\b(collapse|assemble|normal|closed)\b/.test(q)
    ? false
    : /\b(explode|exploded|expand|dissect|layers|apart)\b/.test(q)
      ? true
      : base.exploded;

  const voiceEnergy = /\b(max|intense|high energy|surge)\b/.test(q)
    ? 0.92
    : /\b(subtle|low|calm|gentle)\b/.test(q)
      ? 0.15
      : base.voiceEnergy;

  return { mood, npcState, exploded, voiceEnergy, size: base.size };
}

/**
 * Generates a high-craft Obsidian Void × Sovereign Aurora SVG graphic/poster/logo (<2ms).
 */
export function synthesizeVisualSvg(prompt: string, aspect: RenderAspect = "16:9"): string {
  const dims = aspect === "1:1" ? { w: 800, h: 800 } : aspect === "9:16" ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  const title = escapeXmlText(extractTitleFromPrompt(prompt, "Sovereign Creation"));
  const sub = escapeXmlText(prompt.trim().slice(0, 92) || "Generated live in KEY Sovereign Render Studio");
  const accentA = /\b(violet|purple)\b/i.test(prompt) ? "#8B5CF6" : /\b(emerald|green)\b/i.test(prompt) ? "#10B981" : "#F97316";
  const accentB = /\b(gold|amber)\b/i.test(prompt) ? "#EAB308" : "#14B8A6";
  const cx = Math.round(dims.w * 0.5);
  const cy = Math.round(dims.h * 0.44);
  const r = Math.round(Math.min(dims.w, dims.h) * 0.22);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" fill="none">`,
    `<defs>`,
    `<radialGradient id="bgA" cx="72%" cy="22%" r="60%"><stop offset="0%" stop-color="${accentB}" stop-opacity="0.28"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="bgB" cx="25%" cy="80%" r="60%"><stop offset="0%" stop-color="${accentA}" stop-opacity="0.3"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></radialGradient>`,
    `<linearGradient id="strokeG" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${accentA}"/><stop offset="100%" stop-color="${accentB}"/></linearGradient>`,
    `</defs>`,
    `<rect width="${dims.w}" height="${dims.h}" fill="#040508"/>`,
    `<rect width="${dims.w}" height="${dims.h}" fill="url(#bgA)"/>`,
    `<rect width="${dims.w}" height="${dims.h}" fill="url(#bgB)"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="url(#strokeG)" stroke-width="2.5" stroke-opacity="0.85"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.72)}" stroke="url(#strokeG)" stroke-width="1.2" stroke-opacity="0.45" stroke-dasharray="6 8"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${Math.round(r * 0.42)}" fill="${accentA}" fill-opacity="0.16" stroke="${accentB}" stroke-width="1.5"/>`,
    `<text x="${cx}" y="${cy + r + 68}" text-anchor="middle" fill="#FAF7F2" font-family="system-ui,-apple-system,sans-serif" font-size="40" font-weight="800" letter-spacing="-0.8">${title}</text>`,
    `<text x="${cx}" y="${cy + r + 106}" text-anchor="middle" fill="#A1A1AA" font-family="system-ui,-apple-system,sans-serif" font-size="18" font-weight="500">${sub}</text>`,
    `<text x="${cx}" y="${dims.h - 36}" text-anchor="middle" fill="${accentB}" font-family="ui-monospace,monospace" font-size="12" letter-spacing="4">KEYFLOWOS · SOVEREIGN RENDER</text>`,
    `</svg>`,
  ].join("");
}

/**
 * Generates a live, responsive, interactive HTML/CSS preview for Websites or UI Components (<5ms).
 */
export function synthesizeHtmlPreview(mode: "ui" | "website", prompt: string): string {
  const title = escapeXmlText(extractTitleFromPrompt(prompt, mode === "ui" ? "Obsidian Component" : "Flagship Website"));
  const bodyText = escapeXmlText(
    prompt.trim() || "High-contrast obsidian interface built live in KEY Sovereign Render Studio.",
  );
  const accent = /\b(teal|cyan|aurora)\b/i.test(prompt) ? "#14B8A6" : "#F97316";

  if (mode === "ui") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#030407;color:#faf8f5;font-family:system-ui,-apple-system,sans-serif;background-image:radial-gradient(circle at 80% 15%,rgba(20,184,166,.16),transparent 45%),radial-gradient(circle at 20% 85%,rgba(249,115,22,.16),transparent 45%)}
      .card{width:100%;max-width:440px;border-radius:24px;border:1px solid rgba(255,255,255,.11);background:rgba(8,10,16,.92);padding:24px;box-shadow:0 28px 70px -20px rgba(0,0,0,.95)}
      .pill{display:inline-flex;align-items:center;gap:6px;border-radius:999px;border:1px solid rgba(20,184,166,.35);background:rgba(20,184,166,.12);color:#99f6e4;padding:4px 10px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
      h1{margin:14px 0 8px;font-size:22px;letter-spacing:-.02em}p{margin:0 0 18px;font-size:13px;line-height:1.55;color:#a3a3a3}
      .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:18px}
      .metric{border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);padding:12px}
      .metric small{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#737373}.metric strong{display:block;margin-top:4px;font-size:18px;font-variant-numeric:tabular-nums}
      .btn{width:100%;border:0;border-radius:999px;padding:12px 18px;background:linear-gradient(135deg,${accent},#14b8a6);color:#09090b;font-weight:700;font-size:13px;cursor:pointer}
    </style></head><body><div class="card"><span class="pill">Live UI Iteration</span><h1>${title}</h1><p>${bodyText}</p><div class="grid"><div class="metric"><small>Response</small><strong>&lt;16ms</strong></div><div class="metric"><small>Contrast</small><strong>AAA</strong></div></div><button class="btn" onclick="this.textContent='Confirmed ✓'">Run Interactive Action</button></div></body></html>`;
  }

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    *{box-sizing:border-box}body{margin:0;background:#030407;color:#faf8f5;font-family:system-ui,-apple-system,sans-serif;background-image:radial-gradient(ellipse 60% 40% at 80% 10%,rgba(20,184,166,.18),transparent 65%),radial-gradient(ellipse 60% 40% at 15% 80%,rgba(249,115,22,.18),transparent 65%)}
    header{display:flex;align-items:center;justify-content:space-between;padding:18px 28px;border-bottom:1px solid rgba(255,255,255,.08)}
    .brand{font-weight:800;letter-spacing:.16em;font-size:13px}.nav-cta{border:0;border-radius:999px;padding:8px 16px;background:${accent};color:#0b0a09;font-weight:700;font-size:12px;cursor:pointer}
    main{max-width:960px;margin:0 auto;padding:56px 24px;text-align:center}
    h1{font-size:clamp(32px,6vw,58px);line-height:1.06;letter-spacing:-.035em;margin:0 auto 16px;max-width:16ch}
    .lead{max-width:56ch;margin:0 auto 28px;font-size:16px;line-height:1.6;color:#a3a3a3}
    .actions{display:flex;justify-content:center;gap:12px;flex-wrap:wrap;margin-bottom:44px}
    .primary{border:0;border-radius:999px;padding:13px 24px;background:linear-gradient(135deg,${accent},#14b8a6);color:#09090b;font-weight:700;font-size:14px;cursor:pointer}
    .ghost{border:1px solid rgba(255,255,255,.15);border-radius:999px;padding:13px 22px;background:rgba(255,255,255,.03);color:#faf8f5;font-weight:600;font-size:14px;cursor:pointer}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;text-align:left}
    .card{border-radius:20px;border:1px solid rgba(255,255,255,.09);background:rgba(8,10,16,.88);padding:20px}
    .card h3{margin:0 0 6px;font-size:15px}.card p{margin:0;font-size:13px;line-height:1.5;color:#a3a3a3}
  </style></head><body><header><div class="brand">SOVEREIGN STUDIO</div><button class="nav-cta">Get Started</button></header><main><h1>${title}</h1><p class="lead">${bodyText}</p><div class="actions"><button class="primary">Launch Now</button><button class="ghost">Explore Work</button></div><section class="cards"><div class="card"><h3>Instant Execution</h3><p>Designed to convert visitors into booked clients and paid orders without friction.</p></div><div class="card"><h3>Adaptive Visual System</h3><p>High-contrast Obsidian typography tuned cleanly across phone, tablet, and desktop.</p></div><div class="card"><h3>Connected Growth</h3><p>Plugged straight into CRM, WhatsApp, payments, SEO, and automated follow-ups.</p></div></section></main></body></html>`;
}

/**
 * Deterministically compiles any of the 6 Sovereign Studio render modes in <5ms ($0.00).
 */
export function synthesizeRenderArtifact(input: {
  mode: RenderModeId;
  prompt: string;
  aspect?: RenderAspect;
  prevThreeD?: ThreeDRenderState;
}): SovereignRenderArtifact {
  const aspect = input.aspect ?? "16:9";
  const prompt = input.prompt.trim();
  const title = extractTitleFromPrompt(prompt, `Sovereign ${input.mode.toUpperCase()} Render`);
  const base: SovereignRenderArtifact = {
    id: `rnd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mode: input.mode,
    prompt,
    title,
    engineLabel: "Deterministic Sovereign Engine · $0",
    createdAt: new Date().toISOString(),
    accessTier: "FOUNDER_ONLY",
    aspect,
  };

  if (input.mode === "3d") {
    return { ...base, threeD: synthesizeThreeDState(prompt, input.prevThreeD) };
  }
  if (input.mode === "image") {
    const svg = synthesizeVisualSvg(prompt, aspect);
    return { ...base, svgMarkup: svg, codeSnippet: svg };
  }
  if (input.mode === "ui" || input.mode === "website") {
    const html = synthesizeHtmlPreview(input.mode, prompt);
    return { ...base, htmlPreview: html, codeSnippet: html };
  }
  if (input.mode === "content") {
    return {
      ...base,
      contentBlocks: [
        {
          channel: "Instagram / LinkedIn Carousel",
          headline: title,
          body: `Slide 1 (Hook): ${title}\nSlide 2 (Problem): Why legacy workflows slow teams down.\nSlide 3 (Solution): ${prompt || "One unified AI operating system."}\nSlide 4 (CTA): Tap the link in bio to experience it live.`,
        },
        {
          channel: "30s Short-Form Video Script",
          headline: "Visual + Voiceover Beat Sheet",
          body: `[0-3s] Bold visual reveal: "${title}"\n[3-15s] Show the live before/after transformation in 3 fast cuts.\n[15-25s] Highlight instant speed and zero friction.\n[25-30s] Direct call to action.`,
        },
        {
          channel: "WhatsApp / Email Broadcast",
          headline: `Introducing: ${title}`,
          body: `Quick update — ${prompt || "our newest release is now live"}. Reply directly to this message or tap the link to book/order in seconds.`,
        },
      ],
    };
  }

  return {
    ...base,
    softwarePlan: {
      architecture: `Modular vertical slice for "${title}" — pure deterministic domain engine (<=300L), fail-closed API route, typed UI component (<=400L), and Vitest + Playwright proof.`,
      modules: [
        "lib/domain-engine.ts (pure deterministic state + validation)",
        "app/api/route.ts (fail-closed auth + tenant/founder gate)",
        "components/surface.tsx (Obsidian Void x Aurora responsive UI)",
        "__tests__/domain-engine.test.ts (unit + negative control proofs)",
      ],
      apiEndpoints: ["GET /api/resource (read)", "POST /api/resource (idempotent write)"],
      nextCommand: `Dispatch to KEY Co-Builder -> Qwen-Coder ($0) or Antigravity for repo-level execution.`,
    },
  };
}
