import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ForgeStudioPanel } from "../forge-studio-panel";

const mockApiGet = vi.fn();
const mockApiPostSimple = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
  apiPostSimple: (...args: unknown[]) => mockApiPostSimple(...args),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("ForgeStudioPanel (LC-D59 KEYFLOWOS Forge)", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPostSimple.mockReset();
  });

  it("loads Forge templates and compiles a validated blueprint into E10 spec & guarded controller preview", async () => {
    mockApiGet
      .mockResolvedValueOnce({
        data: {
          templates: [
            {
              mode: "MODE_A_SELF_BUILDING_OS",
              moduleName: "ServiceContractOrder",
              tableName: "service_contract_orders",
              description: "Reusable service contract lifecycle",
              complianceMode: "STANDARD",
              requiredCapabilities: ["CAP-RECALL-AND-MAINTENANCE-CADENCE"],
              fields: [{ name: "contractCode", type: "string", required: true }],
              lifecycle: {
                initial: "DRAFT",
                states: ["DRAFT", "ACTIVE"],
                terminalStates: ["ACTIVE"],
                transitions: [{ from: "DRAFT", event: "ACTIVATE", to: "ACTIVE" }],
              },
              policy: { id: "keyflow.test", defaultDecision: "deny" },
              budgetCeiling: { maxRepairIterations: 3, maxLlmTokens: 40000, maxSpendUsdCents: 150 },
              acceptanceCriteria: { positiveCases: ["ok"], negativeControlCases: ["deny"] },
            },
          ],
        },
      })
      .mockResolvedValueOnce({ data: { blueprints: [] } });

    mockApiPostSimple.mockResolvedValueOnce({
      data: {
        kebabName: "service-contract-order",
        previews: [
          {
            path: "scripts/module-factory/specs/service-contract-order.spec.json",
            role: "E10_SPEC",
            content: '{"moduleName":"ServiceContractOrder"}',
          },
        ],
        mandatoryGates: ["tsc --noEmit"],
        promotionPolicy: {
          mode: "MODE_A_SELF_BUILDING_OS",
          mergeGate: "LC-D42",
          productionDeployApproval: "HUMAN_ONLY_D239_D240",
        },
      },
    });

    render(<ForgeStudioPanel businessId="biz-forge-1" />);

    await waitFor(() => {
      expect(screen.getByText("ServiceContractOrder")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Compile E10 Spec/i }));

    await waitFor(() => {
      expect(mockApiPostSimple).toHaveBeenCalledWith(
        "/businesses/biz-forge-1/forge/compile",
        expect.objectContaining({ blueprint: expect.objectContaining({ moduleName: "ServiceContractOrder" }) })
      );
      expect(screen.getByText("HUMAN_ONLY_D239_D240")).toBeTruthy();
    });
  });
});
