/**
 * P238 HOMEPAGE-TRUE-ONLY (launch-track, D-316 / D-303). The marketing homepage showed static trust badges: "SSL
 * Encrypted", "Secure Payments" and "99.9% Uptime". Only claims the product can show stay:
 *   - "SSL Encrypted" only when the page is served over https (the same check P231 makes on the customer pages:
 *     true only in a browser that loaded the page over https, false on the server render);
 *   - "Secure Payments" and "99.9% Uptime" are not shown (nothing measures or verifies them);
 *   - control: "Caribbean-Native", a description of the product, stays.
 * The https case stubs only the scheme check (jsdom serves http://localhost and its location cannot be replaced).
 *
 * R1, with the owner's ruling D-330 ("Remove all of it"): no STATS "80-90% Operations Automated" or "<5 min Daily
 * Management"; the hero line says no percentage ("built to automate your daily operations"); no testimonials section
 * (the three hard-coded quotes with invented results). "6 Core Engines" and "TTD Caribbean-Native" stay, and the
 * stats grid has as many columns as stats (no empty cells).
 *
 * R2 (both reviews of R1, D-331, under D-330): no time figure anywhere on the page (no "under 5 minutes", "less than 5
 * minutes a day", "Setup in 2 minutes": a general pin on a number with a time unit, and "in seconds") and no implied
 * user base ("Join Caribbean entrepreneurs"); each line is reworded with no number and no social proof (F1-F4). The
 * stat "TTD" is labelled "Local currency", so "Caribbean-Native" is said once, by its badge (F6). The hero section
 * shows no percentage and no range (F7). The scheme check's own behaviour is pinned in
 * src/lib/__tests__/use-served-over-https.test.ts; this file pins what the homepage renders (F5).
 *
 * R3 (review B of R2, D-331): the absence pins named the reviewed wording, not the class of claim, so a new claim of
 * the same kind passed. Page-wide class pins over the rendered text now refuse social proof, user counts, time claims
 * (in digits or words), "save hours", multipliers, ratings out of 5, "24/7" and percentages. The text is read node by
 * node with spaces between (textContent runs adjacent elements together, "CardJoin", which hides a word boundary).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";

const scheme = vi.hoisted(() => ({ stub: false, https: false }));
vi.mock("@/lib/use-served-over-https", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/use-served-over-https")>();
  return { ...actual, useServedOverHttps: () => (scheme.stub ? scheme.https : actual.useServedOverHttps()) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// The page's whileInView animations need an IntersectionObserver, which jsdom does not have: one that never fires.
class NoIntersections {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
vi.stubGlobal("IntersectionObserver", NoIntersections);

// R4-6: the layout is imported for its metadata only: its fonts and app-wide components are not what is pinned.
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }) }));
vi.mock("@/components/providers", () => ({ Providers: ({ children }: { children: unknown }) => children }));
vi.mock("@/components/register-sw", () => ({ RegisterSW: () => null }));
vi.mock("@/components/ui/offline-banner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/web-vitals", () => ({ WebVitals: () => null }));

import Home from "../page";
import { HERO_WORDS } from "../hero-words";

afterEach(() => { cleanup(); scheme.stub = false; scheme.https = false; vi.stubGlobal("IntersectionObserver", NoIntersections); });
const text = () => document.body.textContent ?? "";
const SCHEMES = ["http", "https"] as const;
/** R4-2: the page as served over this scheme (https: the scheme check stubbed, so "SSL Encrypted" shows). */
function serve(s: (typeof SCHEMES)[number]) {
  scheme.stub = s === "https";
  scheme.https = s === "https";
}


describe("P238: the homepage makes no trust claim the product does not back", () => {
  it('no "99.9% Uptime" and no "Secure Payments"', () => {
    render(<Home />);
    expect(text(), "an uptime figure nothing measures").not.toMatch(/99\.9% Uptime/);
    expect(text(), "a payment-security claim nothing verifies").not.toMatch(/Secure Payments/);
  });
  it('over http (jsdom serves http://localhost): no "SSL Encrypted"', () => {
    expect(window.location.protocol).toBe("http:");
    render(<Home />);
    expect(text(), "SSL claimed on a page not served over https").not.toMatch(/SSL Encrypted/);
  });
  it('over https: "SSL Encrypted" is shown', () => {
    scheme.stub = true;
    scheme.https = true;
    render(<Home />);
    expect(screen.getByText("SSL Encrypted")).toBeTruthy();
  });
  it('control: the "Caribbean-Native" badge stays, and it is the only "Caribbean-Native" on the page (R2 F6)', () => {
    render(<Home />);
    const all = screen.getAllByText("Caribbean-Native");
    expect(all, "said twice: the stats strip repeats the badge").toHaveLength(1);
    expect(all[0].querySelector("svg"), "the one left is not the badge (with its icon)").not.toBeNull();
  });
});

