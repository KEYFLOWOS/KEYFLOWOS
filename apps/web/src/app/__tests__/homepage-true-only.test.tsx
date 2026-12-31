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
 * (in digits or words), "save hours", multipliers, ratings out of 5, "24/7" and percentages.
 *
 * R4 (both reviews of R3): the pins read the hero's typed words (hero-words.ts), both schemes, the head (metadata and
 * manifest), and attributes; the classes widened, hardened (NFKC, Unicode-aware) and read two ways (as the browser
 * joins text nodes, and spaced, since textContent runs adjacent elements together).
 *
 * R5 (both reviews of R4): the hero's typing hook typed the next word from a part and stuck on its last word; it now
 * types each word from empty and wraps, pinned state by state. Classes for superlatives and awards, ratios and shares,
 * growth, uptime, security and compliance, and autopilot and real-time claims (D-337, with P319) are added, and the
 * page and manifest no longer say "autopilot" or "real-time". Every attribute that is not markup is read, every
 * string of the metadata and manifest and the layout's <meta> tags, with \p{Cf} stripped and unshown text skipped.
 * Each class's test runs its own patterns only, and each named example is caught by its own class.
 *
 * R6 (both reviews of R5, D-339): an allow-list. Every string the page shows or says (each shown text node, each
 * attribute that is not markup), the hero's typed words, and every string of the metadata, viewport, manifest and
 * the layout's <meta> tags is in homepage-approved-copy.ts; a rendered string not there fails, and so does an entry no
 * longer rendered, over http and https. The classes stay as a second net, over the list too. Step 03 no longer says
 * "— all automated", and an autonomy class is added. Generated content (CSS content on ::before and ::after) is pinned
 * from the stylesheet's source, as jsdom applies no stylesheet.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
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
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
// R7: the providers, the offline banner, the service worker registration and web vitals are the real ones (`/` is read
// as it is served, the layout's body around the page); only the fonts, which load files, are stubbed.

import Home from "../page";
import RootLayout from "../layout";
import RootLoading from "../loading";
import { HERO_WORDS, HERO_TYPING } from "../hero-words";
import {
  APPROVED_TEXT, HTTPS_ONLY_TEXT, APPROVED_ATTRIBUTES, APPROVED_HERO_WORDS, APPROVED_METADATA, APPROVED_VIEWPORT,
  APPROVED_MANIFEST, APPROVED_LAYOUT_META, APPROVED_PWA_TEXT, APPROVED_PWA_ATTRIBUTES, APPROVED_LOADING_TEXT,
  APPROVED_APP_ROOT_FILES,
} from "./homepage-approved-copy";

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
// R3 to R5: classes of claim, read over everything the page and its head say or show
// ---------------------------------------------------------------------------------------------------------------------

/**
 * R4-5 / R5-5: text as a reader meets it: NFKC (fullwidth digits and ％), with every format character (\p{Cf}: zero-width
 * spaces and joiners, soft hyphens, bidi marks) removed.
 */
const norm = (s: string) => s.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
/**
 * R5-3: the attributes that are markup, not copy (never shown or spoken as words). Every other attribute is read,
 * data-* and aria-* included.
 */
const MARKUP_ATTRIBUTES = new Set([
  "class", "style", "href", "src", "srcset", "sizes", "d", "viewbox", "xmlns", "id", "role", "type", "width", "height",
  "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "decoding", "loading", "target", "rel", "for",
  "tabindex", "aria-hidden", "aria-controls", "aria-labelledby", "aria-describedby", "aria-expanded", "aria-selected",
  "aria-current", "aria-busy", "aria-live", "aria-relevant", "aria-atomic", "data-nimg", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "points",
  "transform", "name", "method", "action", "autocomplete", "inputmode", "dir", "lang", "colspan", "rowspan",
]);
/** R5-6: text inside these is not shown (a script, a style, noscript and template content). */
const UNSHOWN = "script, style, noscript, template";
/**
 * Everything the rendered page says, as separate readings (R4-3, R4-5, R5-3, R5-6):
 *   - its shown text nodes joined as the browser shows them (no separator: "Jo" + "in" is "Join");
 *   - its shown text nodes joined with spaces (so adjacent elements keep their word boundaries: no "CardJoin");
 *   - every attribute that is not markup, each on its own.
 */
