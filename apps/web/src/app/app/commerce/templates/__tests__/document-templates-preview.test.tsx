import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_tpl_preview",
}));

vi.mock("@/lib/client", () => ({
  fetchDocumentTemplates: vi.fn(async () => ({
    data: {
      templates: [
        { id: "classic", type: "invoice", name: "Classic", isDefault: true },
        { id: "modern", type: "invoice", name: "Modern", isDefault: false },
        { id: "minimal", type: "invoice", name: "Minimal", isDefault: false },
        { id: "classic", type: "quote", name: "Classic", isDefault: true },
        { id: "modern", type: "quote", name: "Modern", isDefault: false },
        { id: "minimal", type: "quote", name: "Minimal", isDefault: false },
      ],
      branding: {
        primaryColor: "#1D4ED8",
        secondaryColor: "#0D9488",
      },
    },
    error: null,
  })),
  setDocumentTemplate: vi.fn(async () => ({ data: { ok: true }, error: null })),
}));

import DocumentTemplatesPage from "../page";

afterEach(() => {
  cleanup();
});

describe("DocumentTemplatesPage branded visual previews & navigation", () => {
  it("renders miniature layout previews for all 3 invoice & quote templates and links back to Sales & Branding", async () => {
    render(<DocumentTemplatesPage />);

    expect(await screen.findByTestId("template-preview-invoice-classic")).toBeTruthy();
    expect(screen.getByTestId("template-preview-invoice-modern")).toBeTruthy();
    expect(screen.getByTestId("template-preview-invoice-minimal")).toBeTruthy();
    expect(screen.getByTestId("template-preview-quote-classic")).toBeTruthy();
    expect(screen.getByTestId("template-preview-quote-modern")).toBeTruthy();
    expect(screen.getByTestId("template-preview-quote-minimal")).toBeTruthy();

    const brandLink = screen.getByTestId("edit-brand-colors-link");
    expect(brandLink.getAttribute("href")).toBe("/app/settings/business");
    expect(screen.getByRole("link", { name: /Back to Sales/i }).getAttribute("href")).toBe("/app/commerce");
  });
});
