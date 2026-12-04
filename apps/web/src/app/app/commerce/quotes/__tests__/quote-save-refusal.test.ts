/**
 * FU-QUOTE-EDIT-SAVE (hardening round): the words a refused quote save or extension is said in.
 *
 *   QSR-01  RED-BEFORE  a request that never reached the server (any browser's wording, a timeout) is one plain sentence
 *   QSR-02  RED-BEFORE  a 401 says the session expired and to sign in again
 *   QSR-03  RED-BEFORE  "Product not found" names the line it is about, by position and description
 *   QSR-04  RED-BEFORE  Extend has its own sentence and never says "Your changes are still here"
 *   QSR-06  RED-BEFORE  after Cancel (the sheet is gone) the sentence does not say "Your changes are still here"
 *   QSR-05  pin         scope refusal, contact, quote, 409, 400 field messages, 5xx, a client-side refusal, no message
 */
import { describe, it, expect } from "vitest";
import { quoteExtendRefusal, quoteSaveRefusal } from "../quote-save-refusal";

const SCOPE = "Insufficient permissions: revenue requires write access (you have read)";

describe("FU-QUOTE-EDIT-SAVE: the reason a quote save was refused", () => {
  it("QSR-01 RED-BEFORE: a network failure or timeout, in any browser's words, is 'Could not reach the server. Your changes are still here - try again.'", () => {
    for (const error of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "signal is aborted without reason", "The operation was aborted.", "Network error", ""]) {
      expect(quoteSaveRefusal({ error }), error).toBe("Quote not saved. Could not reach the server. Your changes are still here - try again.");
    }
    expect(quoteSaveRefusal(null)).toBe("Quote not saved. Could not reach the server. Your changes are still here - try again.");
  });

  it("QSR-02 RED-BEFORE: a 401 says the session expired", () => {
    expect(quoteSaveRefusal({ error: "Unauthorized", status: 401 })).toBe("Quote not saved. Your session has expired - sign in again.");
  });

  it("QSR-03 (changed in the final round): 'Product not found' names the line by its description, or by its on-screen item number when it has none; no position among the lines sent", () => {
    const answer = { error: "Product not found", status: 404 };
    expect(quoteSaveRefusal(answer, { productLines: [{ item: 2, description: "Sponge" }] })).toBe(
      'Quote not saved: the item picked for "Sponge" is no longer in your catalog. Choose another item for that line, or choose "Select product..." to keep the line without one, then save again.',
    );
    expect(quoteSaveRefusal(answer, { productLines: [{ item: 1, description: "Sponge" }, { item: 3, description: " " }] })).toBe(
      'Quote not saved: an item picked for "Sponge" or Item 3 is no longer in your catalog. Choose another item for that line, or choose "Select product..." to keep the line without one, then save again.',
    );
    expect(quoteSaveRefusal(answer)).toMatch(/^Quote not saved: an item you picked is no longer in your catalog\./);
  });

  it("QSR-06 RED-BEFORE: with the sheet gone (the answer came after Cancel) the sentence is 'Quote not saved.' and the reason: no 'Your changes are still here', no advice about a sheet that is not there", () => {
    const gone = { sheetClosed: true };
    const cases: Array<[{ error: string | null; status?: number }, string]> = [
      [{ error: "Failed to fetch" }, "Quote not saved. Could not reach the server."],
      [{ error: "Internal server error", status: 500 }, "Quote not saved. Something went wrong on our side."],
      [{ error: "", status: 422 }, "Quote not saved."],
      [{ error: "Unauthorized", status: 401 }, "Quote not saved. Your session has expired - sign in again."],
      [{ error: "Contact not found", status: 404 }, "Quote not saved: that customer can't be found (they may have been deleted)."],
      [{ error: "Product not found", status: 404 }, "Quote not saved: an item you picked is no longer in your catalog."],
      [{ error: "The quote changed while it was being edited. Reload it and edit it again.", status: 409 }, "Quote not saved: The quote changed while it was being edited. Reload it and edit it again."],
    ];
    for (const [answer, sentence] of cases) expect(quoteSaveRefusal(answer, gone)).toBe(sentence);
    expect(quoteSaveRefusal({ error: "Product not found", status: 404 }, { sheetClosed: true, productLines: [{ item: 2, description: "Loaf" }] })).toBe(
      'Quote not saved: the item picked for "Loaf" is no longer in your catalog.',
    );
  });

  it("QSR-04 RED-BEFORE: Extend says 'Expiry not extended' and never 'Your changes are still here'", () => {
    const cases: Array<[{ error: string | null; status?: number }, string]> = [
      [{ error: "Failed to fetch" }, "Expiry not extended. Could not reach the server - try again."],
      [{ error: "Internal server error", status: 500 }, "Expiry not extended. Something went wrong on our side - try again in a moment."],
      [{ error: "Unauthorized", status: 401 }, "Expiry not extended. Your session has expired - sign in again."],
      [{ error: SCOPE, status: 403 }, "Expiry not extended: you don't have permission to change quotes. Ask the business owner for Sales write access."],
      [{ error: "This quote has been accepted and can no longer be edited. A changed offer is a new quote.", status: 409 }, "Expiry not extended: This quote has been accepted and can no longer be edited. A changed offer is a new quote."],
      [{ error: null }, "Expiry not extended. Could not reach the server - try again."],
    ];
    for (const [answer, sentence] of cases) {
      expect(quoteExtendRefusal(answer)).toBe(sentence);
      expect(quoteExtendRefusal(answer)).not.toMatch(/changes are still here/i);
    }
  });

  it("QSR-05 pin: the other answers", () => {
    expect(quoteSaveRefusal({ error: SCOPE, status: 403 })).toBe("Quote not saved: you don't have permission to change quotes. Ask the business owner for Sales write access.");
    // Another 403 says nothing about the member's level: the server's words.
    expect(quoteSaveRefusal({ error: "Unable to verify business access", status: 403 })).toBe("Quote not saved: Unable to verify business access");
    expect(quoteSaveRefusal({ error: "Contact not found", status: 404 })).toMatch(/^Quote not saved: that customer can't be found/);
    expect(quoteSaveRefusal({ error: "Quote not found", status: 404 })).toBe("Quote not saved: this quote no longer exists. It may have been deleted.");
    expect(quoteSaveRefusal({ error: "The quote changed while it was being edited. Reload it and edit it again.", status: 409 })).toBe(
      "Quote not saved: The quote changed while it was being edited. Reload it and edit it again.",
    );
    expect(quoteSaveRefusal({ error: "items.0.quantity must be a positive number; items.1.unitPrice must not be less than 0", status: 400 })).toBe(
      "Quote not saved: Line 1: quantity must be a positive number; Line 2: price must not be less than 0",
    );
    expect(quoteSaveRefusal({ error: "Internal server error", status: 500 })).toBe("Quote not saved. Something went wrong on our side. Your changes are still here - try again in a moment.");
    // Refused by the client before anything was sent: said as it is, not as a network failure.
    expect(quoteSaveRefusal({ error: "No business selected" })).toBe("Quote not saved: No business selected");
    expect(quoteSaveRefusal({ error: "", status: 422 })).toBe("Quote not saved. Your changes are still here - try again.");
  });
});
