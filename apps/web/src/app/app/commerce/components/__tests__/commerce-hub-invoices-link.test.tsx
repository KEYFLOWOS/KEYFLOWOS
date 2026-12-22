/**
 * FU-L-058 / MOUNT-QUOTES-TIDY (RND-C packet 9, D-392, D-394):
 *
 * The live CommerceHub invoices card must link to `/app/commerce/invoices`
 * and carry the label "Invoices", never the unmounted `?tab=pipeline` link
 * (which falls through to the Quotes tab).
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { CommerceHub } from "../commerce-hub";

describe("FU-L-058 MOUNT-QUOTES-TIDY CommerceHub invoices entry", () => {
  afterEach(() => {
    cleanup();
  });

  it("links the Invoices card directly to /app/commerce/invoices and never emits ?tab=pipeline", () => {
    const { container } = render(<CommerceHub />);

    const invoicesLink = screen.getByRole("link", { name: /^Invoices\b/i });
    expect(invoicesLink.getAttribute("href")).toBe("/app/commerce/invoices");
    expect(screen.getByText("Invoices")).toBeTruthy();
    expect(screen.queryByText("Invoices & Pipeline")).toBeNull();

    const allHrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(allHrefs.some((href) => href.includes("tab=pipeline"))).toBe(false);
  });
});
