import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import {
  GENOME_ARCHETYPE_IDS,
  GENOME_MOBILE_MORPHS,
  morphHubLabel,
  resolveGenomeMobileMorph,
  v1HiddenModuleForPath,
} from "@keyflow/shared";
import { bottomBarFor } from "@/lib/nav-config";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [k: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("./operations-nav", () => ({
  useOperationsAccess: () => "write",
  navItemsForOperationsAccess: <T,>(items: T[]) => items,
  sectionsForOperationsAccess: <T,>(sections: T[]) => sections,
}));
vi.mock("./key-nav", () => ({
  sectionsForKey: <T,>(sections: T[]) => sections,
}));
vi.mock("@/hooks/use-key-enabled", () => ({
  useKeyEnabled: () => ({ enabled: true, known: true }),
}));

import { MobileBottomNavV2 } from "../mobile-bottom-nav-v2";

afterEach(() => {
  cleanup();
});

describe("Genome Mobile Morph (12 SMB archetypes)", () => {
  it("defines all 12 archetypes and routes every mobile tab & quick action exclusively to live V1 paths", () => {
    expect(GENOME_MOBILE_MORPHS).toHaveLength(12);
    expect(GENOME_MOBILE_MORPHS.map((m) => m.id)).toEqual([...GENOME_ARCHETYPE_IDS]);

    for (const morph of GENOME_MOBILE_MORPHS) {
      expect(morph.mobileTabs).toHaveLength(5);
      for (const tab of morph.mobileTabs) {
        const cleanPath = tab.href.split("?")[0];
        expect(v1HiddenModuleForPath(cleanPath), `${morph.id} tab ${tab.href}`).toBeUndefined();
      }
      for (const action of morph.recommendedQuickActions) {
        const cleanPath = action.href.split("?")[0];
        expect(v1HiddenModuleForPath(cleanPath), `${morph.id} action ${action.href}`).toBeUndefined();
      }
    }
  });

  it("resolves natural-language industries deterministically and returns null for unknown inputs", () => {
    expect(resolveGenomeMobileMorph("HVAC & AC repair")?.id).toBe("trades");
    expect(resolveGenomeMobileMorph("Dog grooming studio")?.id).toBe("pet_care");
    expect(resolveGenomeMobileMorph("Math tutoring academy")?.id).toBe("childcare");
    expect(resolveGenomeMobileMorph("Tax preparation & bookkeeping")?.id).toBe("bookkeeping");
    expect(resolveGenomeMobileMorph("unrecognized-business-xyz")).toBeNull();
    expect(resolveGenomeMobileMorph(null)).toBeNull();
    expect(morphHubLabel("schedule", "Schedule", "trades")).toBe("Jobs");
    expect(morphHubLabel("schedule", "Schedule", null)).toBe("Schedule");
  });

  it("morphs MobileBottomNavV2 hub labels when businessIndustry matches and keeps D-151 defaults when unset", () => {
    const hubs = bottomBarFor("services", null);

    const { rerender } = render(
      <MobileBottomNavV2
        pathname="/app/command-center"
        mobileDrawerOpen={false}
        setMobileDrawerOpen={() => {}}
        notifOpen={false}
        setNotifOpen={() => {}}
        unreadCount={0}
        bottomBarHubs={hubs}
      />,
    );

    const navDefault = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(navDefault).not.toHaveAttribute("data-genome-archetype");
    expect(screen.getByRole("link", { name: "Schedule" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Customers" })).toBeInTheDocument();

    rerender(
      <MobileBottomNavV2
        pathname="/app/command-center"
        mobileDrawerOpen={false}
        setMobileDrawerOpen={() => {}}
        notifOpen={false}
        setNotifOpen={() => {}}
        unreadCount={0}
        bottomBarHubs={hubs}
        businessIndustry="Home plumbing & AC repair"
      />,
    );

    const navTrades = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(navTrades).toHaveAttribute("data-genome-archetype", "trades");
    expect(screen.getByRole("link", { name: "Jobs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clients" })).toBeInTheDocument();
  });
});
