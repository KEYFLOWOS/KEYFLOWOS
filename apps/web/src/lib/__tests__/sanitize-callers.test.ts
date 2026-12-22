/**
 * P302 R1 (review A, MINOR; the ruling: sanitize-html to the latest 2.x with no advisory open): every web caller's
 * sanitised output, pinned on a corpus of ordinary markup and known XSS shapes, for each caller's own options
 * (src/lib/sanitize.ts holds them; each caller uses it). Against 2.17.3 the corpus differs in four rows, each one an
 * advisory 2.18.x closes: `<xmp>` passed its raw `<script>` through (GHSA-rpr9-rxv7-x643, critical); a literal
 * `</textarea/>` close hid the rest of the input (GHSA-jxwj-j7wr-gfrw: 2.18.2 keeps the img and strips its onerror);
 * and (R2, review A INFO) two `<![CDATA[` rows: outside SVG and MathML a browser reads `<![CDATA[` as a bogus comment
 * that ends at the first `>`, and 2.18.2 now reads it the same way (GHSA-2rjc-9xvg-45j7), so what follows that `>` is
 * sanitised as markup (the img kept, its onerror stripped) and the stray `]]>` is escaped text, where 2.17.3 dropped
 * the whole section. A CDATA section with no `>` inside reads the same on both. Every other row is the same on both
 * versions, so the upgrade changes no caller's allowed tags or attributes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  sanitizeEmailPreview, sanitizeDocumentHtml, sanitizeImportedDocumentHtml, sanitizeDocumentPrintHtml, sanitizeCustomHtml,
} from "../sanitize";

const CALLERS = [
  ["the email editor's preview", sanitizeEmailPreview],
  ["a document section", sanitizeDocumentHtml],
  ["an imported document", sanitizeImportedDocumentHtml],
  ["a document's print view", sanitizeDocumentPrintHtml],
  ["a site's custom HTML block", sanitizeCustomHtml],
] as const;

/** [input, the output of each caller, in CALLERS' order] */
const CORPUS: Array<[string, string[]]> = [
  ["<p>Hello <strong>world</strong></p>",
    ["<p>Hello <strong>world</strong></p>", "<p>Hello <strong>world</strong></p>", "<p>Hello <strong>world</strong></p>", "<p>Hello <strong>world</strong></p>", "<p>Hello <strong>world</strong></p>"]],
  ["<script>alert(1)</script><p>x</p>",
    ["<p>x</p>", "<p>x</p>", "<p>x</p>", "<p>x</p>", "<p>x</p>"]],
  ["<img src=x onerror=alert(1)>",
    ["", "<img src=\"x\" />", "<img src=\"x\" />", "<img src=\"x\" />", "<img src=\"x\" />"]],
  ["<a href=\"javascript:alert(1)\">x</a>",
    ["<a>x</a>", "<a>x</a>", "<a>x</a>", "<a>x</a>", "<a>x</a>"]],
  ["<xmp><script>alert(1)</script></xmp>",
    ["", "", "", "", ""]],
  ["<a href=\"https://e.com\" target=\"_blank\" rel=\"noopener\" title=\"t\" onclick=\"x\">l</a>",
    ["<a href=\"https://e.com\" target=\"_blank\">l</a>", "<a href=\"https://e.com\" target=\"_blank\" rel=\"noopener\" title=\"t\">l</a>", "<a href=\"https://e.com\" target=\"_blank\" rel=\"noopener\" title=\"t\">l</a>", "<a href=\"https://e.com\" target=\"_blank\" rel=\"noopener\" title=\"t\">l</a>", "<a href=\"https://e.com\" target=\"_blank\" rel=\"noopener\">l</a>"]],
  ["<table><tr><td colspan=\"2\" style=\"color:red;background:url(javascript:x)\">c</td></tr></table>",
    ["<table><tr><td>c</td></tr></table>", "<table><tr><td colspan=\"2\" style=\"color:red;background:url(javascript:x)\">c</td></tr></table>", "<table><tr><td colspan=\"2\" style=\"color:red;background:url(javascript:x)\">c</td></tr></table>", "<table><tr><td colspan=\"2\" style=\"color:red;background:url(javascript:x)\">c</td></tr></table>", "<table><tr><td>c</td></tr></table>"]],
  ["<span style=\"color: red\">s</span><div style=\"position:fixed\">d</div>",
    ["<span>s</span><div>d</div>", "<span style=\"color:red\">s</span><div style=\"position:fixed\">d</div>", "<span style=\"color:red\">s</span><div style=\"position:fixed\">d</div>", "<span style=\"color:red\">s</span><div style=\"position:fixed\">d</div>", "<span>s</span><div>d</div>"]],
  ["<iframe src=\"https://e.com\"></iframe><form action=\"javascript:x\"><input></form>",
    ["", "", "", "", ""]],
  ["<textarea/></textarea/><img src=x onerror=alert(1)>",
    ["", "<img src=\"x\" />", "<img src=\"x\" />", "<img src=\"x\" />", "<img src=\"x\" />"]],
  ["<svg><animate attributeName=\"href\" values=\"javascript:alert(1)\"/></svg>",
    ["", "", "", "", ""]],
  ["<meta http-equiv=\"refresh\" content=\"0;url=javascript:alert(1)\">",
    ["", "", "", "<meta />", ""]],
  ["<html><head><title>T</title></head><body><h1>Doc</h1></body></html>",
    ["T<h1>Doc</h1>", "T<h1>Doc</h1>", "<h1>Doc</h1>", "<html><head><title>T</title></head><body><h1>Doc</h1></body></html>", "T<h1>Doc</h1>"]],
  ["<a href=\"//evil.com\">p</a><img src=\"data:image/png;base64,AAA\">",
    ["<a href=\"//evil.com\">p</a>", "<a href=\"//evil.com\">p</a><img />", "<a href=\"//evil.com\">p</a><img />", "<a href=\"//evil.com\">p</a><img />", "<a>p</a><img />"]],
  ["<p class=\"x\" id=\"y\">c</p><section><figure><figcaption>f</figcaption></figure></section>",
    ["<p>c</p><section><figure><figcaption>f</figcaption></figure></section>", "<p>c</p>f", "<p>c</p>f", "<p>c</p>f", "<p class=\"x\">c</p><section><figure><figcaption>f</figcaption></figure></section>"]],
  ["<noscript><p title=\"</noscript><img src=x onerror=alert(1)>\"></noscript>",
    ["<p></p>", "<p></p>", "<p></p>", "<p></p>", "<p></p>"]],
  ["<style>body{}</style><p>after</p>",
    ["<p>after</p>", "<p>after</p>", "<p>after</p>", "<p>after</p>", "<p>after</p>"]],
  ["<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a><img src=\"https://e.com/a.png\" width=\"10\" height=\"10\" alt=\"a\">",
    ["<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a>", "<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a><img src=\"https://e.com/a.png\" alt=\"a\" />", "<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a><img src=\"https://e.com/a.png\" alt=\"a\" />", "<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a><img src=\"https://e.com/a.png\" alt=\"a\" />", "<a href=\"mailto:a@b.c\">m</a><a href=\"tel:+1868\">t</a><img src=\"https://e.com/a.png\" width=\"10\" height=\"10\" alt=\"a\" />"]],
  // R2: CDATA (GHSA-2rjc-9xvg-45j7), one row per caller; the first two changed from 2.17.3 (which gave "" and "<p>after</p>")
  ["<![CDATA[><img src=x onerror=alert(1)>]]>",
    ["]]&gt;", "<img src=\"x\" />]]&gt;", "<img src=\"x\" />]]&gt;", "<img src=\"x\" />]]&gt;", "<img src=\"x\" />]]&gt;"]],
  ["<![CDATA[<img src=x onerror=alert(1)>]]><p>after</p>",
    ["]]&gt;<p>after</p>", "]]&gt;<p>after</p>", "]]&gt;<p>after</p>", "]]&gt;<p>after</p>", "]]&gt;<p>after</p>"]],
  ["<p><![CDATA[a]]>b</p>",
    ["<p>b</p>", "<p>b</p>", "<p>b</p>", "<p>b</p>", "<p>b</p>"]],
];