function readings(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(UNSHOWN) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  const attrs = [...document.body.querySelectorAll("*")].flatMap((el) =>
    [...el.attributes].filter((a) => !MARKUP_ATTRIBUTES.has(a.name.toLowerCase()) && a.value.trim() !== "").map((a) => a.value));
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
/** R5-2: a number of either kind. */
const N = `(?:${D}|${NW})`;
const NOUNS = "owners|businesses|users|customers|entrepreneurs|companies|islands|clients|members|merchants|people|teams|firms|brands|vendors|sellers|salons|restaurants|shops|stores";
const re = (src: string) => new RegExp(src, "iu");

/**
 * R3 to R6: the classes of claim nothing on the page backs. None matches the page's approved copy (R6: the list in
 * homepage-approved-copy.ts, checked below) or the control phrases, so none is scoped. Plain "faster" and "more
 * bookings" are not classes (R5-2: they are not a figure, and would catch ordinary product copy). Passing the classes
 * says a line makes none of these claims, not that the line is true (the approved list marks what P279 is to check).
 */
const CLAIM_CLASSES: Array<[string, RegExp[]]> = [
  ["social proof", [
    re(`${B}(?:join|joined|trusted|used by|loved by|chosen by|rated|reviews?|reviewed|testimonials?|featured in|beloved|growing community|customers love)${E}`),
    re(`${B}(?:${NOUNS})\\s+love${E}|${B}loves?\\s+(?:by\\s+)?(?:\\p{L}+\\s+)?(?:${NOUNS})${E}`),
    re(`${B}(?:rely on us|use keyflowos|our (?:customers|clients|users) say|as (?:seen|featured) (?:in|on)|partnered with|backed by|recommended by|endorsed by|a favou?rite of|swear by|trustpilot|g2)${E}`),
    // R5-2: a quote with an attribution: “…” — Name; “…,” says Name; Name, role: “…”
    re(String.raw`[“"].{8,}[”"]\s*[—–-]\s*\p{L}`),
    re(String.raw`[“"].{8,}[,.!?][”"]\s*(?:says|said)\s+\p{Lu}`),
    re(String.raw`\p{Lu}\p{L}+,\s*\p{L}[\p{L} ]{1,40}:\s*[“"].{8,}[”"]`),
  ]],
  ["user counts", [
    re(`${B}(?:hundreds|thousands|millions|dozens?|a thousand|a million|hundred-plus)${E}`),
    re(String.raw`\p{Nd}+\s*[km]?\s*\+`),
    re(`${B}(?:\\p{Nd}{3,}|\\p{Nd}{1,3}(?:,\\p{Nd}{3})+|\\p{Nd}+(?:\\.\\p{Nd}+)?\\s*k)\\s+(?:\\p{L}+\\s+){0,2}(?:${NOUNS})${E}`),
    re(`${B}${NW}\\s+(?:\\p{L}+\\s+){0,2}(?:${NOUNS})${E}`),
  ]],
  ["time claims", [
    re(`${B}${D}\\s*(?:(?:-|–|to)\\s*${D}\\s*)?-?\\s*(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?|yrs?)${E}`),
    re(`${B}${NW}(?:\\s+|-)(?:(?:-|to)\\s*${NW}\\s+)?(?:secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?|months?|years?)${E}`),
    re(`${B}an?\\s+(?:second|minute|hour|day|week|month|year)${E}`),
    re(`${B}(?:in no time|within (?:moments|seconds|minutes|the hour)|overnight|minutes,?\\s+not\\s+hours|in (?:mere )?(?:minutes|seconds|moments)|same-day|by lunchtime|instantly|instant(?: access| results| setup| payouts)?|in an? (?:flash|snap|instant|heartbeat)|a handful of minutes)${E}`),
  ]],
  ["time saved and benefits", [
    re(`${B}(?:sav(?:e|es|ing|ed)|free(?:s|d)?\\s+up|wins?\\s+back|won\\s+back|reclaim(?:s|ed|ing)?|cut(?:s|ting)?)\\s+(?:you\\s+|your\\s+)?(?:\\p{L}+\\s+){0,3}(?:hours|minutes|days|weeks|time)${E}`),
    re(`${B}(?:hours back|get paid faster|fewer no-shows|less time on admin)${E}`),
  ]],
  ["multipliers and growth", [
    re(String.raw`\p{Nd}+(?:\.\p{Nd}+)?\s*[x×](?![\p{L}\p{Nd}])`),
    re(String.raw`(?<![\p{L}\p{Nd}])[x×]\s*\p{Nd}+`),
    re(`${B}${N}(?:\\s+to\\s+${N})?\\s+times\\s+(?:more|faster|better|quicker|cheaper|less)${E}`),
    re(`${B}(?:twice\\s+(?:as|the)|double\\s+(?:your|the)|triple\\s+your|doubled|tripled|threefold|ten-times|triple-digit|${N}-?fold)${E}`),
  ]],
  ["ratings and ratios", [
    re(String.raw`\p{Nd}(?:\.\p{Nd})?\s*/\s*(?:5|10)(?!\p{Nd})`),
    re(`${B}(?:out\\s+of\\s+(?:5|five)|\\p{Nd}(?:\\.\\p{Nd})?\\s+of\\s+5|\\p{Nd}(?:\\.\\p{Nd})?\\s+rating)${E}`),
    re(`${B}(?:\\p{Nd}+(?:\\.\\p{Nd})?|${NW}|four-and-a-half|four and a half)[\\s-]+stars?${E}`),
    /★|☆/u,
    re(`${B}${N}\\s+(?:in|of|out of)\\s+(?:every\\s+)?${N}${E}`),
    re(`${B}(?:most (?:owners|businesses|users|customers)|half of all|half the|cut\\s+(?:\\p{L}+\\s+){0,3}in half)${E}`),
  ]],
  ["always-on claims", [
    re(String.raw`(?<!\p{Nd})24\s*[-/x×]\s*7(?!\p{Nd})`),
    re(`${B}(?:a)?round[- ]the[- ]clock${E}|${B}twenty[- ]four[- ]seven${E}|${B}never\\s+(?:down|goes down|sleeps)${E}`),
    re(`${B}(?:(?:zero|no)\\s+downtime|always\\s+(?:on|available)|nonstop|non-stop|day and night)${E}`),
  ]],
  ["percentages", [
    re(String.raw`\p{Nd}+(?:[.,]\p{Nd}+)?\s*(?:%|pc|pct)(?![\p{L}])`),
    re(`${B}per\\s?cent${E}`),
    re(`${B}${N}\\s+in\\s+(?:10|ten)${E}`),
  ]],
  ["superlatives and awards", [
    re(String.raw`(?<![\p{L}\p{Nd}])(?:#\s*1|no\.\s*1)(?!\p{Nd})`),
    re(`${B}(?:number one|best-in-class|the best|award-winning|industry-leading|market-leading|leading platform|world-class|unmatched|guaranteed)${E}`),
  ]],
  ["security and compliance claims", [
    re(`${B}(?:bank-grade|military-grade|(?:pci|gdpr|hipaa)(?:[- ]dss)?\\s+compliant|soc\\s*2|iso\\s*27001|fully secure|secure payments?)${E}`),
  ]],
  ["autopilot and real-time claims", [
    re(`${B}(?:auto-?pilot|real[- ]?time)${E}`),
  ]],
  // R6: that the product runs the business by itself
  ["autonomy claims", [
    re(`${B}(?:fully[- ]automated|fully[- ]automatic|all automated|everything(?:'s| is)? automated|runs? (?:it|your business|by )?itself|running itself|runs? on its own|on its own|hands[- ]?free|hands[- ]off|set[- ](?:it[- ])?and[- ]forget(?:[- ]it)?|without lifting a finger|while you sleep|in your sleep)${E}`),
  ]],
];
/** The first claim one class (or, with no class named, any class) finds in any of the texts, as "class: match". */
function claimIn(texts: string[], only?: string): string | undefined {
  for (const t of texts) {
    for (const [what, patterns] of CLAIM_CLASSES) {
      if (only && what !== only) continue;
      for (const p of patterns) {
        const m = t.match(p);
        if (m) return `${what}: "${m[0]}"`;
      }
    }
  }
  return undefined;
}

describe.each(SCHEMES)("P238 R3 to R5 (D-331): no claim of any class anywhere on the page, served over %s", (s) => {
  beforeEach(() => serve(s));
  for (const [what] of CLAIM_CLASSES) {
    // R5-7: each class's test runs that class's patterns only
    it(`no ${what}, in the text or in any attribute`, async () => {
      await renderSlash();
      expect(claimIn(readings(), what), `the page makes ${what} nothing backs`).toBeUndefined();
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

/**
 * R5-1: the hero types each word from empty to full, holds it, deletes it to empty, then types the next, and after the
 * last word starts the first again. This is every state it shows, in order, for one word.
 */
function typingStates(word: string): string[] {
  const states: string[] = [];
  for (let i = 1; i <= word.length; i++) states.push(word.slice(0, i));
  for (let i = word.length - 1; i >= 0; i--) states.push(word.slice(0, i));
  return states;
}
describe("P238 R4-1 / R5-1: the hero's typed words", () => {
  it("every word in the typed list is free of every class", () => {
    expect(HERO_WORDS.length, "the hero has no typed words").toBeGreaterThan(0);
    for (const word of HERO_WORDS) expect(claimIn([norm(word)]), `the typed word "${word}"`).toBeUndefined();
  });
  it("over a cycle and a half the h1 shows exactly the typed states, word by word, and wraps to the first word", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      render(<Home />);
      const h1 = screen.getByRole("heading", { level: 1 });
      const typed = () => norm(h1.textContent ?? "").replace(/^Run your business ?with ?/, "");
      expect(typed(), "the hero starts with a word already typed").toBe("");
      const { speed, pause } = HERO_TYPING;
      // the budget is the hook's own timing: typing at speed, the pause, deleting at half speed, then the next word
      const cycle = HERO_WORDS.reduce((ms, w) => ms + w.length * speed + pause + w.length * (speed / 2) + speed, 0);
      const seen: string[] = [typed()];
      let seenAtCycle = -1;
      let firstLetterAgain = false;
      for (let t = 10; t <= cycle * 1.5; t += 10) {
        act(() => { vi.advanceTimersByTime(10); });
        const now = typed();
        if (seen.at(-1) !== now) seen.push(now);
        if (t === cycle) seenAtCycle = seen.length;
        if (t === cycle + speed) firstLetterAgain = now === HERO_WORDS[0][0];
      }
      // at the timing it states: after exactly one cycle every state of every word has been shown (the last word deleted
      // to empty), and one letter's time later the first word's first letter is typed
      const oneCycle = 1 + HERO_WORDS.reduce((n, w) => n + typingStates(w).length, 0);
      expect(seenAtCycle, "the hero does not keep the timing it states (HERO_TYPING)").toBe(oneCycle);
      expect(firstLetterAgain, "the first word did not start again one letter after the cycle").toBe(true);
      // the hero starts empty; each word's states then end on "" again, before the next word's first letter
      const expected = ["", ...[...HERO_WORDS, ...HERO_WORDS].flatMap(typingStates)];
      expect(seen.length, "the hero stopped typing").toBeGreaterThan(expected.length / 2);
      expect(seen, "the hero showed a state that is not the next one of its words").toEqual(expected.slice(0, seen.length));
      expect(seen.includes(HERO_WORDS[0]) && seen.lastIndexOf(HERO_WORDS[0]) > seen.indexOf(HERO_WORDS.at(-1)!), "the hero did not wrap to its first word").toBe(true);
      expect(claimIn(seen.map(norm)), "a state the hero showed").toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("P238 R4-6 / R5-4: the head (every string of the layout's metadata and of the web app manifest, and the layout's <meta> tags)", () => {
  const strings = (v: unknown): string[] =>
    typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Record<string, unknown>).flatMap(strings) : [];
  it("no class in any string of the metadata or the manifest", async () => {
    const { metadata, viewport } = await import("../layout");
    const { default: manifest } = await import("../manifest");
    const head = [...strings(metadata), ...strings(viewport), ...strings(manifest())];
    expect(head.length, "no head text was read").toBeGreaterThan(10);
    expect(claimIn(head.map(norm)), "the head makes a claim").toBeUndefined();
  });
  it("no class in the layout's own <meta> tags (name and content, read from its source)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const source = readFileSync(join(__dirname, "../layout.tsx"), "utf8");
    const metas = [...source.matchAll(/<meta\b[^>]*>/g)].flatMap((m) => [...m[0].matchAll(/(?:name|content|property)="([^"]*)"/g)].map((a) => a[1]));
    expect(metas.length, "no <meta> tag was read").toBeGreaterThan(0);
    expect(claimIn(metas.map(norm)), "a <meta> tag makes a claim").toBeUndefined();
  });
});

describe("P238 R4 / R5: the classes themselves", () => {
  it("control: no class matches the phrases the page's copy is made of (a statement about the classes, not the copy's truth)", () => {
    for (const fine of [
      "6 Core Engines", "Live in 3 steps", "in three steps", "Six engines. One platform.", "Admin", "Amin", "Monday",
      "Spend less of your day on operations and more on your customers.", "TTD Local currency", "Sign up", "a 2xl heading",
      "Create your account", "Max", "the 3 steps", "01Create your account", "Go live", "lead scoring and lead capture",
      "Products, quotes, invoices, and recurring billing", "/icons/icon-72x72.png", "72x72", "Faster checkout", "more bookings",
      // R6: automation words the autonomy class leaves alone
      "pre-configures everything automatically", "automated follow-ups", "your first automated workflow", "automate your daily operations",
      "Start accepting bookings, sending invoices, and managing clients.", "your own domain", "on its way",
    ]) {
      expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
    }
  });
  // R5-7: every example the reviews named, each caught by its own class
  for (const [what, claims] of [
    ["social proof", ["Trusted by Caribbean businesses", "Join 500+ companies", "Trusted.", "Reviewed by owners", "Featured in the Gazette", "Our beloved tool", "Owners love it", "Loves by businesses", "A growing community", "“It changed how I run my shop” — Maria", "Teams rely on us", "Thousands use KeyFlowOS", "Our customers say it works", "As seen on TV", "As featured in Forbes", "Partnered with Visa", "Backed by investors", "Recommended by accountants", "Endorsed by the chamber", "A favourite of salons", "Owners swear by it", "Rated on Trustpilot", "Top-rated on G2", "“It changed everything,” says Maria", "Maria, salon owner: “It changed everything”"]],
    ["user counts", ["Used by hundreds of entrepreneurs", "Chosen by thousands", "1,200 businesses", "500 owners", "10k users", "2.5k customers", "five hundred businesses", "twenty-five companies", "forty shops", "dozens of teams", "a dozen firms", "a thousand brands", "a million vendors", "10k+ sellers", "2m+ salons", "hundred-plus restaurants"]],
    ["time claims", ["Set up in under five minutes", "a five-minute setup", "a 5-minute setup", "ninety seconds", "12 months", "3 years", "15m to go live", "Reply in 5-10 min", "in no time", "within moments", "overnight", "minutes, not hours", "half an hour", "a few minutes", "Done in ٥ minutes", "Done in ５ minutes", "set up in minutes", "paid in seconds", "within the hour", "same-day payouts", "by lunchtime", "instantly", "in a flash", "in a snap", "in an instant", "in a heartbeat", "in moments", "in mere minutes", "a handful of minutes"]],
    ["time saved and benefits", ["Save hours every week", "free up your time", "win back hours", "reclaim your weekends and time", "saving you hours", "cut admin time", "get hours back", "get paid faster", "fewer no-shows", "less time on admin"]],
    ["multipliers and growth", ["Get paid 2x faster", "x2 revenue", "×3 bookings", "3 times faster", "ten times more", "2 to 3 times faster", "twice as fast", "twice the bookings", "double your bookings", "double the revenue", "triple your revenue", "revenue doubled", "bookings tripled", "a threefold rise", "a ten-times return", "triple-digit growth", "a 5-fold increase"]],
    ["ratings and ratios", ["Rated 4.9/5", "4.8 out of 5", "five out of five", "4.9 of 5", "a 4.9 rating", "9/10", "5 stars", "a 5-star app", "four-and-a-half stars", "★★★★★", "9 out of 10 owners", "three of four shops", "one in five users", "most owners", "half of all salons", "half the time", "cut admin in half"]],
    ["always-on claims", ["works 24/7", "24-7 support", "24x7", "24×7", "round-the-clock", "around the clock", "twenty-four seven", "never down", "never goes down", "never sleeps", "zero downtime", "no downtime", "always on", "always available", "nonstop", "day and night"]],
    ["percentages", ["Cut costs by 30 %", "50 per cent less", "40 percent more", "９０％ automated", "9 in 10 owners", "nine in ten", "30pc less", "20 pct more"]],
    ["superlatives and awards", ["#1 platform", "the No. 1 choice", "number one in the Caribbean", "best-in-class", "the best tool", "award-winning", "industry-leading", "market-leading", "the leading platform", "world-class", "unmatched", "guaranteed results"]],
    ["security and compliance claims", ["bank-grade security", "military-grade encryption", "PCI compliant", "PCI-DSS compliant", "GDPR compliant", "HIPAA compliant", "SOC 2", "ISO 27001", "fully secure", "Secure Payments"]],
    ["autopilot and real-time claims", ["Go live on autopilot", "audience segmentation on autopilot", "Your business, on autopilot.", "Business Autopilot", "real-time business intelligence", "all in real-time", "realtime"]],
    ["autonomy claims", ["fully automated", "Fully-automated invoicing", "managing clients — all automated.", "it runs itself", "Your business runs itself", "a shop running itself", "hands-free bookings", "hands free", "set and forget", "set-it-and-forget-it", "it works on its own", "without lifting a finger", "while you sleep", "paid in your sleep", "everything is automated", "hands-off operations"]],
  ] as const) {
    it(`${what}: every named example is caught by this class`, () => {
      for (const c of claims) expect(claimIn([norm(c)], what), `"${c}" was not caught as ${what}`).toBeTruthy();
    });
  }
  it("R5-5: format characters are read through: zero-width characters, a soft hyphen, bidi marks, text split across nodes", () => {
    expect(claimIn([norm("Jo​in us")]), "a zero-width space").toBeTruthy();
    expect(claimIn([norm("tru­sted")]), "a soft hyphen").toBeTruthy();
    expect(claimIn([norm("tru‎sted")]), "a left-to-right mark").toBeTruthy();
    expect(claimIn([norm("auto⁠pilot")]), "a word joiner").toBeTruthy();
    render(<p><span>Jo</span><span>in 500+ owners</span></p>);
    expect(readings()[0], "the browser's own join").toMatch(/Join 500\+ owners/);
    expect(claimIn(readings())).toBeTruthy();
  });
  it("R5-3 / R5-6: data-* and other attributes are read; script, style, noscript and template text is not", () => {
    render(
      <div>
        <span data-tagline="Trusted by 500 businesses" />
        <script>{"var x = 'Trusted by 500 businesses'"}</script>
        <style>{".a::after { content: 'Trusted' }"}</style>
        <noscript>Trusted by thousands</noscript>
      </div>,
    );
    const all = readings();
    expect(all.some((r) => r === "Trusted by 500 businesses"), "a data-* attribute was not read").toBe(true);
    expect(all.slice(0, 2).some((r) => /Trusted/.test(r)), "unshown text was read").toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// R6: the approved copy (an allow-list), with the classes as a second net
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Each shown text node, read as the classes read text (norm), empty ones left out, in order. R8: the hero's typed word
 * (the text directly in the h1's typed span, which changes every 80 ms) is not one of them: it is read on its own
 * (typedWordNow, which must be part of an approved word) and its words are pinned exactly (APPROVED_HERO_WORDS).
 */
function shownTextNodes(): string[] {
  const typedSpan = document.querySelector("h1 span:last-of-type");
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(UNSHOWN) || (typedSpan && n.parentNode === typedSpan) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const out: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = norm(n.textContent ?? "");
    if (t) out.push(t);
  }
  return out;
}
/** Each attribute value that is not markup, in order (as readings() reads them). */
function copyAttributes(): string[] {
  return [...document.body.querySelectorAll("*")].flatMap((el) =>
    [...el.attributes].filter((a) => !MARKUP_ATTRIBUTES.has(a.name.toLowerCase()) && a.value.trim() !== "").map((a) => norm(a.value)));
}
/** What is in `got` and not in `approved`, and what is in `approved` and not in `got`. */
function difference(got: readonly string[], approved: readonly string[]) {
  return { unapproved: got.filter((g) => !approved.includes(g)), notRendered: approved.filter((a) => !got.includes(a)) };
}
const expectedText = (s: (typeof SCHEMES)[number]) => {
  if (s === "http") return [...APPROVED_TEXT];
  const at = APPROVED_TEXT.indexOf("Local currency") + 1;
  return [...APPROVED_TEXT.slice(0, at), ...HTTPS_ONLY_TEXT, ...APPROVED_TEXT.slice(at)];
};

describe.each(SCHEMES)("P238 R6: the page says only its approved copy, and all of it, served over %s", (s) => {
  beforeEach(() => serve(s));
  it("every shown text node is approved, every approved line is shown, in the page's order (R7: the layout's body around the page)", async () => {
    await renderSlash();
    const got = shownTextNodes();
    expect(difference(got, expectedText(s)), "a rendered line is not approved, or an approved line is gone").toEqual({ unapproved: [], notRendered: [] });
    expect(got, "the approved lines are not shown in the approved order").toEqual(expectedText(s));
    // R8: the typed word, read on its own, is part of an approved word ("" before the first letter)
    const typed = typedWordNow();
    expect(HERO_WORDS.some((w) => w.startsWith(typed)), `the hero typed "${typed}"`).toBe(true);
  });
  // R8 (review A F1): the read does not depend on how far the hero has typed. It types a letter every 80 ms in real
  // time, so on a loaded runner the partial word ("c", "cl") was read as a line; read after 170 ms and 900 ms of typing,
  // the page's lines are still exactly the approved ones, and the typed word is a prefix of an approved word
  for (const typedFor of [170, 900]) {
    it(`R8: after ${typedFor} ms of typing, the lines are still exactly the approved ones, and the typed word is part of an approved word`, async () => {
      await renderSlash();
      await act(async () => { await new Promise((r) => setTimeout(r, typedFor)); });
      const got = shownTextNodes();
      expect(difference(got, expectedText(s)), `after ${typedFor} ms`).toEqual({ unapproved: [], notRendered: [] });
      expect(got).toEqual(expectedText(s));
      const typed = typedWordNow();
      expect(HERO_WORDS.some((w) => w.startsWith(typed)), `the hero typed "${typed}"`).toBe(true);
      expect(typed.length, `after ${typedFor} ms the hero has typed something`).toBeGreaterThan(0);
    });
  }
  it("every attribute that is not markup is approved", async () => {
    await renderSlash();
    expect(copyAttributes()).toEqual([...APPROVED_ATTRIBUTES]);
  });
  it(s === "http" ? 'control: over http, "SSL Encrypted" is not shown' : 'control: over https, "SSL Encrypted" is shown, after "Local currency"', async () => {
    await renderSlash();
    expect(shownTextNodes().includes("SSL Encrypted")).toBe(s === "https");
  });
  it("R7: the install prompt, once shown (the browser offers an install, two seconds pass), says only its approved copy", async () => {
    await renderSlash();
    const before = shownTextNodes();
    const attrsBefore = copyAttributes();
    const offer = Object.assign(new Event("beforeinstallprompt"), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: "dismissed", platform: "web" }) });
    await act(async () => { window.dispatchEvent(offer); await new Promise((r) => setTimeout(r, 2100)); });
    // the hero types its word on a timer meanwhile: only what is outside the h1 is compared
    const heading = document.querySelector("h1");
    const remaining = [...before];
    const added = shownTextNodesOutside(heading).filter((t) => { const i = remaining.indexOf(t); if (i === -1) return true; remaining.splice(i, 1); return false; });
    expect(screen.getByText("Install KEYFLOWOS"), "the install prompt did not show").toBeTruthy();
    expect(added).toEqual([...APPROVED_PWA_TEXT]);
    const attrsLeft = [...attrsBefore];
    expect(copyAttributes().filter((a) => { const i = attrsLeft.indexOf(a); if (i === -1) return true; attrsLeft.splice(i, 1); return false; })).toEqual([...APPROVED_PWA_ATTRIBUTES]);
  }, 15_000);
});

describe("P238 R6: the hero's words and the head are approved, exactly", () => {
  const strings = (v: unknown): string[] =>
    typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Record<string, unknown>).flatMap(strings) : [];
  it("the hero types only the approved words, in order", () => {
    expect([...HERO_WORDS]).toEqual([...APPROVED_HERO_WORDS]);
  });
  it("every string of the metadata, the viewport and the manifest", async () => {
    const { metadata, viewport } = await import("../layout");
    const { default: manifest } = await import("../manifest");
    expect(strings(metadata), "the metadata").toEqual([...APPROVED_METADATA]);
    expect(strings(viewport), "the viewport").toEqual([...APPROVED_VIEWPORT]);
    expect(strings(manifest()), "the manifest").toEqual([...APPROVED_MANIFEST]);
  });
  it("R7: the layout's own <meta> and <title> elements, read from its syntax tree (any quoting, any expression)", async () => {
    expect(layoutHeadStrings()).toEqual([...APPROVED_LAYOUT_META]);
  });
  it("R7: the head reader sees single-quoted, expression and template props, and a <title>'s text", () => {
    expect(headStringsOf(`export default function L(){ return (<head><meta name='a' content={"b"} /><meta property={\`c\`} content={x} /><title>T {y}</title></head>); }`))
      .toEqual(["a", "b", "c", "{x}", "T {y}"]);
  });
  it("R7: src/app holds only the files that are rendered or read here (no template.tsx, route group, or image or alt file)", async () => {
    const { readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const entries = readdirSync(join(__dirname, ".."), { withFileTypes: true });
    expect(entries.filter((e) => e.isDirectory() && /^\(.*\)$/.test(e.name)).map((e) => e.name), "a route group shares the / route").toEqual([]);
    expect(entries.filter((e) => e.isFile()).map((e) => e.name).sort()).toEqual([...APPROVED_APP_ROOT_FILES].sort());
  });
  it("R7: no offline or sync claim on / (base or install prompt): the service worker skips the API's origin, so the business data is neither cached nor queued", () => {
    const sw = fs.readFileSync(path.join(__dirname, "../../../public/sw.js"), "utf8");
    expect(sw, "the worker no longer skips cross-origin requests: re-judge the offline copy").toMatch(/if \(url\.origin !== self\.location\.origin\) return;/);
    const tmpl = fs.readFileSync(path.join(__dirname, "../../../../../infrastructure/production.env.template"), "utf8");
    const origin = (k: string) => new URL(tmpl.match(new RegExp(`^${k}=(\\S+)`, "m"))![1]).origin;
    expect(origin("PUBLIC_API_URL"), "the API now shares the app's origin: re-judge the offline copy").not.toBe(origin("APP_URL"));
    // a sync tied to the connection ("Google Calendar sync", P279, is a different claim and stays)
    const OFFLINE_CLAIM = /\bsync\w*\b[^.]*\b(?:reconnect\w*|online|offline)\b|offline support|works? offline|use it offline|available offline/i;
    expect(["Changes will sync when you reconnect.", "Add it, with offline support."].every((t) => OFFLINE_CLAIM.test(t)), "the pattern misses the old copy").toBe(true);
    for (const line of [...APPROVED_TEXT, ...HTTPS_ONLY_TEXT, ...APPROVED_PWA_TEXT]) expect(line, "an offline claim").not.toMatch(OFFLINE_CLAIM);
  });
  it("R7: app/loading.tsx, shown while / loads, says only its approved copy", () => {
    render(<RootLoading />);
    expect(shownTextNodes()).toEqual([...APPROVED_LOADING_TEXT]);
  });
  it("R7 (D-187): the hero's second button reads \"See pricing\" and goes to /pricing (there is no demo)", async () => {
    await renderSlash();
    const link = screen.getByRole("link", { name: "See pricing" });
    expect(link.getAttribute("href")).toBe("/pricing");
    expect(screen.queryByText(/view demo/i)).toBeNull();
  });
  it("the second net: no class in any approved entry", () => {
    const all = [...APPROVED_TEXT, ...HTTPS_ONLY_TEXT, ...APPROVED_ATTRIBUTES, ...APPROVED_HERO_WORDS, ...APPROVED_METADATA, ...APPROVED_VIEWPORT, ...APPROVED_MANIFEST, ...APPROVED_LAYOUT_META, ...APPROVED_PWA_TEXT, ...APPROVED_PWA_ATTRIBUTES, ...APPROVED_LOADING_TEXT];
    for (const entry of all) expect(claimIn([norm(entry)]), `the approved "${entry}"`).toBeUndefined();
  });
  it("step 03 says what the product does, with no autonomy claim", () => {
    render(<Home />);
    expect(screen.getByText("Start accepting bookings, sending invoices, and managing clients.")).toBeTruthy();
    expect(claimIn(readings(), "autonomy claims"), "an autonomy claim on the page").toBeUndefined();
  });
  it("generated content (R7): in every module and stylesheet the page and the layout import, transitively within apps/web/src, no CSS `content` with text, no content-[…] utility and no [content:…] property", async () => {
    // jsdom applies no stylesheet (Tailwind's CSS is not built in the test run), so the computed ::before and ::after
    // content cannot be read there; the sources are read instead
    const files = importClosure(["page.tsx", "layout.tsx"]);
    expect(files.some((f) => f.endsWith("globals.css")), "the closure did not reach globals.css").toBe(true);
    expect(files.some((f) => f.endsWith("hero-words.ts")), "the closure did not reach hero-words.ts").toBe(true);
    const { readFileSync } = await import("node:fs");
    const found: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      if (f.endsWith(".css")) {
        for (const m of text.matchAll(/(?<![\w-])content\s*:\s*([^;}]*)/g)) if (!/^(?:''|""|none|normal)$/.test(m[1].trim())) found.push(`${f}: content: ${m[1].trim()}`);
      } else {
        for (const m of text.matchAll(/(?<![\w-])content-\[[^\]]*\]|\[content:[^\]]*\]/g)) found.push(`${f}: ${m[0]}`);
      }
    }
    expect(found).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// R7 helpers
// ---------------------------------------------------------------------------------------------------------------------

/** `/` as it is served: the real RootLayout's body (offline banner, providers with the toaster and install prompt) around Home. */
async function renderSlash() {
  const tree = (await RootLayout({ children: <Home /> })) as React.ReactElement<{ children: React.ReactNode }>;
  const body = (React.Children.toArray(tree.props.children) as React.ReactElement<{ children: React.ReactNode }>[]).find((c) => c.type === "body");
  expect(body, "the layout renders no <body>").toBeTruthy();
  render(<>{body!.props.children}</>);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
/** The shown text nodes outside an element (the h1, which types its word on a timer). */
function shownTextNodesOutside(outside: Element | null): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(UNSHOWN) || (outside && outside.contains(n)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const out: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { const t = norm(n.textContent ?? ""); if (t) out.push(t); }
  return out;
}
/** Every attribute of every <meta> and <title> JSX element in a source, and a title's text, as written. */
function headStringsOf(source: string): string[] {
  const sf = ts.createSourceFile("layout.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const valueOf = (init: ts.JsxAttributeValue | undefined): string => {
    if (!init) return "true";
    if (ts.isStringLiteral(init)) return init.text;
    if (ts.isJsxExpression(init) && init.expression) {
      const e = init.expression;
      if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
      return `{${e.getText(sf)}}`;
    }
    return init.getText(sf);
  };
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
    if (opening && ["meta", "title"].includes(opening.tagName.getText(sf))) {
      for (const p of opening.attributes.properties) out.push(ts.isJsxAttribute(p) ? valueOf(p.initializer) : `{...${p.getText(sf)}}`);
      if (ts.isJsxElement(node)) {
        const text = node.children.map((c) => (ts.isJsxText(c) ? c.getText(sf) : ts.isJsxExpression(c) ? `{${c.expression?.getText(sf) ?? ""}}` : c.getText(sf))).join("").replace(/\s+/g, " ").trim();
        if (text) out.push(text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}
function layoutHeadStrings(): string[] {
  return headStringsOf(fs.readFileSync(path.join(__dirname, "../layout.tsx"), "utf8"));
}
/** The modules and stylesheets the given src/app files import, transitively, within apps/web/src. */
function importClosure(entries: string[]): string[] {
  const SRC = path.join(__dirname, "..", "..");
  const seen = new Set<string>();
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
    if (!base) return null;
    for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (file.endsWith(".css")) return;
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const target = resolve(file, m[1] ?? m[2] ?? m[3]);
      if (target) walk(target);
    }
  };
  for (const e of entries) walk(path.join(__dirname, "..", e));
  return [...seen];
}
/** R8: the word the hero has typed so far (the text of the h1's typed span; "" before the first letter). */
function typedWordNow(): string {
  const span = document.querySelector("h1 span:last-of-type");
  expect(span, "the hero has no typed span").toBeTruthy();
  return [...span!.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("").trim();
}
