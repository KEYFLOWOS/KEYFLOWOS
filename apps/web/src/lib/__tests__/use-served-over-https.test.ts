/**
 * P238 (D-331): the scheme check behind every "SSL Encrypted" claim is one function. P231 wrote it in the storefront's
 * trust-bar.tsx and P238 in src/lib (P231 was still in the merge queue); with both on main, the storefront uses the
 * src/lib one, so the homepage and the customer pages can never disagree about when the claim is true.
 */
import { describe, it, expect, afterEach } from "vitest";
import { createElement } from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { useServedOverHttps } from "../use-served-over-https";
import { useServedOverHttps as storefrontCheck } from "@/app/book/[slug]/components/trust-bar";

describe("P238: one scheme check for every 'SSL Encrypted' claim", () => {
  it("the storefront's useServedOverHttps is the src/lib one", () => {
    expect(storefrontCheck, "the storefront has its own copy of the scheme check").toBe(useServedOverHttps);
  });
});

// P238 R2 (F5): the check's behaviour, pinned where it lives (moved from the homepage spec, which pins rendering only).
describe("P238: the scheme check", () => {
  afterEach(() => { cleanup(); });
  function Probe() {
    return createElement("p", null, useServedOverHttps() ? "https" : "not https");
  }
  it("is false in this http browser (jsdom serves http://localhost)", () => {
    expect(window.location.protocol).toBe("http:");
    render(createElement(Probe));
    expect(screen.getByText("not https")).toBeTruthy();
  });
  it("is false on the server render (no claim is made before the browser can tell)", () => {
    expect(renderToString(createElement(Probe))).toContain("not https");
  });
});
