import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { KeyChatProvider, useKeyChat } from "../key-chat-store";
import { KeyModelSwitcher } from "../key-model-switcher";
import { KeyConvergenceHubDrawer } from "../key-convergence-hub-drawer";

function StoreInspector() {
  const { selectedModel, enabledTools, input } = useKeyChat();
  return (
    <div>
      <span data-testid="selected-provider">{selectedModel.provider}</span>
      <span data-testid="selected-model-id">{selectedModel.modelId ?? "auto"}</span>
      <span data-testid="enabled-tools">{enabledTools.join(",")}</span>
      <span data-testid="chat-input">{input}</span>
    </div>
  );
}

describe("KEY-HUB-UI-01 — Multi-LLM Switcher & Live Convergence Hub Drawer", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("switches LLM providers (Auto -> Anthropic Claude -> OpenRouter) and persists preference", () => {
    render(
      <KeyChatProvider>
        <KeyModelSwitcher />
        <StoreInspector />
      </KeyChatProvider>,
    );

    expect(screen.getByTestId("selected-provider").textContent).toBe("auto");

    fireEvent.click(screen.getByRole("button", { name: "Select AI model provider" }));
    fireEvent.click(screen.getByRole("option", { name: /Anthropic Claude/i }));

    expect(screen.getByTestId("selected-provider").textContent).toBe("anthropic");
    expect(screen.getByTestId("selected-model-id").textContent).toBe("claude-3-5-sonnet-20241022");

    fireEvent.click(screen.getByRole("button", { name: "Select AI model provider" }));
    fireEvent.click(screen.getByRole("option", { name: /OpenRouter/i }));

    expect(screen.getByTestId("selected-provider").textContent).toBe("openrouter");
    const saved = JSON.parse(window.sessionStorage.getItem("kf:key-hub:selected-model") ?? "{}");
    expect(saved.provider).toBe("openrouter");
  });

  it("renders live CONVERGENCE-EPOCH ratings (EFI/CAS/SCI), toggles tools, and inserts /converge prompt", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        readOnly: true,
        source: "architecture/CONVERGENCE-EPOCH.json",
        epochSha256: "d87e459c25b3f669000000000000000000000000000000000000000000000000",
        constitution: {
          totalClauses: 563,
          manifestSha256: "f".repeat(64),
          paperGreenViolations: 0,
          unmappedOwnerRulings: 0,
          projectionDriftCount: 0,
        },
        ratings: {
          epochFreshnessIndexPct: 100,
          constitutionalAlignmentScorePct: 100,
          seamContentionIndex: 0,
          surfaceSyncLagEpochs: 0,
        },
        streamFold: {
          totalUniqueEvents: 4,
          convergedCount: 4,
          activeLeaseCount: 2,
          holdCount: 0,
          rejectedHardBanCount: 0,
          quarantinedTruthCount: 0,
        },
        pendingOwnerRatification: [{ proposalId: "D-499" }],
      }),
    }) as unknown as typeof fetch;

    render(
      <KeyChatProvider>
        <KeyConvergenceHubDrawer />
        <StoreInspector />
      </KeyChatProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Open Convergence & Tools Hub" }).textContent).toContain(
        "Epoch d87e459 · CAS 100%",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Open Convergence & Tools Hub" }));

    expect(screen.getByText("563 clauses · 0 paper rules")).toBeTruthy();
    expect(screen.getByText("2 leases · 1 pending")).toBeTruthy();

    const mcpSwitch = screen.getByRole("switch", { name: /MCP Tool Servers/i });
    expect(mcpSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(mcpSwitch);
    expect(screen.getByTestId("enabled-tools").textContent).not.toContain("mcp");

    fireEvent.click(screen.getByRole("button", { name: "Converge Active Streams in Chat" }));
    expect(screen.getByTestId("chat-input").textContent).toContain(
      "Converge my active streams against the Living Constitution",
    );
  });

  it("degrades gracefully in tenant mode when /api/system/convergence/epoch returns 403 Forbidden", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
    }) as unknown as typeof fetch;

    render(
      <KeyChatProvider>
        <KeyConvergenceHubDrawer />
      </KeyChatProvider>,
    );

    const btn = screen.getByRole("button", { name: "Open Convergence & Tools Hub" });
    await waitFor(() => {
      expect(btn.textContent).toContain("Hub · 5 tools");
    });

    fireEvent.click(btn);
    expect(screen.getByText(/Tenant mode active/i)).toBeTruthy();
  });

  it("discovers live installed Ollama models from /ai/fabric/status and upgrades stale llama-3.1-70b selection", async () => {
    window.localStorage.setItem("kf_business_id", "biz_ollama_1");
    window.sessionStorage.setItem(
      "kf:key-hub:selected-model",
      JSON.stringify({ provider: "ollama", modelId: "llama-3.1-70b", label: "Local Ollama" }),
    );
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          configured: true,
          mode: "DIRECT_OLLAMA",
          activeLocalNodes: 1,
          totalNodes: 1,
          overflowPolicy: "DIRECT_SINGLE_NODE",
          directOllamaConfigured: true,
          installedModels: ["qwen2.5-coder:7b", "llama3.1:8b"],
          defaultOllamaModel: "qwen2.5-coder:7b",
          preferLocalOllama: true,
          snapshot: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(
      <KeyChatProvider>
        <KeyModelSwitcher />
        <StoreInspector />
      </KeyChatProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("selected-model-id").textContent).toBe("qwen2.5-coder:7b");
    });

    fireEvent.click(screen.getByRole("button", { name: "Select AI model provider" }));
    const llamaOption = screen.getByRole("option", { name: /llama3\.1:8b/i });
    fireEvent.click(llamaOption);

    expect(screen.getByTestId("selected-provider").textContent).toBe("ollama");
    expect(screen.getByTestId("selected-model-id").textContent).toBe("llama3.1:8b");
    window.localStorage.removeItem("kf_business_id");
  });
});
