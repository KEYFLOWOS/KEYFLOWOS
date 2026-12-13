/**
 * NAV-B-HIDE (Step 7, D-152, D-150): DormantFeatureGate + useModuleAccess legacy & switch behaviour.
 *
 * Verifies:
 *   1. Flag OFF & non-legacy business -> friendly hidden placeholder linking to /app/command-center
 *      (children never mounted).
 *   2. Flag OFF & legacy read in flight (known: false) -> fail-closed loading state (children never mounted).
 *   3. Flag OFF & business in legacy list -> read-only view with "Moved; coming back in <release>" notice.
 *   4. Flag OFF & advanced_crm per-business switch ON -> full access without read-only banner.
 *   5. Flag ON -> full access without querying legacy-modules.
 *   6. useModuleAccess / useModuleVisible return read-only visibility for legacy waitlist & procurement businesses.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, renderHook } from "@testing-library/react";

const state = vi.hoisted(() => ({
  flags: {
    financePack: false,
    salesPack: false,
    waitlist: false,
    procurement: false,
  } as Record<string, boolean>,
  legacy: { known: true, modules: [] as string[] },
  settings: { status: "ready" as const, sells: "both" as const, advancedCrm: false },
}));

vi.mock("@/lib/feature-flags", async (orig) => {
  const actual = await orig<typeof import("@/lib/feature-flags")>();
  return {
    ...actual,
    isFeatureEnabled: (key: string) => (key in state.flags ? state.flags[key] : false),
  };
});

vi.mock("@/lib/api/legacy-modules", () => ({
  useLegacyModules: () => state.legacy,
  useLegacyModule: (key: string) => ({
    known: state.legacy.known,
    has: state.legacy.known && state.legacy.modules.includes(key),
  }),
}));

vi.mock("@/lib/business-settings", () => ({
  useBusinessSettings: () => state.settings,
}));

import { DormantFeatureGate } from "../dormant-feature-gate";
import { useModuleAccess, useModuleVisible } from "@/lib/module-visibility";

afterEach(() => {
  cleanup();
  state.flags = { financePack: false, salesPack: false, waitlist: false, procurement: false };
  state.legacy = { known: true, modules: [] };
  state.settings = { status: "ready", sells: "both", advancedCrm: false };
});

describe("NAV-B-HIDE: DormantFeatureGate per-business legacy and switch behaviour", () => {
  it("hides a flagged-off module for a non-legacy business and links back to /app/command-center", () => {
    const childMounted = vi.fn();
    function Child() {
      childMounted();
      return <div data-testid="payroll-screen">Payroll Screen</div>;
    }

    render(
      <DormantFeatureGate flag="financePack" moduleKey="payroll" label="Payroll">
        <Child />
      </DormantFeatureGate>,
    );

    expect(childMounted).not.toHaveBeenCalled();
    expect(screen.queryByTestId("payroll-screen")).toBeNull();
    expect(screen.getByText(/Payroll is coming soon/i)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Back to KEYFLOW/i });
    expect(link).toHaveAttribute("href", "/app/command-center");
  });

  it("fails closed while legacy-modules read is still in flight (known: false)", () => {
    state.legacy = { known: false, modules: [] };
    const childMounted = vi.fn();
    function Child() {
      childMounted();
      return <div data-testid="payroll-screen">Payroll Screen</div>;
    }

    const { container } = render(
      <DormantFeatureGate flag="financePack" moduleKey="payroll" label="Payroll">
        <Child />
      </DormantFeatureGate>,
    );

    expect(childMounted).not.toHaveBeenCalled();
    expect(screen.queryByTestId("payroll-screen")).toBeNull();
    expect(container.querySelector("[data-v1-gate-loading='true']")).not.toBeNull();
  });

  it("renders a read-only view with 'Moved; coming back in V1.2' banner for a legacy payroll business", () => {
    state.legacy = { known: true, modules: ["payroll"] };

    const { container } = render(
      <DormantFeatureGate flag="financePack" moduleKey="payroll" label="Payroll">
        <div data-testid="payroll-screen">Legacy Payroll Run #42</div>
      </DormantFeatureGate>,
    );

    expect(screen.getByTestId("payroll-screen")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Moved; coming back in V1\.2/i);
    expect(container.querySelector("[data-v1-legacy-readonly='true']")).not.toBeNull();
  });

  it("unlocks Deals/Companies (advanced_crm) in full access when the per-business advancedCrm switch is ON", () => {
    state.settings = { status: "ready", sells: "both", advancedCrm: true };

    render(
      <DormantFeatureGate flag="salesPack" moduleKey="advanced_crm" label="Deals">
        <div data-testid="deals-board">Deals Board</div>
      </DormantFeatureGate>,
    );

    expect(screen.getByTestId("deals-board")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("renders children directly when the build-time flag is ON", () => {
    state.flags.financePack = true;
    state.legacy = { known: false, modules: [] };

    render(
      <DormantFeatureGate flag="financePack" moduleKey="payroll" label="Payroll">
        <div data-testid="payroll-screen">Payroll Dev</div>
      </DormantFeatureGate>,
    );

    expect(screen.getByTestId("payroll-screen")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("useModuleAccess exposes read-only access for legacy waitlist and procurement businesses", () => {
    state.legacy = { known: true, modules: ["waitlist", "procurement"] };

    const { result: waitlist } = renderHook(() => useModuleAccess("waitlist"));
    const { result: procurement } = renderHook(() => useModuleAccess("procurement"));
    const { result: payroll } = renderHook(() => useModuleVisible("payroll"));

    expect(waitlist.current).toMatchObject({ visible: true, readOnly: true, loading: false, returnsIn: "V1.2" });
    expect(procurement.current).toMatchObject({ visible: true, readOnly: true, loading: false });
    expect(payroll.current).toBe(false);
  });
});
