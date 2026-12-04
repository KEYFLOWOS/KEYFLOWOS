/**
 * D-244 (D-07: token links only), FU-BOOKING-PAY-METHOD-MINORS: the one pay-link check the booking page and
 * OrderConfirmation share. A pay link is the customer's own invoice page, an http(s) or same-site
 * /public/invoice/<token> URL, as the public booking create answers it (invoiceUrl, or depositInvoiceUrl for a
 * deposit). Anything else (another page, another scheme, a malformed token) is never shown or followed.
 */
const TOKEN_INVOICE_URL = /^(https?:\/\/[^/\s]+)?\/public\/invoice\/[A-Za-z0-9_-]+$/;

export function isTokenInvoiceUrl(url: string | undefined): url is string {
  return typeof url === "string" && TOKEN_INVOICE_URL.test(url);
}

/** The valid pay links of a checkout's booking results, in booking order, each once. */
export function tokenPayLinks(refs: ReadonlyArray<{ invoiceUrl?: string }>): string[] {
  return [...new Set(refs.map((r) => r.invoiceUrl).filter(isTokenInvoiceUrl))];
}
