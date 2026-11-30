import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { amountAfter } from "../../e2e/journeys/journey-text";

const WEB = path.resolve(__dirname, "../..");

describe("P298 (FG-E2E-SPECS): amountAfter ignores parenthesized/inline duration windows like (30d)", () => {
  it("reads the real currency amount after '(30d)' instead of returning 30", () => {
    expect(amountAfter("Revenue (30d) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (30d) $1,250.50", /revenue/i)).toBe(1250.5);
    expect(amountAfter("Sales (7d) USD 0.00", /sales/i)).toBe(0);
    expect(amountAfter("Revenue (90d) -TTD 50.00", /revenue/i)).toBe(-50);
    expect(amountAfter("Revenue (last 30 days) TTD 820.00", /revenue/i)).toBe(820);
    expect(amountAfter("Cash in (12m) TTD 4,500.00", /cash in/i)).toBe(4500);
    expect(amountAfter("Revenue 30d TTD 400.00", /revenue/i)).toBe(400);
  });

  it("handles full-word, hyphenated, spaced, and uppercase duration qualifiers even with case-sensitive labels", () => {
    expect(amountAfter("Revenue (12 months) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (4 weeks) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (1 year) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (24 hours) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (30-day) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (30 d) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue (30D) TTD 400.00", /Revenue/)).toBe(400);
    expect(amountAfter("Revenue (Last 30 Days) TTD 400.00", /Revenue/)).toBe(400);
  });

  it("returns null when only a duration window follows the label and no currency amount exists", () => {
    expect(amountAfter("Revenue (30d): no payments yet", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (30d)", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (30-day): no payments yet", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (last 30 days): no payments yet", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (last 30 days)", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (last 30d)", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (Last 30 Days) —", /Revenue/)).toBeNull();
    expect(amountAfter("Revenue (30 d): no payments yet", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue (30 d)", /revenue/i)).toBeNull();
    expect(amountAfter("Revenue for 30 days", /revenue/i)).toBeNull();
    expect(amountAfter("Total: avg 50 min", /total/i)).toBeNull();
    expect(amountAfter("Sales (7 days) —", /sales/i)).toBeNull();
    expect(amountAfter("Revenue 30d", /revenue/i)).toBeNull();
  });

  it("preserves existing totals, rates, signs, capturing labels, leading-space/chained parens, currency+word layouts, and linear-time ReDoS safety", () => {
    expect(amountAfter("Revenue TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Tax (12.5%) TTD 130.00", /\btax\b/i)).toBe(130);
    expect(amountAfter("Discount (10%) -TTD 104.00", /discount/i)).toBe(-104);
    expect(amountAfter("Discount -TTD400.00", /discount/i)).toBe(-400);
    expect(amountAfter("Tax TTD 130.00 (12.5%)", /\btax\b/i)).toBe(130);
    expect(amountAfter("Outstanding: 1,250.5 this month", /outstanding/i)).toBe(1250.5);
    expect(amountAfter("VAT 12.5% TTD 130.00", /\bvat\b/i)).toBe(130);
    expect(amountAfter("Subtotal TTD 1,040.00", /(Subtotal)/i)).toBe(1040);
    expect(amountAfter("Revenue ( pre-tax ) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue ( est. ) (30d) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Revenue ( est. ) (12.5%) TTD 400.00", /revenue/i)).toBe(400);
    expect(amountAfter("Total: $50 min", /total/i)).toBe(50);
    expect(amountAfter("Owed: $100 day", /owed/i)).toBe(100);

    // ReDoS regression guard: repeated empty/whitespace parenthesized groups must finish in linear time.
    const t0 = performance.now();
    expect(amountAfter("Revenue" + " (   )".repeat(25) + " no amount", /revenue/i)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(100);
  });
});

describe("P298 (FG-E2E-SPECS): playwright.config.ts disables retries in CI (mocked and live)", () => {
  async function loadConfig(env: Record<string, string | undefined>): Promise<{ retries?: number }> {
    const saved: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(env)) {
      saved[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      vi.resetModules();
      const mod = (await import(/* @vite-ignore */ path.join(WEB, "playwright.config.ts"))) as {
        default: { retries?: number };
      };
      return mod.default;
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  }

  it("sets retries to 0 when CI=true and E2E_LIVE is unset (mocked CI)", async () => {
    const cfg = await loadConfig({ CI: "true", E2E_LIVE: undefined });
    expect(cfg.retries).toBe(0);
  });

  it("sets retries to 0 when CI=true and E2E_LIVE=1 (live CI)", async () => {
    const cfg = await loadConfig({ CI: "true", E2E_LIVE: "1" });
    expect(cfg.retries).toBe(0);
  });
});
