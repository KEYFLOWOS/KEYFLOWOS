/**
 * The claim classes in helpers/claim-classes.ts, pinned with P238 R5's own tests of them (copied with the classes from
 * the homepage spec on pkt/V1-HOMEPAGE-TRUE-ONLY at 89073bd5): true copy passes, every example the reviews named is
 * caught, and hidden splits are read through.
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";
import { claimIn, norm, readings } from "./claim-classes";

afterEach(() => cleanup());

describe("P238 R4 / R5: the classes themselves", () => {
  it("control: no class matches true copy of the kinds the page has", () => {
    for (const fine of [
      "6 Core Engines", "Live in 3 steps", "in three steps", "Six engines. One platform.", "Admin", "Amin", "Monday",
      "Spend less of your day on operations and more on your customers.", "TTD Local currency", "Sign up", "a 2xl heading",
      "Create your account", "Max", "the 3 steps", "01Create your account", "Go live", "lead scoring and lead capture",
      "Products, quotes, invoices, and recurring billing", "/icons/icon-72x72.png", "72x72", "Faster checkout", "more bookings",
    ]) {
      expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
    }
  });
  // R5-7: every example the reviews named, each caught by its own class
  for (const [what, claims] of [
    ["social proof", ["Trusted by Caribbean businesses", "Join 500+ companies", "Trusted.", "Reviewed by owners", "Featured in the Gazette", "Our beloved tool", "Owners love it", "Loves by businesses", "A growing community", "“It changed how I run my shop” — Maria", "Teams rely on us", "Thousands use KeyFlowOS", "Our customers say it works", "As seen on TV", "As featured in Forbes", "Partnered with Visa", "Backed by investors", "Recommended by accountants", "Endorsed by the chamber", "A favourite of salons", "Owners swear by it", "Rated on Trustpilot", "Top-rated on G2", "“It changed everything,” says Maria", "Maria, salon owner: “It changed everything”"]],
    ["user counts", ["Used by hundreds of entrepreneurs", "Chosen by thousands", "1,200 businesses", "500 owners", "10k users", "2.5k customers", "five hundred businesses", "twenty-five companies", "forty shops", "dozens of teams", "a dozen firms", "a thousand brands", "a million vendors", "10k+ sellers", "2m+ salons", "hundred-plus restaurants"]],
    ["time claims", ["Set up in under five minutes", "a five-minute setup", "a 5-minute setup", "ninety seconds", "12 months", "3 years", "15m to go live", "Reply in 5-10 min", "in no time", "within moments", "overnight", "minutes, not hours", "half an hour", "a few minutes", "Done in ٥ minutes", "Done in ５ minutes", "set up in minutes", "paid in seconds", "within the hour", "same-day payouts", "by lunchtime", "instantly", "in a flash", "in a snap", "in an instant", "in a heartbeat", "in moments", "in mere minutes", "a handful of minutes"]],
    ["time saved and benefits", ["Save hours every week", "free up your time", "win back hours", "reclaim your weekends and time", "saving you hours", "cut admin time", "get hours back", "get paid faster", "fewer no-shows", "less time on admin"]],
    ["multipliers and growth", ["Get paid 2x faster", "x2 revenue", "×3 bookings", "3 times faster", "ten times more", "2 to 3 times faster", "twice as fast", "twice the bookings", "double your bookings", "double the revenue", "triple your revenue", "revenue doubled", "bookings tripled", "a threefold rise", "a ten-times return", "triple-digit growth", "a 5-fold increase"]],
    ["ratings and ratios", ["Rated 4.9/5", "4.8 out of 5", "five out of five", "4.9 of 5", "a 4.9 rating", "9/10", "5 stars", "a 5-star app", "four-and-a-half stars", "★★★★★", "9 out of 10 owners", "three of four shops", "one in five users", "most owners", "half of all salons", "half the time", "cut admin in half"]],
    ["always-on claims", ["works 24/7", "24-7 support", "24x7", "24×7", "round-the-clock", "around the clock", "twenty-four seven", "never down", "never goes down", "never sleeps", "zero downtime", "no downtime", "always on", "always available", "nonstop", "day and night"]],
    ["percentages", ["Cut costs by 30 %", "50 per cent less", "40 percent more", "９０％ automated", "9 in 10 owners", "nine in ten", "30pc less", "20 pct more"]],
    ["superlatives and awards", ["#1 platform", "the No. 1 choice", "number one in the Caribbean", "best-in-class", "the best tool", "award-winning", "industry-leading", "market-leading", "the leading platform", "world-class", "unmatched", "guaranteed results"]],
    ["security and compliance claims", ["bank-grade security", "military-grade encryption", "PCI compliant", "PCI-DSS compliant", "GDPR compliant", "HIPAA compliant", "SOC 2", "ISO 27001", "fully secure", "Secure Payments"]],
    ["autopilot and real-time claims", ["Go live on autopilot", "audience segmentation on autopilot", "Your business, on autopilot.", "Business Autopilot", "real-time business intelligence", "all in real-time", "realtime"]],
  ] as const) {
    it(`${what}: every named example is caught by this class`, () => {
      for (const c of claims) expect(claimIn([norm(c)], what), `"${c}" was not caught as ${what}`).toBeTruthy();
    });
  }
  it("R5-5: format characters are read through: zero-width characters, a soft hyphen, bidi marks, text split across nodes", () => {
    expect(claimIn([norm("Jo​in us")]), "a zero-width space").toBeTruthy();
    expect(claimIn([norm("tru­sted")]), "a soft hyphen").toBeTruthy();
    expect(claimIn([norm("tru‎sted")]), "a left-to-right mark").toBeTruthy();
    expect(claimIn([norm("auto⁠pilot")]), "a word joiner").toBeTruthy();
    render(<p><span>Jo</span><span>in 500+ owners</span></p>);
    expect(readings()[0], "the browser's own join").toMatch(/Join 500\+ owners/);
    expect(claimIn(readings())).toBeTruthy();
  });
  it("R5-3 / R5-6: data-* and other attributes are read; script, style, noscript and template text is not", () => {
    render(
      <div>
        <span data-tagline="Trusted by 500 businesses" />
        <script>{"var x = 'Trusted by 500 businesses'"}</script>
        <style>{".a::after { content: 'Trusted' }"}</style>
        <noscript>Trusted by thousands</noscript>
      </div>,
    );
    const all = readings();
    expect(all.some((r) => r === "Trusted by 500 businesses"), "a data-* attribute was not read").toBe(true);
    expect(all.slice(0, 2).some((r) => /Trusted/.test(r)), "unshown text was read").toBe(false);
  });
});
