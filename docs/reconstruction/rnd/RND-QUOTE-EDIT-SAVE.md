# RND-QUOTE-EDIT-SAVE: a draft quote that cannot be edited, or whose edit is lost

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up id FU-QUOTE-EDIT-SAVE.
Read on 2026-12-04 against `origin/main` `08a9dfc23` (PR #472). The owner reported "Cannot edit a draft quote".
**The defects were reproduced on the real stack** (API built from main with `NODE_ENV=test`, `AI_DISABLED=1`, web
`next build` served standalone, Playwright Chromium on the `phone` 375x812 and `desktop` 1440x900 projects), 16
scenarios, 34 recorded outcomes. Line numbers are on `08a9dfc23`.

## 0. Summary

- **The plain path works.** Sales > Quotes > row "More actions" > Edit saves a draft on phone and desktop, and
  journey D2 is green. The report is one of five defects around that path, none of which a test covers.
- **A.** The draft's detail sheet (what a click on the row opens) has no Edit.
- **B.** Any refused save closes the editor, drops what was typed and says only "Failed to update quote". Two
  refusals are permanent for a draft: its catalog item was deleted since (B1), its customer was moved to the trash
  (B2). A third is a member with read-only revenue (B3).
- **C.** Update does nothing, silently, when no line has a price above 0.
- **D.** A 0.00 line (for example "Free delivery") is silently deleted by any edit.
- **E.** Notes and the expiry date cannot be cleared: the cleared field is left out of the request.
- **Chosen design (section 4).** Web: Edit in the draft's detail; a refused save keeps the sheet open, with the
  typed values, and says the server's reason in plain words; the line filter keeps a described line priced 0 or
  more; cleared notes and expiry are sent; an unchanged customer is not sent. Server: one narrow change, a
  replacement line that keeps a product **the quote already holds** is not refused because that product was
  archived since. No schema change, no change to the request or response shape.

## 1. Evidence

### 1.1 Entry points

| # | Entry point | Draft edit | Evidence |
|---|---|---|---|
| 1 | Sales > Quotes, row "More actions" > Edit | works, with B to E | `quotes-panel.tsx:1211-1213`, `openEditQuote` 592, `handleSaveQuote` 500-590 |
| 2 | Quote detail (click the row, or "View details") | absent (A) | `quotes-panel.tsx:1432-1545`: Duplicate, WhatsApp, Send via email, Send Quote only |
| 3 | Detail of an expired draft: Extend | works (expiry only), but re-sends the customer and every line's product, so it meets B1 and B2 too | `handleExtendExpiry` 412 |
| 4 | Customer page > Quotes & Invoices | read-only cards | out of scope, section 6 |
| 5 | Today deep link record drawer | "Open in Quotes" only | out of scope, section 6 |
| 6 | Revenue composer edit branch | unreachable | out of scope, section 6 |

The row's "More actions" button already carries that accessible name (`standardized-cards.tsx:47`).

### 1.2 The defects

| Id | What the member does | What happens on main | Cause |
|---|---|---|---|
| A | clicks a draft | a read-only sheet, 0 editable inputs, no Edit | the detail's `actions` never offered it |
| B | saves an edit the server refuses | sheet closes, form reset, toast "Failed to update quote" | `quotes-panel.tsx:553-557` falls through to `setShowQuoteBuilder(false); resetQuoteForm()` at 588-589; the create branch returns at 583 |
| B1 | edits a draft whose catalog item was deleted afterwards | `PATCH` 404 `{"message":"Product not found"}`, for ever | the form re-sends each line's `productId`; `assertDocumentLineItems` reads products through the soft-delete extension, which hides an archived one |
| B2 | edits a draft whose customer is in the trash | `PATCH` 404 `"Contact not found"`, for ever | the form always sends `contactId`; `assertContactInBusiness` reads through the same extension |
| B3 | a member with revenue read saves | 403 `Insufficient permissions: revenue requires write access (you have read)`, shown as B | ModuleScopeGuard, correct; only the web's handling is wrong |
| C | saves a draft whose lines are all 0.00 | no request, no message, sheet stays | `:528-536` filters on `parseFloat(unitPrice) > 0`, then `if (items.length === 0) return;` |
| D | edits the notes of "Cake 500" + "Free delivery 0" | the `PATCH` carries one line; the stored quote loses "Free delivery"; toast "Quote updated" | same filter |
| E | clears notes or the expiry | the field is not in the `PATCH`; the old value stays; toast "Quote updated" | `notes: quoteForm.notes \|\| undefined`, `expiryDate: quoteForm.expiryDate \|\| undefined` (`:543, 547`) |

### 1.3 What the server does with an edit (read, not changed unless section 4 says so)

- `UpdateQuoteDto` (`dto/create-quote.dto.ts`): every field optional. `expiryDate` takes `null`, and `""` is
  transformed to `null`; either clears it (pinned by RR-EMPTY-EXPIRY). `notes` is `@IsOptional() @IsString()`:
  `""` is accepted and stored, so notes can be cleared with an empty string. No DTO change is needed for E.
- `DocumentLineItemDto`: `unitPrice` is `@Min(0)`, so a 0.00 line is accepted (C, D need no server change). A line
  needs a non-empty description and a positive quantity.
- `CommerceService.updateQuote`: when `items` is sent it **replaces every line** (`deleteMany` + `createMany` in
  the write transaction); a line carries no id. `assertQuoteLines` checks every `productId` of the replacement
  lines inside the tenant, through the soft-delete extension. A stored contact that is sent back is checked for the
  tenant (not for member visibility), also through the extension, so a trashed one answers 404.
- A converted or accepted quote answers 409. Which other statuses the row menu offers Edit for is unchanged here.
- `convertQuoteToInvoice` already accepts a stored line whose product was archived since it was quoted
  (`assertStoredLineProductsInBusiness` reads the row raw and checks the tenant only; test RR-PRODUCT-OWN).

### 1.4 What the web knows about a member's scopes

Nothing. `lib/module-access.ts` records it: the web cannot read a STAFF member's scope map, so money write controls
are offered and the server's refusal is said (`moduleWriteRefusal`, used by fixed assets, bank rules, financial
flow, inventory). No screen hides a revenue write control by scope.

