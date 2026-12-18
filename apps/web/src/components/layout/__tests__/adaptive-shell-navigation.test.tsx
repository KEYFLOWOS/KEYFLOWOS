import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  isHrefDormantForAdaptivePlan,
  resolveAdaptiveShellNavigation,
  resolveAdaptiveWorkspace,
} from "@keyflow/shared";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/command-center",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

import { DesktopSidebar } from "../desktop-sidebar";
import { MobileDrawer } from "../mobile-drawer";
import { buildSections, hubNav, operateSections } from "@/lib/nav-config";
import { writeAdaptiveWorkspacePrefs } from "@/lib/adaptive-workspace-store";
import { resetKeySwitchForTests } from "@/hooks/use-key-enabled";

const noop = () => {};

describe("D01: Global Shell & Sidebar Self-Adaptation (DesktopSidebar + MobileDrawer + Shared Resolver)", () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    resetKeySwitchForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ id: "u1", keyDisabled: false }), { status: 200 })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("D01-01: shared resolveAdaptiveShellNavigation & isHrefDormantForAdaptivePlan focus routes cleanly across industries and never lock out core doors", () => {
    const salonPlan = resolveAdaptiveWorkspace({ packId: "salon_studio" });
    const salonShell = resolveAdaptiveShellNavigation(salonPlan);
    expect(salonShell.activeHubIds).toContain("today");
    expect(salonShell.activeHubIds).toContain("schedule");
    expect(salonShell.activeHubIds).toContain("sales");
    expect(salonShell.activeHubIds).toContain("settings");
    expect(isHrefDormantForAdaptivePlan("/app/bookings", salonPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/procurement", salonPlan)).toBe(true);
    // ATLAS-E6 (M4, T8): the salon pack enables CAP-LOT-EXPIRY-UOM, so inventory is part of its derived needs.
    expect(isHrefDormantForAdaptivePlan("/app/inventory", salonPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/assets", salonPlan)).toBe(true);
    // Core doors are NEVER marked dormant
    expect(isHrefDormantForAdaptivePlan("/app/command-center", salonPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/workspace", salonPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/approvals", salonPlan)).toBe(false);

    const hvacPlan = resolveAdaptiveWorkspace({ packId: "hvac_field_service" });
    // ATLAS-E6 (lintPack: no pack default need routes to a v1-hidden page): HVAC's default needs are its
    // v1 engine pages (bookings for recalls, inventory for lots); /app/assets and /app/procurement are v1-hidden.
    expect(isHrefDormantForAdaptivePlan("/app/bookings", hvacPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/inventory", hvacPlan)).toBe(false);
    expect(isHrefDormantForAdaptivePlan("/app/assets", hvacPlan)).toBe(true);
    expect(isHrefDormantForAdaptivePlan("/app/procurement", hvacPlan)).toBe(true);
    expect(isHrefDormantForAdaptivePlan("/app/events", hvacPlan)).toBe(true);
    expect(isHrefDormantForAdaptivePlan("/app/payroll", hvacPlan)).toBe(true);
  });

  it("D01-02: unconfigured default state hides ZERO hubs or drawer sections in DesktopSidebar", () => {
    render(
      <DesktopSidebar
        drawerSurface="operate"
        setDrawerSurface={noop}
        isPrimaryActive={() => false}
        visibleHubs={hubNav}
        visibleOperateSections={operateSections}
        visibleBuildSections={buildSections}
        visibleMoreNav={[]}
        meNav={[]}
        isSecondaryActive={() => false}
        isFeatureLocked={() => false}
        connectorAlertCount={0}
        isAdminUser={false}
      />,
    );

    expect(screen.queryByTestId("sidebar-dormant-section")).toBeNull();
    // Every hub from hubNav remains visible on the rail by default
    for (const hub of hubNav) {
      expect(screen.getAllByRole("link", { name: hub.label }).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("D01-03: activating a focused workspace profile tucks dormant hubs & routes into a 1-click Dormant capacity tray in DesktopSidebar and MobileDrawer", () => {
    writeAdaptiveWorkspacePrefs({
      packId: "salon_studio",
      selectedNeeds: ["appointments_recalls", "quotes_invoices", "staff_commissions"],
      plainEnglishNeeds: "Hair salon bookings, quick checkout, and stylist commissions",
      shellFocusEnabled: true,
    });

    const { unmount } = render(
      <DesktopSidebar
        drawerSurface="operate"
        setDrawerSurface={noop}
        isPrimaryActive={() => false}
        visibleHubs={hubNav}
        visibleOperateSections={operateSections}
        visibleBuildSections={buildSections}
        visibleMoreNav={[]}
        meNav={[]}
        isSecondaryActive={() => false}
        isFeatureLocked={() => false}
        connectorAlertCount={0}
        isAdminUser={false}
      />,
    );

    // Dormant capacity tray appears and starts collapsed
    expect(screen.getByTestId("sidebar-dormant-section")).toBeTruthy();
    expect(screen.queryByTestId("sidebar-dormant-list")).toBeNull();

    // Expanding Dormant capacity reveals tucked items and Customize link
    fireEvent.click(screen.getByTestId("sidebar-dormant-toggle"));
    const desktopDormantList = screen.getByTestId("sidebar-dormant-list");
    expect(desktopDormantList.textContent).toContain("Customize active workspace");
    unmount();

    render(
      <MobileDrawer
        mobileDrawerOpen={true}
        setMobileDrawerOpen={noop}
        pathname="/app/command-center"
        displayName="Owner"
        initials="OW"
        avatarUrl={null}
        visibleOperateSections={operateSections}
        visibleBuildSections={buildSections}
        visibleMoreNav={[]}
        meNav={[]}
        isSecondaryActive={() => false}
        isFeatureLocked={() => false}
        connectorAlertCount={0}
        isAdminUser={false}
        handleLogout={noop}
      />,
    );

    expect(screen.getByTestId("mobile-dormant-section")).toBeTruthy();
    expect(screen.queryByTestId("mobile-dormant-list")).toBeNull();
    fireEvent.click(screen.getByTestId("mobile-dormant-toggle"));
    expect(screen.getByTestId("mobile-dormant-list").textContent).toContain("Customize active workspace");
  });
});
