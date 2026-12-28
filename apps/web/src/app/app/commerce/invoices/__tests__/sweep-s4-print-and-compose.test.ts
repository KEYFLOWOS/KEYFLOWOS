import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const INVOICE_PAGE = resolve(__dirname, "../[id]/page.tsx");
const INVOICE_PRINT_CSS = resolve(__dirname, "../[id]/print.css");
const COMPOSE_MODAL = resolve(__dirname, "../../../../../components/email/compose-modal.tsx");

describe("SWEEP-RERUN-S4 regression pins (BUG-051 invoice print & BUG-004 mobile compose footer)", () => {
  it("invoice detail page imports ./print.css and print.css hides app chrome under @media print (BUG-051)", () => {
    const pageSrc = readFileSync(INVOICE_PAGE, "utf8");
    const cssSrc = readFileSync(INVOICE_PRINT_CSS, "utf8");

    expect(pageSrc).toMatch(/import\s+["']\.\/print\.css["']\s*;/);
    expect(cssSrc).toContain("@media print");
    expect(cssSrc).toContain("body.kf-printing-invoice > *:not(.kf-invoice-print)");
    expect(cssSrc).toContain("display: none !important");
  });

  it("ComposeModal footer uses flex-wrap so Send email stays on-screen on 375px phones (BUG-004)", () => {
    const modalSrc = readFileSync(COMPOSE_MODAL, "utf8");
    const footerMatch = modalSrc.match(/footer=\{\s*<div className="([^"]+)"/);

    expect(footerMatch, "ComposeModal must render a footer wrapper div").not.toBeNull();
    expect(footerMatch?.[1]).toContain("flex-wrap");
  });
});
