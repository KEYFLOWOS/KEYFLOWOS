import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * FU-QES-COMPOSER-EDIT-MODE-UNREACHABLE: RevenueComposer is a create-only
 * composer (draft quote edits live in QuotesPanel; invoice edits live on
 * /app/commerce/invoices/[id]/edit). It must not retain unreachable
 * editingQuoteId / editingInvoiceId / updateQuote / updateInvoice branches.
 */
describe("FU-QES-COMPOSER-EDIT-MODE-UNREACHABLE: RevenueComposer is create-only", () => {
  const src = readFileSync(path.resolve(__dirname, "../revenue-composer.tsx"), "utf8");

  it("contains no unreachable editingQuoteId, editingInvoiceId, updateQuote, or updateInvoice branches", () => {
    expect(src).not.toMatch(/\beditingQuoteId\b/);
    expect(src).not.toMatch(/\beditingInvoiceId\b/);
    expect(src).not.toMatch(/\bupdateQuote\b/);
    expect(src).not.toMatch(/\bupdateInvoice\b/);
  });

  it("passes isEditing={false} to both quote and invoice BillingFormModal instances", () => {
    const matches = src.match(/isEditing=\{false\}/g) ?? [];
    expect(matches).toHaveLength(2);
  });
});