## 2. Root cause

One handler written for create and reused for edit: it sends the whole form back as if every value were new, drops
what looks empty, and treats any answer as the end of the edit. The server's checks are right for new values; the
problem is unchanged values being re-judged, and a refusal being thrown away with the member's work.

## 3. Options

### 3.1 B1, a line whose product was archived

| Option | What | Verdict |
|---|---|---|
| a. Web omits `productId` on an unchanged line | no server change | **Rejected.** The server replaces all lines and a line has no id, so an omitted `productId` is stored as "no product": every edit of notes would silently unlink every line from its catalog item, and the converted invoice would no longer name the product (no stock movement). Worse than the defect. |
| b. Web omits `productId` only when the product is no longer in the catalog it loaded | no server change | Rejected: the same unlinking, decided by a list the web may have failed to load. |
| c. Line ids in the DTO, patch by id | keeps unchanged lines untouched | Rejected for this packet: an API contract change and a rewrite of the replace transaction. |
| d. **Server accepts a `productId` the quote already holds** | the web keeps sending the stored `productId`; `updateQuote` reads the product ids on the quote's stored lines and, for a replacement line naming one of them, checks the tenant on the raw row as convert does; any other id goes through today's check unchanged | **Chosen.** Smallest change, no contract change, the link is kept, and the rule matches convert's. |

The brief asked for "send `productId` only when new or changed" on the web. With replace semantics that cannot be
done without unlinking (option a), so the web part of B1 is: the unchanged line is sent back as stored, and the
server tolerates it. This is the one deviation from the brief; the tests pin that the stored `productId` is sent
back unchanged.

### 3.2 B2, the trashed customer

| Option | What | Verdict |
|---|---|---|
| a. **Web sends `contactId` only when the member changed the customer** | an edit that leaves the customer alone does not name the customer | **Chosen.** `contactId` is optional on the server already. Applied to the editor and to Extend. |
| b. Server tolerates the stored contact when trashed | server change | Not needed once (a) is in. |

### 3.3 A, who is offered Edit

The detail offers Edit for a `DRAFT` that is not converted. The row menu keeps its wider rule (not accepted, not
converted). No scope check is invented (section 1.4): a member without revenue write gets the refusal in the open
sheet (B3).

### 3.4 B, where the reason is said

In the open sheet (`BillingFormModal` already has `formError`, used by invoices) and as a toast. The sentence is
"Quote not saved: <reason>". Known answers are said in plain words; any other is the server's own message.

## 4. Chosen design

**Web (`quotes-panel.tsx`, `billing-form-modal.tsx`).**

1. Detail of a `DRAFT` with no invoice: an "Edit quote" button that closes the detail and opens the same editor.
2. A save answered with an error returns before the close and reset, sets the sheet's error and toasts it. The
   error is cleared on the next save, on close and on open. The banner is `role="alert"` and is scrolled into view.
