/**
 * P238 HOMEPAGE-TRUE-ONLY (launch-track, D-316 / D-303). The marketing homepage showed static trust badges: "SSL
 * Encrypted", "Secure Payments" and "99.9% Uptime". Only claims the product can show stay:
 *   - "SSL Encrypted" only when the page is served over https (the same check P231 makes on the customer pages:
 *     true only in a browser that loaded the page over https, false on the server render);
 *   - "Secure Payments" and "99.9% Uptime" are not shown (nothing measures or verifies them);
 *   - control: "Caribbean-Native", a description of the product, stays.
 * The https case stubs only the scheme check (jsdom serves http://localhost and its location cannot be replaced).
 *
 * R1, with the owner's ruling D-330 ("Remove all of it"): no STATS "80-90% Operations Automated" or "<5 min Daily
 * Management"; the hero line says no percentage ("built to automate your daily operations"); no testimonials section
 * (the three hard-coded quotes with invented results). "6 Core Engines" and "TTD Caribbean-Native" stay, and the
 * stats grid has as many columns as stats (no empty cells).
 *
 * R2 (both reviews of R1, D-331, under D-330): no time figure anywhere on the page (no "under 5 minutes", "less than 5
 * minutes a day", "Setup in 2 minutes": a general pin on a number with a time unit, and "in seconds") and no implied
 * user base ("Join Caribbean entrepreneurs"); each line is reworded with no number and no social proof (F1-F4). The
 * stat "TTD" is labelled "Local currency", so "Caribbean-Native" is said once, by its badge (F6). The hero section
 * shows no percentage and no range (F7). The scheme check's own behaviour is pinned in
 * src/lib/__tests__/use-served-over-https.test.ts; this file pins what the homepage renders (F5).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { renderToString } from "react-dom/server";

const scheme = vi.hoisted(() => ({ stub: false, https: false }));
vi.mock("@/lib/use-served-over-https", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/use-served-over-https")>();
  return { ...actual, useServedOverHttps: () => (scheme.stub ? scheme.https : actual.useServedOverHttps()) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// The page's whileInView animations need an IntersectionObserver, which jsdom does not have: one that never fires.
class NoIntersections {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
vi.stubGlobal("IntersectionObserver", NoIntersections);

import Home from "../page";

afterEach(() => { cleanup(); scheme.stub = false; scheme.https = false; vi.stubGlobal("IntersectionObserver", NoIntersections); });
const text = () => document.body.textContent ?? "";

describe("P238: the homepage makes no trust claim the product does not back", () => {
  it('no "99.9% Uptime" and no "Secure Payments"', () => {
    render(<Home />);
    expect(text(), "an uptime figure nothing measures").not.toMatch(/99\.9% Uptime/);
    expect(text(), "a payment-security claim nothing verifies").not.toMatch(/Secure Payments/);
  });
  it('over http (jsdom serves http://localhost): no "SSL Encrypted"', () => {
    expect(window.location.protocol).toBe("http:");
    render(<Home />);
    expect(text(), "SSL claimed on a page not served over https").not.toMatch(/SSL Encrypted/);
  });
  it('over https: "SSL Encrypted" is shown', () => {
    scheme.stub = true;
    scheme.https = true;
    render(<Home />);
    expect(screen.getByText("SSL Encrypted")).toBeTruthy();
  });
  it('control: the "Caribbean-Native" badge stays, and it is the only "Caribbean-Native" on the page (R2 F6)', () => {
    render(<Home />);
    const all = screen.getAllByText("Caribbean-Native");
    expect(all, "said twice: the stats strip repeats the badge").toHaveLength(1);
    expect(all[0].querySelector("svg"), "the one left is not the badge (with its icon)").not.toBeNull();
  });
});

describe("P238 R1 (D-330): no invented figures and no invented testimonials", () => {
  it('no "80-90%", no "Operations Automated", no "<5 min", no "Daily Management"', () => {
    render(<Home />);
    for (const claim of [/80-90%/, /Operations Automated/, /<5 min/, /Daily Management/]) {
      expect(text(), `still claims ${claim}`).not.toMatch(claim);
    }
  });
  it("the hero line says what the product is built to do, with no number", () => {
    render(<Home />);
    expect(text()).toMatch(/built to automate your daily operations/i);
    expect(text()).not.toMatch(/automates \d/i);
  });
  it("no testimonials: no heading, no quotes, no names", () => {
    render(<Home />);
    for (const gone of [/Loved by founders/, /What entrepreneurs say/, /Sarah M\./, /David K\./, /Aisha R\./, /3 hours to 15 minutes/, /40% more appointments/]) {
      expect(text(), `a testimonial remains: ${gone}`).not.toMatch(gone);
    }
    expect(document.querySelectorAll("blockquote, figure").length, "a testimonial region remains").toBe(0);
  });
  it('control: "6 Core Engines" and "TTD Local currency" stay, and the stats grid has no empty columns', () => {
    render(<Home />);
    const engines = screen.getByText("Core Engines");
    expect(engines.previousElementSibling?.textContent).toBe("6");
    const grid = engines.closest("div.grid") as HTMLElement;
    expect(grid, "the stats are no longer in a grid").not.toBeNull();
    const items = grid.children.length;
    expect(items).toBe(2);
    expect(grid.textContent, "the TTD stat left the stats").toMatch(/^6\s*Core Engines\s*TTD\s*Local currency$/);
    const columns = (grid.className.match(/(?:^|\s)(?:md:)?grid-cols-(\d+)/g) ?? []).map((c) => Number(c.split("-").pop()));
    expect(Math.max(...columns), "a column for a stat that is gone (an empty cell)").toBeLessThanOrEqual(items);
  });
});

describe("P238 R2 (D-330, D-331): no time figure and no implied user base", () => {
  it("no number with a time unit anywhere on the page", () => {
    render(<Home />);
    const figure = /\d+(?:[.,]\d+)?\s*(?:-|to)?\s*\d*\s*(?:s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?)\b/i;
    expect(text().match(figure)?.[0], "a time figure nothing measures").toBeUndefined();
  });
  it('none of the reviewed lines: "less than 5 minutes", "under 5 minutes", "in 2 minutes", "in seconds"', () => {
    render(<Home />);
    for (const claim of [/less than \d+ minutes/i, /under \d+ minutes/i, /in \d+ minutes/i, /Setup in \d/i, /in seconds/i]) {
      expect(text(), `still claims ${claim}`).not.toMatch(claim);
    }
  });
  it('no implied user base: no "Join Caribbean entrepreneurs", no "Join ... entrepreneurs / businesses / owners"', () => {
    render(<Home />);
    expect(text()).not.toMatch(/Join Caribbean entrepreneurs/i);
    expect(text(), "the page implies others already use it").not.toMatch(/\bJoin\b[^.]*\b(?:entrepreneurs|businesses|owners|founders|users|customers)\b/i);
  });
  it("control: each reworded line is there, saying what the product does", () => {
    render(<Home />);
    expect(text()).toMatch(/From sign-up to your first automated workflow, in three steps\./);
    expect(text()).toMatch(/Spend less of your day on operations and more on your customers\./);
    expect(screen.getByText("Guided setup")).toBeTruthy();
    expect(screen.getByText("Create your account")).toBeTruthy();
  });
  it("F7: the hero section shows no percentage and no range", () => {
    render(<Home />);
    const hero = screen.getByRole("heading", { level: 1 }).closest("section") as HTMLElement;
    expect(hero, "the hero section is not found").not.toBeNull();
    const shown = hero.textContent ?? "";
    expect(shown.match(/\d+\s*%/)?.[0], "a percentage in the hero").toBeUndefined();
    expect(shown.match(/\d+\s*[-–]\s*\d+/)?.[0], "a range in the hero").toBeUndefined();
  });
});