describe.each(SCHEMES)("P238 R1 (D-330): no invented figures and no invented testimonials, served over %s", (s) => {
  beforeEach(() => serve(s));
  it('no "80-90%", no "Operations Automated", no "<5 min", no "Daily Management"', () => {
    render(<Home />);
    for (const claim of [/80-90%/, /Operations Automated/, /<5 min/, /Daily Management/]) {
      expect(text(), `still claims ${claim}`).not.toMatch(claim);
    }
  });
  it("the hero line says what the product is built to do, with no number", () => {
    render(<Home />);
    expect(text()).toMatch(/built to automate your daily operations/i);
    expect(text()).not.toMatch(/automates \d/i);
  });
  it("no testimonials: no heading, no quotes, no names", () => {
    render(<Home />);
    for (const gone of [/Loved by founders/, /What entrepreneurs say/, /Sarah M\./, /David K\./, /Aisha R\./, /3 hours to 15 minutes/, /40% more appointments/]) {
      expect(text(), `a testimonial remains: ${gone}`).not.toMatch(gone);
    }
    expect(document.querySelectorAll("blockquote, figure").length, "a testimonial region remains").toBe(0);
  });
  it('control: "6 Core Engines" and "TTD Local currency" stay, and the stats grid has no empty columns', () => {
    render(<Home />);
    const engines = screen.getByText("Core Engines");
    expect(engines.previousElementSibling?.textContent).toBe("6");
    const grid = engines.closest("div.grid") as HTMLElement;
    expect(grid, "the stats are no longer in a grid").not.toBeNull();
    const items = grid.children.length;
    expect(items).toBe(2);
    expect(grid.textContent, "the TTD stat left the stats").toMatch(/^6\s*Core Engines\s*TTD\s*Local currency$/);
    const columns = (grid.className.match(/(?:^|\s)(?:md:)?grid-cols-(\d+)/g) ?? []).map((c) => Number(c.split("-").pop()));
    expect(Math.max(...columns), "a column for a stat that is gone (an empty cell)").toBeLessThanOrEqual(items);
  });
});