3. Reason wording: a revenue scope refusal (403) is "you don't have permission to change quotes"; "Product not
   found" and "Contact not found" say what to do; 409s and 400s are the server's sentence.
4. Lines sent: a description, a price that is a number of 0 or more, a quantity above 0. A line with no description
   is dropped. If none is left, nothing is sent and the sheet says "Add at least one line with a description."
5. Edit sends `notes` as typed (`""` clears) and `expiryDate` as the date or `null`.
6. Edit sends `contactId` only when it differs from the quote's. Extend sends the expiry date only.
7. A line's `productId` is sent as stored (section 3.1).

**Server (`commerce.service.ts`).** `updateQuote` passes the product ids on the quote's stored lines to the line
check. A replacement line naming one of them that the live read does not find is accepted when the raw product row
belongs to the business (archived since); the whole-unit rule for stock-tracked products still applies to it. A
product id the quote does not hold is checked exactly as before.

**Tests.** Server: `apps/server/test/commerce-quote-errors.integration.test.ts`, QE-HELD-* with three negative
controls (another archived product; another business's product; an accepted quote). Web:
`apps/web/src/app/app/commerce/quotes/__tests__/quotes-panel-edit-save.test.tsx`, the real form modal over a
stubbed fetch.

## 5. Limits

- Money: rounding, currency and totals are untouched. A 0.00 line adds 0 to the subtotal.
- A quote whose every line is 0.00 and whose total is 0 is saved.
- The held-product rule is by product id, not by line: a member may add a second line for an archived product the
  quote already holds. It is the business's own product and already on the quote.
- A legacy quote holding another business's product id stays refused on edit (the raw read checks the tenant).
- The editor still cannot tell which stored line a row was, so an edit rewrites all lines (new line ids).
- The web still offers Edit to a member with revenue read; the refusal is said in the sheet.

## 6. Out of scope, noted

- A member with revenue write and no crm scope cannot load the Quotes tab ("crm requires read access").
- The customer page's Quotes & Invoices cards are read-only and do not link to the quote.
- The Today record drawer's "Open in Quotes" switches tab and does not open the quote.
- The revenue composer's edit branch is unreachable (nothing sets `editingQuoteId`).

## 7. Proposed journey steps (D2, not edited by this packet)

1. Open the draft from its row; the detail offers "Edit quote"; it opens the editor.
2. Change a quantity and the notes; Update; the row total and the detail show the new values.
3. A draft with a 0.00 line keeps that line after an edit of the notes.
4. Clear notes and expiry; Update; both are empty on reload.
5. Delete the draft's catalog item; the draft still edits and saves.
6. Trash the draft's customer; the draft still edits and saves.
7. As a revenue-read member, Update keeps the sheet open and says the permission reason.
8. Tap Update twice quickly; one request, one "Quote updated".
9. A draft whose catalog item was deleted shows the item's name with "(no longer in the catalog)" on its line; it
   saves linked; the item can be replaced, and "Select product..." keeps the line without an item.

## 8. Hardening round (after the two lane reviews of the first head)

- One save at a time: a ref and a `saving` state, as the invoice form has. A second press sends nothing and the
  button is disabled. Each save belongs to one open of the sheet; an answer that arrives after its sheet was closed
  sets no banner and does not close or reset a sheet opened since (a refusal is then a toast, a success still
  updates the list).
- A refusal is said once, in the sheet (role=alert). The toast beside it is gone for the quote sheet. The invoice
  sheet still shows its banner and a short toast; that is not changed here.
- A stored line whose product is not in the catalog list shows its stored name with "(no longer in the catalog)".
  "Select product..." now clears a line's product and keeps its description and price (the shared line hook, so the
  invoice form too). A "Product not found" names the line or lines whose item was picked since the editor opened.
- "+ New Item, add to catalog": an item added by a save that was then refused is remembered for that line and not
  added again by the retry.
- Closing the editor returns focus to the quote's row (its More actions) when the opener is gone.
- Words: no status means the server was not reached; 401 means sign in again; Extend has its own sentences.
- Two owner questions are open (OQ-QUOTE-SEND-REMOVED-CUSTOMER, OQ-QUOTE-EDIT-AFTER-SEND); nothing here decides them.
  The D2 journey steps above are proposed, not added.
- Final round: a New Quote sheet refilled by a trigger or a prefill counts as a new open; a "Product not found"
  names the line by its description (by its on-screen item number if it has none); a refusal that arrives after
  Cancel is "Quote not saved." and the reason.
