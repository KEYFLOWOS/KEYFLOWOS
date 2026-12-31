import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  apiGet: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  apiGet: h.apiGet,
}));

import { McpDirectoryCard } from "../mcp-directory-card";

beforeEach(() => {
  h.apiGet.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("UH-07 McpDirectoryCard in /app/key-connect", () => {
  it("renders bound MCP servers, expands curated catalog, and blocks SSRF/HTTP custom URLs client-side", async () => {
    h.apiGet.mockResolvedValue({
      data: {
        protocolVersion: "2026-07-28",
        curatedCatalog: [
          {
            key: "notion",
            name: "Notion",
            category: "productivity",
            description: "Read SOPs and wikis.",
            endpointUrl: "https://mcp.notion.com/mcp",
            authSpec: "oauth2.1_pkce_s256_rfc8707_rfc9728",
            defaultWriteApproval: true,
            recommendedScopes: ["read:content"],
            bound: true,
          },
        ],
        boundServers: [
          {
            key: "notion",
            name: "Notion",
            host: "mcp.notion.com",
            requireWriteApproval: true,
            pinnedToolCount: 3,
            quarantinedToolCount: 0,
          },
        ],
      },
      error: null,
    });

    render(<McpDirectoryCard businessId="biz_tt_01" />);

    await waitFor(() => {
      expect(screen.getByTestId("mcp-bound-servers")).toBeInTheDocument();
    });
    expect(screen.getByTestId("mcp-bound-servers")).toHaveTextContent("mcp.notion.com");
    expect(screen.getByTestId("mcp-bound-servers")).toHaveTextContent("Write Gate");

    fireEvent.click(screen.getByTestId("toggle-mcp-directory"));
    expect(screen.getByTestId("mcp-catalog-item-notion")).toHaveTextContent("Connected");

    // SSRF negative control in custom endpoint pre-check
    const urlInput = screen.getByTestId("mcp-custom-url-input");
    fireEvent.change(urlInput, { target: { value: "https://169.254.169.254/latest/meta-data/" } });
    expect(screen.getByTestId("mcp-custom-url-result")).toHaveTextContent("SSRF_BLOCKED_HOST");

    // Valid HTTPS public endpoint passes
    fireEvent.change(urlInput, { target: { value: "https://mcp.linear.app/mcp" } });
    expect(screen.getByTestId("mcp-custom-url-result")).toHaveTextContent("Verified HTTPS public endpoint");
  });
});