describe("P302 R1: each web caller's sanitised output", () => {
  CALLERS.forEach(([what, sanitize], k) => {
    it(`${what}: every corpus row, exactly`, () => {
      for (const [input, outputs] of CORPUS) expect(sanitize(input), `${what}: ${JSON.stringify(input)}`).toBe(outputs[k]);
    });
  });
  it("GHSA-rpr9-rxv7-x643: no caller lets <xmp> pass a raw <script> through", () => {
    for (const [what, sanitize] of CALLERS) expect(sanitize("<xmp><script>alert(1)</script></xmp>"), what).not.toMatch(/<script/i);
  });
  it("no output in the corpus keeps a script, an event handler, or a javascript: URL in a link or image", () => {
    for (const [, outputs] of CORPUS) for (const out of outputs) {
      expect(out).not.toMatch(/<script|\son\w+\s*=|(?:href|src)\s*=\s*"\s*javascript:/i);
    }
  });
  it("every caller goes through src/lib/sanitize.ts (none imports sanitize-html itself)", () => {
    const web = join(__dirname, "..", "..");
    for (const [file, uses] of [
      ["app/app/marketing/components/email-editor.tsx", ["sanitizeEmailPreview"]],
      ["components/email/compose-modal.tsx", ["sanitizeEmailPreview"]],
      ["app/app/documents/[instanceId]/page.tsx", ["sanitizeDocumentHtml", "sanitizeImportedDocumentHtml", "sanitizeDocumentPrintHtml"]],
      ["app/site/_components/presence-renderer.tsx", ["sanitizeCustomHtml"]],
    ] as const) {
      const source = readFileSync(join(web, file), "utf8");
      expect(source, `${file} imports sanitize-html itself`).not.toMatch(/from\s+["']sanitize-html["']/);
      for (const name of uses) expect(source, `${file} does not use ${name}`).toMatch(new RegExp(`\\b${name}\\(`));
    }
  });
});
