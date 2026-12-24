import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { KeyFabricStatusBadge } from "../key-fabric-status-badge";

const mockFetchAiFabricStatus = vi.fn();
const mockGetStoredBusinessId = vi.fn();

vi.mock("@/lib/api/ai-fabric", () => ({
  fetchAiFabricStatus: (...args: unknown[]) => mockFetchAiFabricStatus(...args),
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => mockGetStoredBusinessId(),
}));

describe("KeyFabricStatusBadge (Wave 3B)", () => {
  beforeEach(() => {
    mockFetchAiFabricStatus.mockReset();
    mockGetStoredBusinessId.mockReturnValue("biz_tt_01");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Local $0 badge when federated laptop node is online", async () => {
    mockFetchAiFabricStatus.mockResolvedValue({
      data: {
        configured: true,
        mode: "FEDERATED_ZERO_DOLLAR",
        activeLocalNodes: 1,
        totalNodes: 1,
        overflowPolicy: "BOUNDED_CLOUD_OVERFLOW",
        directOllamaConfigured: false,
        snapshot: null,
      },
      error: null,
    });

    render(<KeyFabricStatusBadge />);
    const badge = await screen.findByTestId("key-fabric-status-badge");
    expect(badge.textContent).toContain("Local $0");
  });

  it("renders Cloud Fallback badge when federated nodes are asleep (activeLocalNodes = 0)", async () => {
    mockFetchAiFabricStatus.mockResolvedValue({
      data: {
        configured: true,
        mode: "FEDERATED_ZERO_DOLLAR",
        activeLocalNodes: 0,
        totalNodes: 1,
        overflowPolicy: "BOUNDED_CLOUD_OVERFLOW",
        directOllamaConfigured: false,
        snapshot: null,
      },
      error: null,
    });

    render(<KeyFabricStatusBadge />);
    const badge = await screen.findByTestId("key-fabric-status-badge");
    expect(badge.textContent).toContain("Cloud Fallback");
  });

  it("renders nothing on CLOUD_ONLY deployments or API errors", async () => {
    mockFetchAiFabricStatus.mockResolvedValue({
      data: {
        configured: false,
        mode: "CLOUD_ONLY",
        activeLocalNodes: 0,
        totalNodes: 0,
        overflowPolicy: null,
        directOllamaConfigured: false,
        snapshot: null,
      },
      error: null,
    });

    const { container } = render(<KeyFabricStatusBadge />);
    await waitFor(() => expect(mockFetchAiFabricStatus).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });
});
