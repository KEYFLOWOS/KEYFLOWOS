/**
 * V1-KEY-OFF-NAV (owner ruling D-368: the KEY kill switch is fixed first; journey K1 and the journey harness smoke
 * on desktop): under KEY_DISABLED no KEY UI may render (apps/web/e2e/journeys/README.md, the key-disabled variant:
 * "no button or link naming KEY"). The header's Ask KEY door already follows useKeyEnabled (KSS-W03), and so do the
 * phone surfaces the journeys drive; the desktop rail's own KEY link (desktop-sidebar.tsx) and the KEY section of
 * the More menus (nav-config buildSections "key": Chat, Inbox, Worker, Autonomy, Modes, Data Inbox, Capture, shown
 * by the desktop More drawer, the mobile drawer and the module launcher) did not.
 *
 * The rule is the one useKeyEnabled sets (fail closed): the KEY section shows only once GET /identity/me has
 * answered keyDisabled: false; while that read is in flight, when it fails and when it says keyDisabled: true, it
 * does not render. The rail's KEY link is gone in every state (owner ruling D-404 (1); KON-04).
 *
 * Mounted on the real sidebar, drawer and bottom nav with the real nav-config sections and the real client; only
 * `fetch` and the router are stubbed (the pattern of operations-nav-scope.test.tsx).
 *
 *   KON-01 RED-BEFORE  keyDisabled true: no link named KEY and no link into a KEY section page, on any surface
 *   KON-02 RED-BEFORE  /identity/me still in flight: the same (no flash of KEY before the answer)
 *   KON-03 RED-BEFORE  /identity/me failed: the same
 *   KON-04 RED-BEFORE  keyDisabled false: the KEY section shows (phone drawer), and the desktop rail has no KEY link
 *                      (owner ruling D-404 (1), OQ-KJK-K2-RAIL-LINK option (a): under D-263 and journey K2, KEY opens
 *                      only from the header button or Ctrl+J / Cmd+J; this case used to pin the rail link, D-368)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, waitFor, cleanup, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(),
    refresh: vi.fn(), prefetch: vi.fn(),
  }),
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
import { MobileBottomNavV2 } from "../mobile-bottom-nav-v2";
import { buildSections, operateSections } from "@/lib/nav-config";
import { resetKeySwitchForTests } from "@/hooks/use-key-enabled";

const KEY_SECTION_HREFS = (buildSections.find((s) => s.id === "key")?.items ?? []).map((i) => i.href);

type Me = { keyDisabled: boolean } | "pending" | "fails";

let releaseMe: (() => void) | null = null;

function serve(me: Me) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "GET" && pathname === "/identity/me") {
      if (me === "pending") {
        await new Promise<void>((resolve) => {
          releaseMe = resolve;
        });
        return new Response(JSON.stringify({ message: "late" }), { status: 503, headers: { "Content-Type": "application/json" } });
      }
      if (me === "fails") {
        return new Response(JSON.stringify({ message: "Service Unavailable" }), { status: 503, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ id: "usr_kon", email: "owner@kon.test", keyDisabled: me.keyDisabled }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ message: "Service Unavailable" }), { status: 503, headers: { "Content-Type": "application/json" } });
  }));
}

/** The three nav surfaces as app/app/layout.tsx mounts them, each open on its More menu, with the real sections. */
function NavSurfaces() {
  const noop = () => {};
  return (
    <>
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
      <MobileBottomNavV2
        pathname="/app/command-center"
        mobileDrawerOpen={false}
        setMobileDrawerOpen={noop}
        notifOpen={false}
        setNotifOpen={noop}
        unreadCount={0}
        visibleOperateSections={operateSections}
        visibleBuildSections={buildSections}
        visibleMoreNav={[]}
      />
    </>
  );
}

function renderNav() {
  render(<NavSurfaces />);
  act(() => {
    window.dispatchEvent(new Event("kf:open-module-launcher"));
  });
}

/** Every KEY door rendered: a link whose accessible name or text is exactly KEY, or a link into the KEY section. */
function keyDoors(): string[] {
  const found: string[] = [];
  for (const a of Array.from(document.querySelectorAll("a"))) {
    const href = a.getAttribute("href") ?? "";
    const name = (a.getAttribute("aria-label") ?? a.textContent ?? "").trim();
    if (/^KEY$/i.test(name)) found.push(`link named KEY -> ${href}`);
    if (KEY_SECTION_HREFS.includes(href)) found.push(`KEY section link -> ${href}`);
  }
  for (const el of Array.from(document.querySelectorAll("h2, h3, h4, p, span, button"))) {
    if (el.closest("a")) continue;
    if ((el.textContent ?? "").trim() === "KEY") found.push(`a heading or control reading KEY (${el.tagName.toLowerCase()})`);
  }
  return found;
}

beforeEach(() => {
  resetKeySwitchForTests();
  window.localStorage.setItem("kf_token", "tok_kon");
  window.localStorage.setItem("kf_business_id", "biz_kon");
});

afterEach(() => {
  releaseMe?.();
  releaseMe = null;
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetKeySwitchForTests();
});

describe("V1-KEY-OFF-NAV: no KEY door in the nav unless the server said KEY is on (D-368)", () => {
  it("KON-01 RED-BEFORE: keyDisabled true: no link named KEY and no KEY section link on any surface", async () => {
    serve({ keyDisabled: true });
    renderNav();
    await waitFor(() => expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    // The rest of the nav still renders (not an empty render).
    expect(screen.getAllByRole("link").length).toBeGreaterThan(5);
    expect(keyDoors()).toEqual([]);
  });

  it("KON-02 RED-BEFORE: while /identity/me is in flight, no KEY door shows", async () => {
    serve("pending");
    renderNav();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getAllByRole("link").length).toBeGreaterThan(5);
    expect(keyDoors()).toEqual([]);
  });

  it("KON-03 RED-BEFORE: when /identity/me fails, no KEY door shows", async () => {
    serve("fails");
    renderNav();
    await waitFor(() => expect((globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(keyDoors()).toEqual([]);
  });

  it("KON-04 RED-BEFORE: keyDisabled false: the KEY section shows, and the desktop rail has no KEY link (D-404 (1))", async () => {
    serve({ keyDisabled: false });
    renderNav();
    // The server's answer has landed: the KEY section (phone drawer) shows, so a missing rail link is not a timing gap.
    await waitFor(() => {
      const hrefs = Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href"));
      expect(hrefs).toContain("/app/key-autonomy");
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const rail = document.querySelector('aside[aria-label="Main navigation"]');
    expect(rail).not.toBeNull();
    // The rail itself still renders its hub links (not an empty render).
    expect(rail!.querySelectorAll("a").length).toBeGreaterThan(0);
    const railKeyLinks = Array.from(rail!.querySelectorAll("a"))
      .filter((a) => /^KEY$/i.test((a.getAttribute("aria-label") ?? a.textContent ?? "").trim()) || a.getAttribute("href") === "/app/key/chat")
      .map((a) => `${(a.getAttribute("aria-label") ?? a.textContent ?? "").trim()} -> ${a.getAttribute("href")}`);
    expect(railKeyLinks).toEqual([]);
    expect(document.querySelector('a[aria-label="KEY"][href="/app/key/chat"]')).toBeNull();
  });
});
