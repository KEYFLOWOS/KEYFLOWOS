/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT R3 (board P241; review A of 7f82ff8a, NIT 5): sign-out can wait up to a few seconds
 * (the push release, then the logout), so its control says so and cannot be pressed again meanwhile.
 *
 *   SP-01  RED-BEFORE  the header's account menu: while signing out, its item reads "Signing out…" and is disabled
 *   SP-02  RED-BEFORE  the phone drawer: the same
 *   SP-03  control     not signing out: both read "Log out" and can be pressed
 *   SP-04  pin         (R4) while signing out, both are aria-busy; not otherwise
 *   SP-05  pin         (R4) pressing the header's Log out leaves its menu open (so "Signing out…" is seen)
 *   SP-06  pin         (R4) the app shell passes signingOut to both the header and the drawer (app/app/layout.tsx)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import fs from "node:fs";
import { join } from "node:path";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/app/command-center",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/components/key/key-agent", () => ({ openKey: vi.fn() }));
vi.mock("@/components/layout/new-entity-menu", () => ({ NewEntityMenu: () => null }));
vi.mock("@/components/layout/operations-nav", () => ({
  navItemsForOperationsAccess: (items: unknown[]) => items,
  sectionsForOperationsAccess: (sections: unknown[]) => sections,
  useOperationsAccess: () => ({ level: "full", loading: false }),
}));

import { AppHeader } from "@/components/layout/app-header";
import { MobileDrawer } from "@/components/layout/mobile-drawer";

afterEach(() => cleanup());

function header(signingOut: boolean, setUserMenuOpen: (v: boolean) => void = vi.fn(), handleLogout: () => void = vi.fn()) {
  render(
    <AppHeader
      setMobileDrawerOpen={vi.fn()}
      copilotModule={"general" as never}
      addMenuOpen={false}
      setAddMenuOpen={vi.fn()}
      notifications={[]}
      unreadCount={0}
      notifOpen={false}
      setNotifOpen={vi.fn()}
      notifRef={{ current: null }}
      markAllRead={async () => {}}
      displayName="Ada"
      initials="AL"
      avatarUrl={null}
      isAdminUser={false}
      userMenuOpen
      setUserMenuOpen={setUserMenuOpen as never}
      userMenuRef={{ current: null }}
      handleLogout={handleLogout}
      signingOut={signingOut}
    />,
  );
  return within(screen.getByRole("menu"));
}

function drawer(signingOut: boolean) {
  render(
    <MobileDrawer
      mobileDrawerOpen
      setMobileDrawerOpen={vi.fn()}
      pathname="/app/command-center"
      displayName="Ada"
      initials="AL"
      avatarUrl={null}
      visibleOperateSections={[]}
      visibleBuildSections={[]}
      visibleMoreNav={[]}
      meNav={[]}
      isSecondaryActive={() => false}
      isFeatureLocked={() => false}
      connectorAlertCount={0}
      isAdminUser={false}
      setKfStoreOpen={vi.fn()}
      handleLogout={vi.fn()}
      signingOut={signingOut}
    />,
  );
}

describe("sign-out says it is under way (P241 R3, review A NIT 5)", () => {
  it("SP-01 RED-BEFORE: the header's account menu: 'Signing out…', disabled", () => {
    const menu = header(true);
    const item = menu.getByRole("menuitem", { name: /signing out/i });
    expect(item).toBeDisabled();
    expect(menu.queryByRole("menuitem", { name: /^log out$/i })).toBeNull();
  });

  it("SP-02 RED-BEFORE: the phone drawer: 'Signing out…', disabled", () => {
    drawer(true);
    expect(screen.getByRole("button", { name: /signing out/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /^log out$/i })).toBeNull();
  });

  it("SP-03 control: not signing out, both read 'Log out' and can be pressed", () => {
    const menu = header(false);
    expect(menu.getByRole("menuitem", { name: /^log out$/i })).not.toBeDisabled();
    cleanup();
    drawer(false);
    expect(screen.getByRole("button", { name: /^log out$/i })).not.toBeDisabled();
  });

  it("SP-04 pin: while signing out both controls are aria-busy, and not otherwise", () => {
    const menu = header(true);
    expect(menu.getByRole("menuitem", { name: /signing out/i })).toHaveAttribute("aria-busy", "true");
    cleanup();
    drawer(true);
    expect(screen.getByRole("button", { name: /signing out/i })).toHaveAttribute("aria-busy", "true");
    cleanup();
    expect(header(false).getByRole("menuitem", { name: /^log out$/i })).not.toHaveAttribute("aria-busy");
    cleanup();
    drawer(false);
    expect(screen.getByRole("button", { name: /^log out$/i })).not.toHaveAttribute("aria-busy");
  });

  it("SP-05 pin: pressing the header's Log out signs out and leaves its menu open", () => {
    const setUserMenuOpen = vi.fn();
    const handleLogout = vi.fn();
    const menu = header(false, setUserMenuOpen, handleLogout);
    fireEvent.click(menu.getByRole("menuitem", { name: /^log out$/i }));
    expect(handleLogout).toHaveBeenCalledTimes(1);
    expect(setUserMenuOpen, "the menu was closed").not.toHaveBeenCalled();
  });

  it("SP-06 pin: the app shell passes signingOut to the header and to the drawer", () => {
    const source = fs.readFileSync(join(__dirname, "..", "..", "..", "app", "app", "layout.tsx"), "utf8");
    for (const tag of ["AppHeader", "MobileDrawer"]) {
      const at = source.indexOf(`<${tag}`);
      expect(at, `<${tag}> in app/app/layout.tsx`).toBeGreaterThan(-1);
      const element = source.slice(at, source.indexOf("/>", at));
      expect(element, `<${tag}> gets signingOut`).toMatch(/signingOut=\{layout\.signingOut\}/);
    }
  });
});
