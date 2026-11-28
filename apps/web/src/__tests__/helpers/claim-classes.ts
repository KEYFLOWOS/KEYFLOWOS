/**
 * The classes of claim nothing in the product backs (D-303 true-only, D-330, D-331), and the readings of a rendered
 * page they are run over: its text as shown, its text with word boundaries kept, and each text attribute.
 *
 * P319: copied verbatim from P238 R4's homepage spec (`apps/web/src/app/__tests__/homepage-true-only.test.tsx` on
 * `pkt/V1-HOMEPAGE-TRUE-ONLY` at 30c440f4), which defines them inline and is not merged yet. P238 R4 is the round that
 * widened them; when both land, the homepage spec imports these from here and its inline copy goes (one list).
 */
/** R4-5: text as a reader meets it: NFKC (fullwidth digits and ％), no zero-width or soft-hyphen characters. */
export const norm = (s: string) => s.normalize("NFKC").replace(/[​-‍﻿­]/g, "").replace(/\s+/g, " ").trim();
/**
 * Everything the rendered page says, as separate readings (R4-3, R4-5):
 *   - its text nodes joined as the browser shows them (no separator: "Jo" + "in" is "Join");
 *   - its text nodes joined with spaces (so adjacent elements keep their word boundaries: no "CardJoin");
 *   - every alt, aria-label, aria-description, title, placeholder and content attribute, each on its own.
 */
export function readings(): string[] {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  const attrs = [...document.querySelectorAll("*")].flatMap((el) =>
    ["alt", "aria-label", "aria-description", "title", "placeholder", "content"].map((a) => el.getAttribute(a)).filter((v): v is string => !!v));
  return [parts.join(""), parts.join(" "), ...attrs].map(norm);
}
/** The text nodes joined with spaces (a reading the controls look for the page's copy in). */
export const spoken = () => readings()[1];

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
export const CLAIM_CLASSES: Array<[string, RegExp[]]> = [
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
export function claimIn(texts: string[]): string | undefined {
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
