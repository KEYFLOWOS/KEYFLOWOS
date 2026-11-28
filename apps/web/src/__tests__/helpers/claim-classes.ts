/**
 * The classes of claim nothing in the product backs (D-303 true-only, D-330, D-331, D-337), and the readings of a
 * rendered page they are run over: its shown text as shown, its shown text with word boundaries kept, and every
 * attribute that is not markup.
 *
 * P319 R1: copied verbatim from P238 R5's homepage spec (`apps/web/src/app/__tests__/homepage-true-only.test.tsx` on
 * `pkt/V1-HOMEPAGE-TRUE-ONLY` at 89073bd5), which defines them inline (P238 R5 widened them: superlatives, hyphenated
 * digit and unit, number-less time and user base, every non-markup attribute, no script or style text). P336 makes
 * this the one list both specs import. Their own tests are claim-classes.test.tsx.
 */
/**
 * R4-5 / R5-5: text as a reader meets it: NFKC (fullwidth digits and ％), with every format character (\p{Cf}: zero-width
 * spaces and joiners, soft hyphens, bidi marks) removed.
 */
export const norm = (s: string) => s.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();
/**
 * R5-3: the attributes that are markup, not copy (never shown or spoken as words). Every other attribute is read,
 * data-* and aria-* included.
 */
export const MARKUP_ATTRIBUTES = new Set([
  "class", "style", "href", "src", "srcset", "sizes", "d", "viewbox", "xmlns", "id", "role", "type", "width", "height",
  "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "decoding", "loading", "target", "rel", "for",
  "tabindex", "aria-hidden", "aria-controls", "aria-labelledby", "aria-describedby", "aria-expanded", "aria-selected",
  "aria-current", "aria-busy", "data-nimg", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "points",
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
export function readings(): string[] {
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
export const spoken = () => readings()[1];

// Word boundaries that also hold for non-ASCII letters and digits (\b is ASCII-only, so "٥ minutes" would slip past).
export const B = String.raw`(?<![\p{L}\p{Nd}_])`;
export const E = String.raw`(?![\p{L}\p{Nd}_])`;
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
 * R3 to R5: the classes of claim nothing on the page backs. None has a false positive on true copy (pinned by the control in
 * claim-classes.test.tsx), so none is scoped. Plain "faster" and "more bookings" are not classes (R5-2: they are not a
 * figure and would catch true copy).
 */
export const CLAIM_CLASSES: Array<[string, RegExp[]]> = [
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
    re(`${B}(?:in no time|within (?:moments|seconds|minutes|the hour)|overnight|minutes,?\\s+not\\s+hours|in (?:mere )?(?:minutes|seconds|moments)|same-day|by lunchtime|instantly|in an? (?:flash|snap|instant|heartbeat)|a handful of minutes)${E}`),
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
];
/** The first claim one class (or, with no class named, any class) finds in any of the texts, as "class: match". */
export function claimIn(texts: string[], only?: string): string | undefined {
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
