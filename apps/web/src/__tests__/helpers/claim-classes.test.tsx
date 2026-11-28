/**
 * The claim classes in helpers/claim-classes.ts, pinned with P238 R4's own tests of them (copied with the classes from
 * the homepage spec on pkt/V1-HOMEPAGE-TRUE-ONLY at 30c440f4): true copy passes, every example the reviews named is
 * caught, and hidden splits are read through.
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";
import { claimIn, norm, readings } from "./claim-classes";

afterEach(() => cleanup());

describe("P238 R4: the classes themselves", () => {
  it("control: no class matches true copy of the kinds the page has", () => {
    for (const fine of [
      "6 Core Engines", "Live in 3 steps", "in three steps", "Six engines. One platform.", "Admin", "Amin", "Monday",
      "Spend less of your day on operations and more on your customers.", "TTD Local currency", "Sign up", "a 2xl heading",
      "real-time business intelligence", "Create your account", "Go live on autopilot", "Max", "the 3 steps", "01Create your account",
    ]) {
      expect(claimIn([norm(fine)]), `"${fine}"`).toBeUndefined();
    }
  });
  // every example the reviews named, each in the class it belongs to
  for (const [what, claims] of [
    ["social proof", ["Trusted by Caribbean businesses", "Join 500+ companies", "Trusted.", "Reviewed by owners", "Featured in the Gazette", "Our beloved tool", "Owners love it", "Loves by businesses", "A growing community", "“It changed how I run my shop” — Maria"]],
    ["user counts", ["Used by hundreds of entrepreneurs", "Chosen by thousands", "1,200 businesses", "500 owners", "10k users", "2.5k customers", "five hundred businesses", "twenty-five companies", "forty shops"]],
    ["time claims", ["Set up in under five minutes", "a five-minute setup", "ninety seconds", "12 months", "3 years", "15m to go live", "Reply in 5-10 min", "in no time", "within moments", "overnight", "minutes, not hours", "half an hour", "a few minutes", "Done in ٥ minutes", "Done in ５ minutes"]],
    ["time saved", ["Save hours every week", "free up your time", "win back hours", "reclaim your weekends and time", "saving you hours", "cut admin time"]],
    ["multipliers", ["Get paid 2x faster", "x2 revenue", "×3 bookings", "3 times faster", "ten times more", "twice as fast", "double your bookings", "triple your revenue"]],
    ["ratings", ["Rated 4.9/5", "4.8 out of 5", "five out of five", "5 stars", "a 5-star app", "four-and-a-half stars", "★★★★★"]],
    ["always-on claims", ["works 24/7", "24-7 support", "round-the-clock", "around the clock", "twenty-four seven", "never down"]],
    ["percentages", ["Cut costs by 30 %", "50 per cent less", "40 percent more", "９０％ automated", "9 in 10 owners", "nine in ten"]],
  ] as const) {
    it(`${what}: every named example is caught`, () => {
      for (const c of claims) {
        const found = claimIn([norm(c)]);
        expect(found, `"${c}" was not caught`).toBeTruthy();
      }
    });
  }
  it("R4-5: hidden splits are read through: zero-width characters, a soft hyphen, text split across nodes", () => {
    expect(claimIn([norm("Jo​in us")]), "a zero-width space").toBeTruthy();
    expect(claimIn([norm("tru­sted")]), "a soft hyphen").toBeTruthy();
    const { container } = render(<p><span>Jo</span><span>in 500+ owners</span></p>);
    void container;
    expect(readings()[0], "the browser's own join").toMatch(/Join 500\+ owners/);
    expect(claimIn(readings())).toBeTruthy();
  });
});