describe.each(SCHEMES)("P238 R2 (D-330, D-331): no time figure and no implied user base, served over %s", (s) => {
  beforeEach(() => serve(s));
  it("no number with a time unit anywhere on the page", () => {
    render(<Home />);
    const figure = /\d+(?:[.,]\d+)?\s*(?:-|to)?\s*\d*\s*(?:s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?)\b/i;
    expect(text().match(figure)?.[0], "a time figure nothing measures").toBeUndefined();
  });
  it('none of the reviewed lines: "less than 5 minutes", "under 5 minutes", "in 2 minutes", "in seconds"', () => {
    render(<Home />);
    for (const claim of [/less than \d+ minutes/i, /under \d+ minutes/i, /in \d+ minutes/i, /Setup in \d/i, /in seconds/i]) {
      expect(text(), `still claims ${claim}`).not.toMatch(claim);
    }
  });
  it('no implied user base: no "Join Caribbean entrepreneurs", no "Join ... entrepreneurs / businesses / owners"', () => {
    render(<Home />);
    expect(text()).not.toMatch(/Join Caribbean entrepreneurs/i);
    expect(text(), "the page implies others already use it").not.toMatch(/\bJoin\b[^.]*\b(?:entrepreneurs|businesses|owners|founders|users|customers)\b/i);
  });
  it("control: each reworded line is there, saying what the product does", () => {
    render(<Home />);
    expect(text()).toMatch(/From sign-up to your first automated workflow, in three steps\./);
    expect(text()).toMatch(/Spend less of your day on operations and more on your customers\./);
    expect(screen.getByText("Guided setup")).toBeTruthy();
    expect(screen.getByText("Create your account")).toBeTruthy();
  });
  it("F7: the hero section shows no percentage and no range", () => {
    render(<Home />);
    const hero = screen.getByRole("heading", { level: 1 }).closest("section") as HTMLElement;
    expect(hero, "the hero section is not found").not.toBeNull();
    const shown = hero.textContent ?? "";
    expect(shown.match(/\d+\s*%/)?.[0], "a percentage in the hero").toBeUndefined();
    expect(shown.match(/\d+\s*[-–]\s*\d+/)?.[0], "a range in the hero").toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// R3 / R4: classes of claim, read over everything the page and its head say
// ---------------------------------------------------------------------------------------------------------------------

/** R4-5: text as a reader meets it: NFKC (fullwidth digits and ％), no zero-width or soft-hyphen characters. */
const norm = (s: string) => s.normalize("NFKC").replace(/[​-‍﻿­]/g, "").replace(/\s+/g, " ").trim();
/**
 * Everything the rendered page says, as separate readings (R4-3, R4-5):
 *   - its text nodes joined as the browser shows them (no separator: "Jo" + "in" is "Join");
 *   - its text nodes joined with spaces (so adjacent elements keep their word boundaries: no "CardJoin");
 *   - every alt, aria-label, aria-description, title, placeholder and content attribute, each on its own.
 */
function readings(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  const attrs = [...document.querySelectorAll("*")].flatMap((el) =>
    ["alt", "aria-label", "aria-description", "title", "placeholder", "content"].map((a) => el.getAttribute(a)).filter((v): v is string => !!v));
  return [parts.join(""), parts.join(" "), ...attrs].map(norm);
}
/** The text nodes joined with spaces (a reading the controls look for the page's copy in). */
const spoken = () => readings()[1];

// Word boundaries that also hold for non-ASCII letters and digits (\b is ASCII-only, so "٥ minutes" would slip past).
const B = String.raw`(?<![\p{L}\p{Nd}_])`;
const E = String.raw`(?![\p{L}\p{Nd}_])`;
const D = String.raw`\p{Nd}+(?:[.,]\p{Nd}+)*`;
const UNITS = "one|two|three|four|five|six|seven|eight|nine";
const TEENS = "ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
/** R4-4: a number in words, one to ninety-nine and "hundred" (with "a few", "a couple of", "half an"). */
const NW = `(?:(?:${TENS})(?:[- ](?:${UNITS}))?|${TEENS}|${UNITS}|(?:a |one )?hundred|a few|a couple of|half an?)`;
const NOUNS = "owners|businesses|users|customers|entrepreneurs|companies|islands|clients|members|merchants|shops|stores|people";
const re = (src: string) => new RegExp(src, "iu");

/**
 * R3 / R4-4: the classes of claim nothing on the page backs. None has a false positive on the page's true copy (pinned
 * by the control below: "6 Core Engines", "Live in 3 steps", "in three steps", "Six engines. One platform.",
 * "real-time" and the rest), so none is scoped.
 */
const CLAIM_CLASSES: Array<[string, RegExp[]]> = [
  ["social proof", [
    re(`${B}(?:join|joined|trusted|used by|loved by|chosen by|rated|reviews?|reviewed|testimonials?|featured in|beloved|growing community|customers love)${E}`),
    re(`${B}(?:${NOUNS})\\s+love${E}|${B}loves?\\s+(?:by\\s+)?(?:\\p{L}+\\s+)?(?:${NOUNS})${E}`),
    re(`[“"].{8,}[”"]\\s*[—–-]\\s*\\p{L}`),
  ]],
  ["user counts", [
    re(`${B}(?:hundreds|thousands|millions)${E}`),
    re(String.raw`\p{Nd}+\s*\+`),
    re(`${B}(?:\\p{Nd}{3,}|\\p{Nd}{1,3}(?:,\\p{Nd}{3})+|\\p{Nd}+(?:\\.\\p{Nd}+)?\\s*k)\\s+(?:\\p{L}+\\s+){0,2}(?:${NOUNS})${E}`),
    re(`${B}${NW}\\s+(?:\\p{L}+\\s+){0,2}(?:${NOUNS})${E}`),
  ]],
  ["time claims", [
    re(`${B}${D}\\s*(?:(?:-|–|to)\\s*${D}\\s*)?(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?|yrs?)${E}`),
    re(`${B}${NW}(?:\\s+|-)(?:(?:-|to)\\s*${NW}\\s+)?(?:secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|months?|years?)${E}`),
    re(`${B}an?\\s+(?:second|minute|hour|day|week|month|year)${E}`),
    re(`${B}(?:in no time|within (?:moments|seconds|minutes)|overnight|minutes,?\\s+not\\s+hours)${E}`),
  ]],
  ["time saved", [
    re(`${B}(?:sav(?:e|es|ing|ed)|free(?:s|d)?\\s+up|wins?\\s+back|won\\s+back|reclaim(?:s|ed|ing)?|cut(?:s|ting)?)\\s+(?:you\\s+|your\\s+)?(?:\\p{L}+\\s+){0,3}(?:hours|minutes|days|weeks|time)${E}`),
  ]],
  ["multipliers", [
    re(String.raw`\p{Nd}+(?:\.\p{Nd}+)?\s*[x×](?![\p{L}\p{Nd}])`),
    re(String.raw`(?<![\p{L}\p{Nd}])[x×]\s*\p{Nd}+`),
    re(`${B}(?:\\p{Nd}+|${NW})\\s+times\\s+(?:more|faster|better|quicker|cheaper|less)${E}`),
    re(`${B}(?:twice\\s+as|double\\s+your|triple\\s+your)${E}`),
  ]],
  ["ratings", [
    re(String.raw`\p{Nd}(?:\.\p{Nd})?\s*/\s*5(?!\p{Nd})`),
    re(`${B}out\\s+of\\s+(?:5|five)${E}`),
    re(`${B}(?:\\p{Nd}+(?:\\.\\p{Nd})?|${NW}|four-and-a-half|four and a half)[\\s-]+stars?${E}`),
    /★|☆/u,
  ]],
  ["always-on claims", [
    re(String.raw`(?<!\p{Nd})24\s*[-/]\s*7(?!\p{Nd})`),
    re(`${B}(?:a)?round[- ]the[- ]clock${E}|${B}twenty[- ]four[- ]seven${E}|${B}never\\s+down${E}`),
  ]],
  ["percentages", [
    re(String.raw`\p{Nd}+(?:[.,]\p{Nd}+)?\s*%`),
    re(`${B}per\\s?cent${E}`),
    re(`${B}(?:\\p{Nd}+|${NW})\\s+in\\s+(?:10|ten)${E}`),
  ]],
];
/** The first claim any class finds in any of the texts, as "class: match" (or undefined). */
function claimIn(texts: string[]): string | undefined {
  for (const t of texts) {
    for (const [what, patterns] of CLAIM_CLASSES) {
      for (const p of patterns) {
        const m = t.match(p);
        if (m) return `${what}: "${m[0]}"`;
      }
    }
  }
  return undefined;
}


describe.each(SCHEMES)("P238 R3 / R4 (D-331): no claim of any class anywhere on the page, served over %s", (s) => {
  beforeEach(() => serve(s));
  for (const [what] of CLAIM_CLASSES) {
    it(`no ${what}, in the text or in any attribute`, () => {
      render(<Home />);
      const found = claimIn(readings());
      expect(found?.startsWith(what) ? found : undefined, `the page makes ${what} nothing backs`).toBeUndefined();
    });
  }
  it("control: the readings are the page's (the CTA and the stats, and on https the SSL badge)", () => {
    render(<Home />);
    expect(spoken()).toMatch(/Ready to automate your business\?/);
    expect(spoken()).toMatch(/\b6 Core Engines\b/);
    expect(spoken()).toMatch(/Local currency/);
    if (s === "https") expect(spoken()).toMatch(/SSL Encrypted/);
  });
});

describe("P238 R4-1: the hero's typed words", () => {
  it("every word in the typed list is free of every class", () => {
    expect(HERO_WORDS.length, "the hero has no typed words").toBeGreaterThan(0);
    for (const word of HERO_WORDS) expect(claimIn([norm(word)]), `the typed word "${word}"`).toBeUndefined();
  });
  it("over one full cycle the h1 shows each word in full, and no h1 it shows makes a claim", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      render(<Home />);
      const h1 = screen.getByRole("heading", { level: 1 });
      const shown = new Set<string>();
      const cycle = HERO_WORDS.reduce((ms, w) => ms + w.length * 80 + 2200 + w.length * 40 + 400, 0) + 2000;
      for (let t = 0; t < cycle; t += 40) {
        act(() => { vi.advanceTimersByTime(40); });
        shown.add(norm(h1.textContent ?? ""));
      }
      for (const word of HERO_WORDS) {
        expect([...shown].some((h) => h.endsWith(`with ${word}`)), `the h1 never showed "${word}" in full`).toBe(true);
      }
      expect(claimIn([...shown]), "an h1 the hero showed").toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("P238 R4-6: the head (the layout's metadata and the web app manifest)", () => {
  it("no class in the title, description, Apple web-app title, Open Graph or Twitter text, or the manifest's name, short_name or description", async () => {
    const { metadata } = await import("../layout");
    const { default: manifest } = await import("../manifest");
    const strings = (v: unknown): string[] =>
      typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Record<string, unknown>).flatMap(strings) : [];
    const m = metadata as Record<string, unknown>;
    const head = [
      ...strings(m.title), ...strings(m.description), ...strings((m.appleWebApp as { title?: string } | undefined)?.title),
      ...strings(m.openGraph), ...strings(m.twitter),
    ];
    const app = manifest();
    head.push(...[app.name, app.short_name, app.description].filter((x): x is string => !!x));
    expect(head.length, "no head text was read").toBeGreaterThan(2);
    expect(claimIn(head.map(norm)), "the head makes a claim").toBeUndefined();
  });
});

describe("P238 R4: the classes themselves", () => {
  it("control: no class matches true copy of the kinds the page has", () => {
    for (const fine of [
      "6 Core Engines", "Live in 3 steps", "in three steps", "Six engines. One platform.", "Admin", "Amin", "Monday",
      "Spend less of your day on operations and more on your customers.", "TTD Local currency", "Sign up", "a 2xl heading",
      "real-time business intelligence", "Create your account", "Go live on autopilot", "Max", "the 3 steps", "01Create your account",
    ]) {
      expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
    }
  });
  // every example the reviews named, each in the class it belongs to
  for (const [what, claims] of [
    ["social proof", ["Trusted by Caribbean businesses", "Join 500+ companies", "Trusted.", "Reviewed by owners", "Featured in the Gazette", "Our beloved tool", "Owners love it", "Loves by businesses", "A growing community", "“It changed how I run my shop” — Maria"]],
    ["user counts", ["Used by hundreds of entrepreneurs", "Chosen by thousands", "1,200 businesses", "500 owners", "10k users", "2.5k customers", "five hundred businesses", "twenty-five companies", "forty shops"]],
    ["time claims", ["Set up in under five minutes", "a five-minute setup", "ninety seconds", "12 months", "3 years", "15m to go live", "Reply in 5-10 min", "in no time", "within moments", "overnight", "minutes, not hours", "half an hour", "a few minutes", "Done in ٥ minutes", "Done in ５ minutes"]],
    ["time saved", ["Save hours every week", "free up your time", "win back hours", "reclaim your weekends and time", "saving you hours", "cut admin time"]],
    ["multipliers", ["Get paid 2x faster", "x2 revenue", "×3 bookings", "3 times faster", "ten times more", "twice as fast", "double your bookings", "triple your revenue"]],
    ["ratings", ["Rated 4.9/5", "4.8 out of 5", "five out of five", "5 stars", "a 5-star app", "four-and-a-half stars", "★★★★★"]],
    ["always-on claims", ["works 24/7", "24-7 support", "round-the-clock", "around the clock", "twenty-four seven", "never down"]],
    ["percentages", ["Cut costs by 30 %", "50 per cent less", "40 percent more", "９０％ automated", "9 in 10 owners", "nine in ten"]],
  ] as const) {
    it(`${what}: every named example is caught`, () => {
      for (const c of claims) {
        const found = claimIn([norm(c)]);
        expect(found, `"${c}" was not caught`).toBeTruthy();
      }
    });
  }
  it("R4-5: hidden splits are read through: zero-width characters, a soft hyphen, text split across nodes", () => {
    expect(claimIn([norm("Jo​in us")]), "a zero-width space").toBeTruthy();
    expect(claimIn([norm("tru­sted")]), "a soft hyphen").toBeTruthy();
    const { container } = render(<p><span>Jo</span><span>in 500+ owners</span></p>);
    void container;
    expect(readings()[0], "the browser's own join").toMatch(/Join 500\+ owners/);
    expect(claimIn(readings())).toBeTruthy();
  });
});
