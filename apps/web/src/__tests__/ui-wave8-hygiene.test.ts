import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WEB_ROOT = path.resolve(__dirname, "../..");

const LIGHT_MODE_SWEPT_FILES = [
  "src/app/app/commerce/components/invoice-templates/template-customizer.tsx",
  "src/app/app/commerce/products/product-detail-panel.tsx",
  "src/app/app/commerce/products/product-import-modal.tsx",
  "src/app/app/community/components/directory.tsx",
  "src/app/app/community/components/profile-card.tsx",
  "src/app/app/community/profile/[businessId]/page.tsx",
  "src/app/app/crm/dashboard/presence-analytics-widget.tsx",
  "src/app/app/key-connect/components/sheets/sheets-manage-drawer.tsx",
  "src/app/app/marketplace/components/commerce-catalog-tab.tsx",
  "src/app/app/marketplace/components/commerce-fulfillment-tab.tsx",
  "src/app/app/marketplace/components/commerce-inventory-tab.tsx",
  "src/app/app/marketplace/components/commerce-listings-tab.tsx",
  "src/app/app/marketplace/components/commerce-orders-tab.tsx",
  "src/app/app/marketplace/components/marketplace-utils.tsx",
  "src/app/app/marketplace/components/product-editor-modal.tsx",
  "src/app/app/presence/dashboard/page.tsx",
  "src/app/app/presence/pages/page.tsx",
  "src/app/app/seo/page.tsx",
  "src/app/app/settings/webhooks/page.tsx",
  "src/app/app/store/components/reviews-panel.tsx",
  "src/app/app/templates/page.tsx",
  "src/components/contacts/contact-detail.tsx"
];

const DARK_HARDCODE_RE =
  /\b(?:bg-(?:slate|zinc|gray|neutral)-(?:800|900|950)|border-(?:slate|zinc|gray|neutral)-(?:700|800)|bg-white\/(?:5|10|\[0\.0\d+\])|text-white\/(?:30|40|50|60|70|80|90))\b/g;

describe("UI-Wave 8A Light Mode parity guard", () => {
  it("keeps all 22 swept authenticated /app surfaces free of hardcoded dark-only Tailwind classes", () => {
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
});
