/**
 * P302 R1: every web caller's sanitize-html use, in one place, so each one's output can be pinned
 * (src/lib/__tests__/sanitize-callers.test.ts). The options are the callers' own, unchanged.
 */
import sanitizeHtml from "sanitize-html";

/** Documents (documents/[instanceId]): the tags and attributes a document section may keep. */
export const DOCUMENT_SANITIZE_CONFIG = {
  allowedTags: [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "br", "hr",
    "strong", "b", "em", "i", "u", "s", "sub", "sup",
    "ul", "ol", "li",
    "blockquote", "pre", "code",
    "a",
    "table", "thead", "tbody", "tr", "th", "td",
    "span", "div",
    "img",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel", "title"],
    img: ["src", "alt", "title"],
    th: ["colspan", "rowspan", "style"],
    td: ["colspan", "rowspan", "style"],
    span: ["style"],
    div: ["style"],
  },
};

/** The email editor's preview (marketing/email-editor): sanitize-html's defaults. */
export function sanitizeEmailPreview(html: string): string {
  return sanitizeHtml(html);
}

/** A document section as shown (documents/[instanceId]). */
export function sanitizeDocumentHtml(html: string): string {
  return sanitizeHtml(html, DOCUMENT_SANITIZE_CONFIG);
}

/** An imported document (documents/[instanceId]): a Google Docs export wraps its content in <html><body>; the body is kept. */
export function sanitizeImportedDocumentHtml(html: string): string {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const inner = bodyMatch ? bodyMatch[1] : html;
  return sanitizeHtml(inner, DOCUMENT_SANITIZE_CONFIG);
}

/** A document's print view (documents/[instanceId]): a whole page, written into a new window. */
export function sanitizeDocumentPrintHtml(html: string): string {
  return sanitizeHtml(html, {
    ...DOCUMENT_SANITIZE_CONFIG,
    enforceHtmlBoundary: false,
    allowedTags: [...DOCUMENT_SANITIZE_CONFIG.allowedTags, "html", "head", "body", "title", "meta"],
  });
}

/**
 * A public site's custom HTML block (site/_components/presence-renderer): operator-supplied HTML on the public page.
 * Scripts, event handlers, javascript: URLs, form/iframe/object/embed elements are stripped.
 */
export function sanitizeCustomHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "h5", "h6", "p", "blockquote", "ul", "ol", "li", "br", "hr",
      "strong", "em", "b", "i", "u", "s", "code", "pre", "a", "img", "figure", "figcaption",
      "div", "span", "section", "article", "table", "thead", "tbody", "tr", "td", "th",
    ],
    allowedAttributes: {
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      "*": ["class"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesAppliedToAttributes: ["href", "src"],
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
  });
}
