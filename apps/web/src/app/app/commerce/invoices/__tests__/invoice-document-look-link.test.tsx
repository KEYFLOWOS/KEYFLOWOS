import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const COMMERCE_DIR = path.resolve(__dirname, "..", "..");

describe("Invoice & Billing 1-tap Document Look shortcut (/app/commerce/templates)", () => {
  it("exposes a direct Document Look link to /app/commerce/templates on InvoicesPanel with a 44px mobile touch target", () => {
    const src = fs.readFileSync(path.join(COMMERCE_DIR, "invoices", "invoices-panel.tsx"), "utf8");
    expect(src).toContain('data-testid="invoices-document-look-link"');
    expect(src).toContain('href="/app/commerce/templates"');
    expect(src).toContain("Document Look");
    expect(src).toMatch(/invoices-document-look-link[\s\S]{0,260}min-h-\[44px\]/);
  });

  it("exposes a direct Document Look link to /app/commerce/templates in BillingPanel top bar", () => {
    const src = fs.readFileSync(path.join(COMMERCE_DIR, "billing", "billing-panel.tsx"), "utf8");
    expect(src).toContain('data-testid="billing-document-look-link"');
    expect(src).toContain('href="/app/commerce/templates"');
    expect(src).toContain("Document Look");
  });
});
