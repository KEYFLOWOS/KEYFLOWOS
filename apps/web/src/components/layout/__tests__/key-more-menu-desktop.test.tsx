/**
 * KEY-JOURNEY-K (JOURNEYS-GREEN slice; RND-N-JOURNEYS-RED-18 section 6 item 9; owner ruling D-402 (7), OQ-N-04):
 * the desktop More menu loses its KEY section. KEY opens from the header button and Ctrl+J. The ruling is desktop only:
 * the phone drawer keeps KEY's section, and under KEY_DISABLED nothing changes (key-off-nav.test.tsx, KON-01 to KON-04,
 * still holds). Scope: the More panel only. The desktop rail's own KEY link (desktop-sidebar.tsx, pinned by KON-04) is
 * not covered by D-402 (7) and is not tested here; journey K2's "no KEY door outside the header" also sees that link.
 *
 * Mounted on the real sidebar and drawer with the real nav-config sections and the real client, KEY on (GET
 * /identity/me answers keyDisabled: false); only `fetch` and the router are stubbed (the pattern of key-off-nav).
 *
 *   KMD-01 RED-BEFORE  desktop More open, KEY on: no KEY section (no heading reading KEY, no link into its screens)
 *   KMD-02 CONTROL     desktop More open, KEY on: the other More sections still show
 *   KMD-03 CONTROL     phone drawer open, KEY on: the KEY section still shows there
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, waitFor, cleanup, act, within } from "@testing-library/react";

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
import { buildSections, operateSections } from "@/lib/nav-config";
import { resetKeySwitchForTests } from "@/hooks/use-key-enabled";

const KEY_SECTION_HREFS = (buildSections.find((s) => s.id === "key")?.items ?? []).map((i) => i.href);

function serveKeyOn() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "GET" && pathname === "/identity/me") {
      return new Response(JSON.stringify({ id: "usr_kmd", email: "owner@kmd.test", keyDisabled: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ message: "Service Unavailable" }), { status: 503, headers: { "Content-Type": "application/json" } });
  }));
}

const noop = () => {};

function DesktopMoreOpen() {
  return (
    <DesktopSidebar
      drawerSurface="operate"
      setDrawerSurface={noop}
      isPrimaryActive={() => false}
      visibleOperateSections={operateSections}
      visibleBuildSections={buildSections}
      visibleMoreNav={[]}
      meNav={[]}
      isSecondaryActive={() => false}
      isFeatureLocked={() => false}
      connectorAlertCount={0}
      isAdminUser={false}
      setKfStoreOpen={noop}
    />
  );
}

function PhoneDrawerOpen() {
  return (
    <MobileDrawer
      mobileDrawerOpen
      setMobileDrawerOpen={noop}
      pathname="/app/command-center"
      displayName="Owner"
      initials="O"
      avatarUrl={null}
      visibleOperateSections={operateSections}
      visibleBuildSections={buildSections}
      visibleMoreNav={[]}
      meNav={[]}
      isSecondaryActive={() => false}
      isFeatureLocked={() => false}
      connectorAlertCount={0}
      isAdminUser={false}
      setKfStoreOpen={noop}
      handleLogout={noop}
    />
  );
}

/** The desktop More drawer: the panel under its "More" heading (not the rail beside it). */
function desktopMorePanel(): HTMLElement {
  const heading = screen.getByRole("heading", { level: 2, name: "More" });
  const panel = heading.closest("div.flex-col");
  if (!(panel instanceof HTMLElement)) throw new Error("the desktop More panel was not found");
  return panel;
}

/** KEY's section in a panel: a heading reading KEY, or a link into one of the section's screens. */
function keySectionIn(panel: HTMLElement): string[] {
  const found: string[] = [];
  for (const el of Array.from(panel.querySelectorAll("h2, h3, h4, a, button"))) {
    if ((el.textContent ?? "").trim() === "KEY") found.push(`${el.tagName.toLowerCase()} reading KEY`);
  }
  for (const a of Array.from(panel.querySelectorAll("a"))) {
    const href = a.getAttribute("href") ?? "";
    if (KEY_SECTION_HREFS.includes(href)) found.push(`KEY section link -> ${href}`);
  }
  return found;
}

/** Waits until useKeyEnabled has read KEY on (the desktop rail's KEY link only renders then). */
async function keyOnSettled() {
  await waitFor(() => expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

beforeEach(() => {
  resetKeySwitchForTests();
  window.localStorage.setItem("kf_token", "tok_kmd");
  window.localStorage.setItem("kf_business_id", "biz_kmd");
  serveKeyOn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetKeySwitchForTests();
});

describe("KEY-JOURNEY-K K2: the desktop More menu has no KEY section (D-402 (7))", () => {
  it("KMD-01 RED-BEFORE: desktop More open, KEY on: no KEY section in the More panel", async () => {
    render(<DesktopMoreOpen />);
    await keyOnSettled();
    expect(keySectionIn(desktopMorePanel())).toEqual([]);
  });

  it("KMD-02 CONTROL: desktop More open, KEY on: the other More sections still show", async () => {
    render(<DesktopMoreOpen />);
    await keyOnSettled();
    const panel = desktopMorePanel();
    for (const section of buildSections.filter((s) => s.id !== "key")) {
      expect(within(panel).getAllByText(section.label).length, `More still shows ${section.label}`).toBeGreaterThan(0);
    }
  });

  it("KMD-03 CONTROL: phone drawer open, KEY on: the KEY section still shows there", async () => {
    render(<PhoneDrawerOpen />);
    await keyOnSettled();
    const hrefs = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/app/key-autonomy");
  });
});
