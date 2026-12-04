/**
 * FU-BOOKING-PAY-METHOD-MINORS (D-404 (7); D-07: token links only): one pay-link check, shared by the booking page
 * (which follows a single pay link, D-244) and OrderConfirmation (which shows every pay link, OQ-BPM-01), instead
 * of a copy in each. A pay link is the customer's own http(s) or same-site /public/invoice/<token> page; anything
 * else is never shown or followed. The token-like links are built at run time.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isTokenInvoiceUrl, tokenPayLinks } from "../pay-link";

const ORIGIN = ["https://app", "v95q", "test"].join(".");
const token = (n: number) => ["v95q", "PayLink", String(n), "Abcdefgh"].join("");
const link = (n: number) => `${ORIGIN}/public/invoice/${token(n)}`;

describe("FU-BOOKING-PAY-METHOD-MINORS: the shared pay-link check", () => {
  it("PL-01 takes an http(s) or same-site /public/invoice/<token> link", () => {
    expect(isTokenInvoiceUrl(link(1))).toBe(true);
    expect(isTokenInvoiceUrl(link(1).replace("https:", "http:"))).toBe(true);
    expect(isTokenInvoiceUrl(`/public/invoice/${token(1)}`)).toBe(true);
  });

  it("PL-02 refuses off-site and malformed links", () => {
    const refused: unknown[] = [
      undefined,
      null,
      42,
      "",
      `${["https://pay", "v95q", "test"].join(".")}/checkout/${token(1)}`,
      `//${["elsewhere", "v95q", "test"].join(".")}/public/invoice/${token(1)}`,
      ["javascript", ":void(0)//public/invoice/x"].join(""),
      `${["ftp", "//app.v95q.test"].join(":")}/public/invoice/${token(1)}`,
      `${link(1)}?next=x`,
      `${link(1)}#frag`,
      `${link(1)}/../../elsewhere`,
      `${link(1)}/`,
      `${ORIGIN}/public/invoice/`,
      `${ORIGIN}/public/invoice/a.b`,
      `${ORIGIN}/public/invoice/a%2Fb`,
      `${ORIGIN}/x/public/invoice/${token(1)}`,
      `public/invoice/${token(1)}`,
      ` ${link(1)}`,
      `${link(1)}\n`,
    ];
    for (const url of refused) expect(isTokenInvoiceUrl(url as string | undefined), String(url)).toBe(false);
  });

  it("PL-03 tokenPayLinks keeps the valid links of a booking's results, in order, each once", () => {
    const refs = [
      { bookingId: "a", invoiceUrl: link(1) },
      { bookingId: "b" },
      { bookingId: "c", invoiceUrl: `//${["elsewhere", "v95q", "test"].join(".")}/public/invoice/${token(9)}` },
      { bookingId: "d", invoiceUrl: link(2) },
      { bookingId: "e", invoiceUrl: link(1) },
    ];
    expect(tokenPayLinks(refs)).toEqual([link(1), link(2)]);
    expect(tokenPayLinks([])).toEqual([]);
  });

  it("PL-04 the booking page and OrderConfirmation use this check, not a copy of its pattern", () => {
    const dir = join(__dirname, "..", "..");
    for (const file of ["page.tsx", join("components", "order-confirmation.tsx")]) {
      const src = readFileSync(join(dir, file), "utf8");
      expect(src, file).not.toMatch(/public\\\/invoice/);
      expect(src, file).toMatch(/from "\.\/(components\/)?pay-link"/);
    }
  });
});
