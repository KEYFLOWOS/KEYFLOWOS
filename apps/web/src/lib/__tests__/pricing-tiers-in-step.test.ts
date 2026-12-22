import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PRICING_TIERS } from "../crm-constants";
import { MAX_WHOLESALE_PRICE } from "@/app/app/commerce/products/product-wholesale-price";

const REPO_ROOT = path.resolve(__dirname, "../../../../..");

/**
 * FU-TIER-PRICING-TIERS-IN-STEP (security N5): the wholesale tier editor replaces the whole tier set on save and keeps
 * only tiers the web recognizes, so any server tier absent from apps/web/src/lib/crm-constants.ts would be dropped.
 * This test pins both PRICING_TIERS and MAX_WHOLESALE_PRICE / MAX_DOCUMENT_AMOUNT against the server source of truth.
 */
describe("FU-TIER-PRICING-TIERS-IN-STEP: web and server pricing vocabularies match", () => {
  it("web PRICING_TIERS equals server pricing.service.ts PRICING_TIERS", () => {
    const serverSrc = readFileSync(
      path.join(REPO_ROOT, "apps/server/src/modules/commerce/pricing.service.ts"),
      "utf8",
    );
    const match = /export const PRICING_TIERS\s*=\s*\[([^\]]+)\]\s*as const/.exec(serverSrc);
    expect(match, "server pricing.service.ts exports PRICING_TIERS").not.toBeNull();
    const serverTiers = [...match![1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(serverTiers.length).toBeGreaterThan(0);
    expect([...PRICING_TIERS]).toEqual(serverTiers);
  });

  it("web MAX_WHOLESALE_PRICE equals server MAX_DOCUMENT_AMOUNT", () => {
    const dtoSrc = readFileSync(
      path.join(REPO_ROOT, "apps/server/src/modules/commerce/dto/document-line-item.dto.ts"),
      "utf8",
    );
    const match = /export const MAX_DOCUMENT_AMOUNT\s*=\s*([0-9_]+)\s*;/.exec(dtoSrc);
    expect(match, "server document-line-item.dto.ts exports MAX_DOCUMENT_AMOUNT").not.toBeNull();
    const serverMax = Number(match![1].replace(/_/g, ""));
    expect(MAX_WHOLESALE_PRICE).toBe(serverMax);
  });
});
