import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WEB_ROOT = path.resolve(__dirname, "../..");

const LIGHT_MODE_SWEPT_FILES = [
  "src/app/app/community/components/directory.tsx",
  "src/app/app/commerce/components/invoice-templates/template-customizer.tsx",
  "src/app/app/community/profile/[businessId]/page.tsx",
  "src/app/app/seo/page.tsx",
  "src/app/app/key-connect/components/sheets/sheets-manage-drawer.tsx",
  "src/app/app/settings/webhooks/page.tsx",
  "src/app/app/store/components/reviews-panel.tsx",
  "src/app/app/marketplace/components/marketplace-utils.tsx",
  "src/app/app/community/components/profile-card.tsx",
  "src/app/app/commerce/products/product-detail-panel.tsx",
  "src/app/app/marketplace/components/commerce-catalog-tab.tsx",
  "src/app/app/marketplace/components/commerce-orders-tab.tsx",
  "src/app/app/marketplace/components/product-editor-modal.tsx",
  "src/components/contacts/contact-detail.tsx",
  "src/app/app/crm/dashboard/presence-analytics-widget.tsx",
  "src/app/app/marketplace/components/commerce-listings-tab.tsx",
  "src/app/app/crm/dashboard/page.tsx",
  "src/app/app/commerce/products/product-import-modal.tsx",
  "src/app/app/marketplace/components/commerce-fulfillment-tab.tsx",
  "src/app/app/marketplace/components/commerce-inventory-tab.tsx",
  "src/app/app/presence/dashboard/page.tsx",
  "src/app/app/presence/pages/page.tsx",
  "src/app/app/templates/page.tsx",
];

const TRANSITION_SWEPT_FILES = [
  "src/app/book/[slug]/components/checkout-flow.tsx",
  "src/app/book/[slug]/components/catalog-grid.tsx",
  "src/app/app/commerce/products/product-detail-panel.tsx",
  "src/app/book/[slug]/components/cart-drawer.tsx",
  "src/app/book/[slug]/product/[productId]/page.tsx",
  "src/app/app/commerce/invoices/invoices-panel.tsx",
  "src/app/app/commerce/quotes/quotes-panel.tsx",
  "src/app/app/control-tower/components/priority-queue.tsx",
  "src/app/app/marketing/components/social/content-calendar.tsx",
  "src/app/app/store/components/operations-mode.tsx",
  "src/app/book/[slug]/components/guided-selector.tsx",
  "src/app/pay/link/[token]/page.tsx",
  "src/components/ai/action-queue.tsx",
  "src/components/layout/desktop-sidebar.tsx",
  "src/app/app/commerce/components/invoice-templates/template-customizer.tsx",
  "src/app/app/commerce/products/product-form-modal.tsx",
  "src/app/app/commerce/products/product-import-modal.tsx",
  "src/app/app/crm/pipeline/contact-lists.tsx",
  "src/app/app/marketing/components/unified/unified-composer.tsx",
  "src/app/app/store/components/ai-content-panel.tsx",
  "src/app/auth/callback/page.tsx",
  "src/app/auth/login/login-form.tsx",
  "src/app/book/[slug]/components/item-detail-modal.tsx",
  "src/app/book/[slug]/page.tsx",
  "src/app/page.tsx",
  "src/components/contacts/contact-import.tsx",
  "src/components/guide/guide-overlay.tsx",
  "src/app/app/bookings/components/booking-form.tsx",
  "src/app/app/bookings/components/catalog-capacity-tab.tsx",
  "src/app/app/bookings/components/performance-view.tsx",
  "src/app/app/commerce/billing/billing-panel.tsx",
  "src/app/app/commerce/components/billing-form-modal.tsx",
  "src/app/app/marketing/components/campaigns-panel.tsx",
  "src/app/app/marketing/components/content-studio-tab.tsx",
  "src/app/app/profile/components/overview-tab.tsx",
  "src/app/app/settings/ai-control/page.tsx",
  "src/app/app/settings/business/payments-tab.tsx",
  "src/app/app/store/components/launch-mode.tsx",
  "src/app/app/store/components/merchandising-panel.tsx",
  "src/app/app/store/components/widget-embed-panel.tsx",
];

const DARK_HARDCODE_RE =
  /\b(?:bg-(?:slate|zinc|gray|neutral)-(?:800|900|950)|border-(?:slate|zinc|gray|neutral)-(?:700|800)|bg-white\/(?:5|10|\[0\.0\d+\])|text-white\/(?:30|40|50|60|70|80|90))\b/g;

describe("UI-Wave 8 hygiene guard (Light Mode tokens, GPU transitions, WCAG 4.1.2 close labels)", () => {
  it("keeps all 23 swept authenticated /app surfaces free of hardcoded dark-only Tailwind classes", () => {
    const violations: string[] = [];
    for (const rel of LIGHT_MODE_SWEPT_FILES) {
      const src = readFileSync(path.join(WEB_ROOT, rel), "utf8");
      const hits = src.match(DARK_HARDCODE_RE);
      if (hits?.length) {
        violations.push(`${rel}: ${hits.length} (${[...new Set(hits)].slice(0, 5).join(", ")})`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps all 40 swept hotspots free of layout-thrashing transition-all", () => {
    const violations: string[] = [];
    for (const rel of TRANSITION_SWEPT_FILES) {
      const src = readFileSync(path.join(WEB_ROOT, rel), "utf8");
      const hits = src.match(/\btransition-all\b/g);
      if (hits?.length) {
        violations.push(`${rel}: ${hits.length} transition-all`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("requires accessible aria-label on icon-only Close buttons in key swept modals", () => {
    const modalFiles = [
      "src/app/app/crm/pipeline/sequences-section.tsx",
      "src/app/app/marketing/components/social/content-calendar.tsx",
      "src/app/app/commerce/components/invoice-templates/template-customizer.tsx",
      "src/app/app/commerce/products/product-import-modal.tsx",
      "src/app/app/community/components/profile-card.tsx",
      "src/components/ui/upgrade-prompt.tsx",
    ];
    const missing: string[] = [];
    for (const rel of modalFiles) {
      const src = readFileSync(path.join(WEB_ROOT, rel), "utf8");
      const re = /<button\b([^>]*)>\s*<X\b[^>]*\/>\s*<\/button>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        if (!/\baria-label=/.test(m[1])) {
          missing.push(rel);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
