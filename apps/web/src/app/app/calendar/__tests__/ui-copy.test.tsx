/**
 * SWP-UI-COPY (BUG-124, journey F): plain words instead of developer text in Calendar's New event sheet and in
 * Settings > KEY.
 *
 * WHY this test exists:
 *   UC-01  An end at or before the start was sent to the server, and the member was shown the server's own words,
 *          "endAt must be after startAt". The sheet now says so plainly before anything is sent.
 *   UC-02  The New event sheet read and wrote times in the browser's zone. A business in Port of Spain whose owner
 *          is travelling, or whose browser is set to another zone, got events at the wrong hour. The sheet now works
 *          in the business's time zone (Business.timezone, cached by the workspace), says which zone that is, and
 *          sends it with the event.
 *   UC-03  The same for a day picked on the calendar: 09:00 that day, in the business's zone. The calendar keeps the
 *          sheet mounted and only opens it (master-calendar.tsx), so the start is set when the sheet opens (UC-03c),
 *          not once at first render.
 *   UC-04  Settings > KEY counted "1 team members", and its heading and labels used internal names: "L4 AI Settings",
 *          "Manager-tier", "tier-4 authority", the raw member kinds "membership" and "staff", and the raw grant
 *          values "USER" and "tier4_operations" cut down to "operations".
 *          R1 (review A, D-303): the table lists app logins and booking staff, so the count names both ("1 team
 *          member", "3 booking staff"), never booking staff as team members (UC-04b to UC-04d); every scope and
 *          grantee kind is pinned (UC-06b).
 *          R2 (review B): pending invites are neither team members nor app logins (UC-04e); when the team list is
 *          refused no such claim is made (UC-04f); the page is "KEY AI" in the tab, index, sidebar and governance hub
 *          (UC-13, UC-13b); every Settings tab is named (UC-10b); the copy pins N10 to N14.
 *   UC-08  Journey J10: Schedule's Staff screen (Bookings > Setup > Staff, catalog-capacity-tab.tsx) did not say that
 *          booking staff are people you schedule, not app logins, and did not point to Settings > Team for logins;
 *          it called them "team members", the name Settings > Team gives app logins.
 *   UC-10  The Settings tab strip named the page "L4 AI" (and its continuity header "Configure L4 AI").
 *   UC-11  The breadcrumb on Settings > KEY read "Settings > Ai" (the route segment, title-cased).
 *   UC-09  At phone width the Setup tabs hide their text label, so the Staff tab had no name (J10 at 375px).
 *
 * The client calls are stubbed at @/lib/client (the payload the sheet sends is what is checked) and the toast at
 * sonner. The workspace cache is the real one (lib/workspace), so the business zone comes from where the app keeps it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ComponentType } from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const client = vi.hoisted(() => ({
  createCalendarEvent: vi.fn(),
  fetchAiSettings: vi.fn(),
  fetchSkills: vi.fn(),
  fetchAuthorityGrants: vi.fn(),
  fetchTeamCapacity: vi.fn(),
  updateAiSettings: vi.fn(),
}));

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, ...client };
});

/** GET .../team (Settings > Team's list, with invitePending), as the page reads it; other reads go through. */
const teamRead = vi.hoisted(() => ({ answer: { data: [] as unknown, error: null as string | null, status: 200 } }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    apiGet: (path: string, ...rest: unknown[]) =>
      /\/identity\/businesses\/[^/]+\/team$/.test(path)
        ? Promise.resolve(teamRead.answer)
        : (actual.apiGet as (...a: unknown[]) => unknown)(path, ...rest),
  };
});

vi.mock("@/hooks/use-key-enabled", () => ({
  useKeyEnabled: () => ({ enabled: true, known: true }),
  useKeySwitchFailed: () => false,
  retryKeySwitch: () => {},
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/settings/ai",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/navigation-context", () => ({
  useNavigationContext: () => ({ getOriginContext: () => null, setCurrentMeta: () => {} }),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

import { toast } from "sonner";
import { settle, clickAndSettle } from "@/test/settle";
import { setCachedBusiness, setStoredBusinessId } from "@/lib/workspace";
import { CreateEventDialog } from "../create-event-dialog";
import AiSettingsPage from "../../settings/ai/page";
import SettingsLayout from "../../settings/layout";
import { OriginAwareBreadcrumbs } from "@/components/ui/origin-aware-breadcrumbs";
import CatalogCapacityTab from "../../bookings/components/catalog-capacity-tab";
import SettingsIndexPage from "../../settings/page";
import { hubNav } from "@/lib/nav-config";
import { SEMANTIC_TAB_MAP } from "@/lib/semantic-routes";
import fs from "node:fs";
import path from "node:path";

const BUSINESS = "biz_ui_copy_1";
/** A business zone that is not the test process's zone, with no daylight saving: UTC+9 all year. */
const BUSINESS_ZONE = "Asia/Tokyo";

function useBusinessZone(timezone: string) {
  setStoredBusinessId(BUSINESS);
  setCachedBusiness({ id: BUSINESS, name: "UI Copy Ltd", timezone });
}

function renderSheet(defaultDate: Date | null = null) {
  return render(
    <CreateEventDialog open businessId={BUSINESS} defaultDate={defaultDate} onClose={() => {}} onCreated={() => {}} />,
  );
}

/** The sheet's datetime-local inputs, in order: Start, End. */
function timeInputs(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'));
}

function allToastText(): string {
  const calls = [
    ...(toast.error as unknown as ReturnType<typeof vi.fn>).mock.calls,
    ...(toast.success as unknown as ReturnType<typeof vi.fn>).mock.calls,
    ...(toast as unknown as ReturnType<typeof vi.fn>).mock.calls,
  ];
  return calls.map((c) => String(c[0])).join(" | ");
}

beforeEach(() => {
  vi.clearAllMocks();
  teamRead.answer = { data: [], error: null, status: 200 };
  window.localStorage.clear();
  client.createCalendarEvent.mockResolvedValue({ data: { id: "ev_1" }, error: null, status: 201 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SWP-UI-COPY: Calendar's New event sheet", () => {
  it("UC-00 control: the test process's zone is not the business zone, so the zone cases below can fail", () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).not.toBe(BUSINESS_ZONE);
  });

  it("UC-01 RED-BEFORE: an end at or before the start is refused in plain words, and nothing is sent", async () => {
    useBusinessZone(BUSINESS_ZONE);
    // What the server answers today for an end before the start (calendar-query.service.ts createEvent).
    client.createCalendarEvent.mockResolvedValue({ data: null, error: "endAt must be after startAt", status: 400 });
    renderSheet();
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Stock count" } });
    const [start, end] = timeInputs();
    fireEvent.change(start, { target: { value: "2026-12-03T10:00" } });
    fireEvent.change(end, { target: { value: "2026-12-03T09:30" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const said = allToastText();
    expect(said, "the member is told in plain words").toMatch(/end.{0,20}after.{0,20}start/i);
    expect(said, "no field names from the API").not.toMatch(/endAt|startAt/);
    expect(client.createCalendarEvent, "an end before the start is not sent").not.toHaveBeenCalled();

    // The same start and end is refused too (the server needs the end strictly after the start).
    vi.mocked(toast.error).mockClear();
    fireEvent.change(end, { target: { value: "2026-12-03T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(allToastText()).toMatch(/end.{0,20}after.{0,20}start/i);
    expect(client.createCalendarEvent).not.toHaveBeenCalled();
  });

  it("UC-01b control: an end after the start is sent", async () => {
    useBusinessZone(BUSINESS_ZONE);
    renderSheet();
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Stock count" } });
    const [start, end] = timeInputs();
    fireEvent.change(start, { target: { value: "2026-12-03T10:00" } });
    fireEvent.change(end, { target: { value: "2026-12-03T10:30" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("UC-02 RED-BEFORE: with no day picked, the start is the next whole hour in the business zone, read and sent in that zone", async () => {
    useBusinessZone(BUSINESS_ZONE);
    vi.useFakeTimers({ toFake: ["Date"] });
    // 14:30 UTC is 23:30 in Tokyo, so the next whole hour there is midnight on the 29th.
    vi.setSystemTime(new Date("2026-11-28T14:30:00.000Z"));
    renderSheet();
    const [start] = timeInputs();
    expect(start.value, "the default start, as a Tokyo wall clock").toBe("2026-11-29T00:00");
    expect(document.body.textContent ?? "", "the sheet says which zone its times are in").toContain(BUSINESS_ZONE);

    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Open late" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    const [bid, body] = client.createCalendarEvent.mock.calls[0];
    expect(bid).toBe(BUSINESS);
    expect(body.startAt, "midnight in Tokyo is 15:00 UTC the day before").toBe("2026-11-28T15:00:00.000Z");
    expect(body.timezone, "the event carries the business zone").toBe(BUSINESS_ZONE);
  });

  it("UC-03 RED-BEFORE: a day picked on the calendar starts at 09:00 that day in the business zone; the end is read in it too", async () => {
    // R3 (review B MINOR 1): a fixed clock, on a date the device (UTC), Tokyo, Port of Spain and New York share.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    useBusinessZone(BUSINESS_ZONE);
    renderSheet(new Date(2026, 11, 3));
    const [start, end] = timeInputs();
    expect(start.value, "09:00 on the picked day").toBe("2026-12-03T09:00");
    fireEvent.change(end, { target: { value: "2026-12-03T10:15" } });
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Supplier visit" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    const body = client.createCalendarEvent.mock.calls[0][1];
    expect(body.startAt, "09:00 in Tokyo").toBe("2026-12-03T00:00:00.000Z");
    expect(body.endAt, "10:15 in Tokyo").toBe("2026-12-03T01:15:00.000Z");
    expect(body.timezone).toBe(BUSINESS_ZONE);
  });

  it("UC-03c RED-BEFORE: the sheet stays mounted (master-calendar.tsx); opening it on a picked day starts at 09:00 that day", async () => {
    // R3 (review B MINOR 1): a fixed clock, on a date the device (UTC), Tokyo, Port of Spain and New York share.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    useBusinessZone(BUSINESS_ZONE);
    const props = { businessId: BUSINESS, onClose: () => {}, onCreated: () => {} };
    const view = render(<CreateEventDialog {...props} open={false} defaultDate={null} />);
    view.rerender(<CreateEventDialog {...props} open defaultDate={new Date(2026, 11, 7)} />);
    await waitFor(() => expect(timeInputs()[0]?.value, "the start follows the day picked when the sheet opens").toBe("2026-12-07T09:00"));
  });

  it("UC-03d RED-BEFORE: a time just after a daylight-saving change is read with the zone's offset at that time", async () => {
    // R3 (review B MINOR 1): a fixed clock, on a date the device (UTC), Tokyo, Port of Spain and New York share.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    // New York leaves daylight saving at 06:00 UTC on 1 November 2026; 03:00 that day is EST (UTC-5), not EDT (UTC-4).
    useBusinessZone("America/New_York");
    renderSheet(new Date(2026, 10, 1));
    const [start] = timeInputs();
    fireEvent.change(start, { target: { value: "2026-11-01T03:00" } });
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Early delivery" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    const body = client.createCalendarEvent.mock.calls[0][1];
    expect(body.startAt, "03:00 EST").toBe("2026-11-01T08:00:00.000Z");
    expect(body.timezone).toBe("America/New_York");
  });

  it("UC-03b RED-BEFORE: with no business zone cached, the sheet uses Trinidad's (Business.timezone's default)", async () => {
    // R3 (review B MINOR 1): a fixed clock, on a date the device (UTC), Tokyo, Port of Spain and New York share.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    setStoredBusinessId(BUSINESS);
    setCachedBusiness({ id: BUSINESS, name: "UI Copy Ltd" });
    renderSheet(new Date(2026, 11, 3));
    expect(document.body.textContent ?? "").toContain("America/Port_of_Spain");
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Delivery" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    const body = client.createCalendarEvent.mock.calls[0][1];
    expect(body.startAt, "09:00 in Port of Spain (UTC-4)").toBe("2026-12-03T13:00:00.000Z");
    expect(body.timezone).toBe("America/Port_of_Spain");
  });
});

describe("SWP-UI-COPY: Settings > KEY", () => {
  function serveSettings(members: Array<{ id: string; name: string; type: "membership" | "staff" }>) {
    client.fetchAiSettings.mockResolvedValue({
      data: { capacityHours: 8, skills: [], authorityGrants: [] }, error: null, status: 200,
    });
    client.fetchSkills.mockResolvedValue({ data: [], error: null, status: 200 });
    client.fetchAuthorityGrants.mockResolvedValue({
      data: [{
        id: "g1", businessId: BUSINESS, grantorId: "u_owner", granteeType: "USER", granteeId: "u_ana",
        scope: "tier4_operations", maxAmount: null, validFrom: "2026-11-01T00:00:00.000Z", validUntil: null, revokedAt: null,
      }],
      error: null, status: 200,
    });
    client.fetchTeamCapacity.mockResolvedValue({
      data: members.map((m) => ({
        ...m, dailyCapacityHours: m.type === "membership" ? 8 : null, maxHoursPerWeek: m.type === "staff" ? 40 : null,
        hourlyRate: null, skills: [], utilizationPercent: 0, assignedHours: 0,
      })),
      error: null, status: 200,
    });
  }

  it("UC-04 RED-BEFORE: one member is '1 team member', and the heading has no internal tier names", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toMatch(/(?<!\d)1 team member(?![a-z])/i);
    expect(text, "internal tier names").not.toMatch(/\bL4\b|Manager-tier|tier-4|tier 4/i);
    expect(screen.getByRole("heading", { level: 1 }).textContent ?? "").toMatch(/KEY/);
    // R3 (review B N7, R22): the exact heading.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("KEY AI settings");
  });

  it("UC-04b RED-BEFORE (R1 review A, D-303): an app login and a booking staff member are counted apart, never as '2 team members'", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }, { id: "s1", name: "Ben", type: "staff" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ben");
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    // At 4bb83e3d: "2 team members" (booking staff are not team members: they are not app logins).
    expect(text, "booking staff are not counted as team members").not.toMatch(/(?<!\d)2 team members/i);
    expect(text).toMatch(/(?<!\d)1 team member(?![a-z])/i);
    expect(text).toMatch(/(?<!\d)1 booking staff(?![a-z])/i);
  });

  it("UC-04c RED-BEFORE (R1 review A): one app login and three booking staff are '1 team member' and '3 booking staff'", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([
      { id: "m1", name: "Ana", type: "membership" },
      { id: "s1", name: "Ben", type: "staff" }, { id: "s2", name: "Cal", type: "staff" }, { id: "s3", name: "Dee", type: "staff" },
    ]);
    render(<AiSettingsPage />);
    await screen.findByText("Dee");
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text).not.toMatch(/(?<!\d)4 team members/i);
    expect(text).toMatch(/(?<!\d)1 team member(?![a-z])/i);
    expect(text).toMatch(/(?<!\d)3 booking staff(?![a-z])/i);
  });

  it("UC-04d RED-BEFORE (R1 review A): the subtitle names booking staff apart from the team", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    const subtitle = screen.getByRole("heading", { level: 1 }).nextElementSibling?.textContent ?? "";
    // At 4bb83e3d: "Your team's working hours and skills, ..." (the table lists booking staff too).
    expect(subtitle).toMatch(/team members and booking staff/i);
    expect(subtitle).not.toMatch(/your team's working hours/i);
  });

  it("UC-05 RED-BEFORE: the member kinds are said in plain words, not 'membership' and 'staff'", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }, { id: "s1", name: "Ben", type: "staff" }]);
    render(<AiSettingsPage />);
    const ana = (await screen.findByText("Ana")).closest("tr")!;
    const ben = screen.getByText("Ben").closest("tr")!;
    expect(ana.textContent ?? "").toMatch(/app login/i);
    expect(ana.textContent ?? "").not.toMatch(/membership/i);
    expect(ben.textContent ?? "").toMatch(/booking staff/i);
  });

  it("UC-06 RED-BEFORE: the Authority Grants tab names the grantee kind and scope in plain words", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: /authority grants/i }));
    const row = (await screen.findByText("u_ana")).closest("tr")!;
    expect(row.textContent ?? "", "the grantee kind").toMatch(/team member/i);
    expect(row.textContent ?? "", "the raw grantee kind").not.toMatch(/\bUSER\b/);
    const scopeCell = row.querySelector("td")?.textContent?.trim() ?? "";
    expect(scopeCell, "the scope, as the form names it").toBe("Operations");
    expect(row.textContent ?? "", "the scope's raw value").not.toMatch(/tier4|operations/);
  });

  it("UC-06b (R1 review A, NIT): every grant scope and both grantee kinds are named in plain words", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    const grant = (id: string, granteeType: "USER" | "KEY", granteeId: string, scope: string) => ({
      id, businessId: BUSINESS, grantorId: "u_owner", granteeType, granteeId, scope,
      maxAmount: null, validFrom: "2026-11-01T00:00:00.000Z", validUntil: null, revokedAt: null,
    });
    client.fetchAuthorityGrants.mockResolvedValue({
      data: [
        grant("g_op", "USER", "u_ops", "tier4_operations"),
        grant("g_fin", "KEY", "key_fin", "tier4_financial"),
        grant("g_pub", "USER", "u_pub", "tier4_publishing"),
      ],
      error: null, status: 200,
    });
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: /authority grants/i }));
    const expected: Array<[string, string, string]> = [
      ["u_ops", "Operations", "Team member"],
      ["key_fin", "Financial", "KEY"],
      ["u_pub", "Publishing", "Team member"],
    ];
    for (const [granteeId, scope, kind] of expected) {
      const row = (await screen.findByText(granteeId)).closest("tr")!;
      const cells = row.querySelectorAll("td");
      expect(cells[0]?.textContent?.trim(), `${granteeId}: scope`).toBe(scope);
      expect(cells[1]?.querySelector("span")?.textContent?.trim(), `${granteeId}: grantee kind`).toBe(kind);
    }
  });

  it("UC-04e RED-BEFORE (R2 review B, D-303, BUG-116): a pending invite is not counted as a team member, nor called an app login", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }, { id: "m2", name: "invitee@ex.test", type: "membership" }]);
    teamRead.answer = { data: [{ id: "m1", invitePending: false }, { id: "m2", invitePending: true }], error: null, status: 200 };
    render(<AiSettingsPage />);
    const invitee = (await screen.findByText("invitee@ex.test")).closest("tr")!;
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    // At e4082243: "2 team members", and the invitee is an "App login".
    expect(text).toMatch(/(?<!\d)1 team member(?![a-z])/i);
    expect(text).not.toMatch(/(?<!\d)2 team members/i);
    expect(invitee.textContent ?? "").toMatch(/invite pending/i);
    expect(invitee.textContent ?? "").not.toMatch(/app login/i);
    expect(screen.getByText("Ana").closest("tr")!.textContent ?? "").toMatch(/app login/i);
  });

  it("UC-04f RED-BEFORE (R2 review B): when the team list cannot be read, no count or 'app login' is claimed for the memberships", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }, { id: "s1", name: "Ben", type: "staff" }]);
    teamRead.answer = { data: null, error: "You need team access", status: 403 };
    render(<AiSettingsPage />);
    const ana = (await screen.findByText("Ana")).closest("tr")!;
    const text = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(text, "a count that may include invites").not.toMatch(/\d+ team members?(?![a-z])/i);
    expect(ana.textContent ?? "").not.toMatch(/app login/i);
    expect(ana.textContent ?? "").toMatch(/team member/i);
    expect(text, "booking staff are still counted").toMatch(/(?<!\d)1 booking staff(?![a-z])/i);
  });

  it("UC-04g (R2 review B N10, N11): only booking staff: '0 team members', and no booking-staff count when there are none", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "s1", name: "Ben", type: "staff" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ben");
    expect((document.body.textContent ?? "").replace(/\s+/g, " ")).toMatch(/(?<!\d)0 team members(?![a-z])/i);
    cleanup();
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    expect(document.body.textContent ?? "", "no '0 booking staff' badge").not.toMatch(/\d+ booking staff/i);
  });

  it("UC-06c (R2 review B N14): the new-grant form names a person 'Team member', not 'User'", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: /authority grants/i }));
    fireEvent.click(await screen.findByRole("button", { name: /^new grant$/i }));
    const option = await screen.findByRole("option", { name: "Team member" });
    expect((option as HTMLOptionElement).value).toBe("USER");
    expect(screen.queryByRole("option", { name: "User" })).toBeNull();
  });

  it("UC-04h RED-BEFORE (R2 review B N6): when the capacity read fails, no team-member count is shown beside its error", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([]);
    client.fetchTeamCapacity.mockResolvedValue({ data: null, error: "Could not load capacity", status: 500 });
    teamRead.answer = { data: [{ id: "m1", invitePending: false }], error: null, status: 200 };
    render(<AiSettingsPage />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Could not load capacity"));
    // At 7ce32462: "0 team members" beside the error.
    expect(document.body.textContent ?? "").not.toMatch(/\d+ team members?(?![a-z])/i);
  });

  it("UC-04i RED-BEFORE (R2 review B N7): a failed load says KEY AI, the page's name", async () => {
    setStoredBusinessId(BUSINESS);
    client.fetchAiSettings.mockRejectedValue(new Error("network"));
    client.fetchSkills.mockResolvedValue({ data: [], error: null, status: 200 });
    client.fetchAuthorityGrants.mockResolvedValue({ data: [], error: null, status: 200 });
    client.fetchTeamCapacity.mockResolvedValue({ data: [], error: null, status: 200 });
    render(<AiSettingsPage />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to load KEY AI settings"));
  });

  async function saveAnasCapacity() {
    const row = (await screen.findByText("Ana")).closest("tr") as HTMLElement;
    await clickAndSettle(within(row).getAllByRole("button")[0]);
    await clickAndSettle(within(row).getAllByRole("button")[1]);
  }

  it("UC-04j pin (S6 R5, both reviews' NIT): a save refreshes through the same reads, so the count follows the team list", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    client.updateAiSettings.mockResolvedValue({ data: {}, error: null, status: 200 });
    teamRead.answer = { data: [{ id: "m1", invitePending: false }], error: null, status: 200 };
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    expect((document.body.textContent ?? "").replace(/\s+/g, " ")).toMatch(/(?<!\d)1 team member(?![a-z])/i);
    // Ana's invite is now pending (as Settings > Team would say): a refresh that skipped the team read would keep "1".
    teamRead.answer = { data: [{ id: "m1", invitePending: true }], error: null, status: 200 };
    await saveAnasCapacity();
    await waitFor(() => expect(client.fetchTeamCapacity).toHaveBeenCalledTimes(2));
    await waitFor(() => expect((document.body.textContent ?? "").replace(/\s+/g, " ")).toMatch(/(?<!\d)0 team members(?![a-z])/i));
    await settle(20);
  });

  it("UC-04k RED-BEFORE (S6 R5, correctness NIT): a refresh that answers after the page unmounts sets nothing", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    client.updateAiSettings.mockResolvedValue({ data: {}, error: null, status: 200 });
    const view = render(<AiSettingsPage />);
    await screen.findByText("Ana");
    let answer: (v: unknown) => void = () => {};
    client.fetchTeamCapacity.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    await saveAnasCapacity();
    await waitFor(() => expect(client.fetchTeamCapacity).toHaveBeenCalledTimes(2));
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => { rejections.push(reason); };
    process.on("unhandledRejection", onRejection);
    try {
      view.unmount();
      // As after jsdom teardown: the late answer must not reach React's state dispatcher, which reads `window`.
      vi.stubGlobal("window", undefined);
      answer({ data: [], error: null, status: 200 });
      await new Promise((r) => setTimeout(r, 20));
      vi.unstubAllGlobals();
      expect(rejections.map(String), "a state update dispatched after unmount").toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      process.off("unhandledRejection", onRejection);
    }
  });

  it("UC-04l RED-BEFORE (M153 wave security review, D-303): a refresh whose capacity read fails shows no stale booking-staff count", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }, { id: "s1", name: "Sam", type: "staff" }]);
    client.updateAiSettings.mockResolvedValue({ data: {}, error: null, status: 200 });
    teamRead.answer = { data: [{ id: "m1", invitePending: false }], error: null, status: 200 };
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    const chips = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(chips()).toMatch(/(?<!\d)1 booking staff/i);
    client.fetchTeamCapacity.mockResolvedValueOnce({ data: null, error: "Forbidden", status: 403 });
    await saveAnasCapacity();
    await waitFor(() => expect(client.fetchTeamCapacity).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden"));
    await settle(20);
    expect(chips(), "a count from a list that was not read this time").not.toMatch(/\d+ booking staff/i);
    expect(chips()).not.toMatch(/\d+ team members?(?![a-z])/i);
  });

  it("UC-07 RED-BEFORE: with no grants, the tab does not speak of 'tier-4 authority'", async () => {
    setStoredBusinessId(BUSINESS);
    serveSettings([{ id: "m1", name: "Ana", type: "membership" }]);
    client.fetchAuthorityGrants.mockResolvedValue({ data: [], error: null, status: 200 });
    render(<AiSettingsPage />);
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: /authority grants/i }));
    await screen.findByText(/no authority grants/i);
    expect(document.body.textContent ?? "").not.toMatch(/tier-?\s?4/i);
    // R2 (review B N13): the exact empty-state copy.
    expect(screen.getByText(/^Create a grant to give/).textContent).toBe(
      "Create a grant to give a team member or KEY authority over operations, money or publishing.",
    );
  });
});

describe("SWP-UI-COPY: the Settings tab strip", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("UC-10 RED-BEFORE: the tab for Settings > KEY is not named with an internal tier", async () => {
    setStoredBusinessId(BUSINESS);
    // The access read fails, which hides no tab (the server decides): every tab is drawn.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Service Unavailable" }), {
      status: 503, headers: { "content-type": "application/json" },
    })));
    render(
      <SettingsLayout>
        <p>KEY page</p>
      </SettingsLayout>,
    );
    const aiTab = () => screen.queryAllByRole("tab").filter((t) => t.getAttribute("href") === "/app/settings/ai");
    await waitFor(() => expect(aiTab(), "the tab for /app/settings/ai is drawn").toHaveLength(1));
    expect(aiTab()[0].textContent ?? "", "the tab's name").toMatch(/KEY AI/);
    expect(document.body.textContent ?? "", "an internal tier name anywhere in the strip").not.toMatch(/\bL4\b/);
  });
});

describe("SWP-UI-COPY R2 (review B): one name for Settings > KEY, and named tabs", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("UC-10b RED-BEFORE: every Settings tab has an accessible name at phone width (its text is hidden sm:inline)", async () => {
    setStoredBusinessId(BUSINESS);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 503, headers: { "content-type": "application/json" } })));
    render(
      <SettingsLayout>
        <p>KEY page</p>
      </SettingsLayout>,
    );
    await waitFor(() => expect(screen.queryAllByRole("tab").length).toBeGreaterThan(5));
    const unnamed = screen.getAllByRole("tab").filter((t) => !t.getAttribute("aria-label")).map((t) => t.getAttribute("href"));
    // At e4082243: every tab is named only by its sm:inline text.
    expect(unnamed, "tabs with no aria-label").toEqual([]);
    // R3 (review B N7, R23): each tab's name is its visible label, word for word.
    for (const tab of screen.getAllByRole("tab")) {
      const visible = tab.querySelector("span.hidden")?.textContent ?? "";
      expect(tab.getAttribute("aria-label"), `${tab.getAttribute("href")}: aria-label vs its label`).toBe(visible);
    }
    const ai = screen.getAllByRole("tab").find((t) => t.getAttribute("href") === "/app/settings/ai")!;
    expect(ai.getAttribute("aria-label")).toBe("KEY AI");
  });

  it("UC-13 RED-BEFORE: the Settings index and the sidebar call the page 'KEY AI'", async () => {
    const settingsHub = hubNav.find((h) => h.id === "settings")!;
    const sidebar = settingsHub.items?.find((i) => i.href === "/app/settings/ai");
    // At e4082243: "AI" in the sidebar.
    expect(sidebar?.label).toBe("KEY AI");
    // R3 (review B N7): the Settings tab map's name for the ai segment.
    expect(SEMANTIC_TAB_MAP["/app/settings"]?.ai).toBe("KEY AI");
    render(<SettingsIndexPage />);
    const link = await screen.findByRole("link", { name: /KEY AI/ });
    expect(link.getAttribute("href")).toBe("/app/settings/ai");
  });

  it("UC-13b RED-BEFORE: the governance hub links to Settings > KEY by its name, not as 'AI Autonomy' (Autonomy is another page)", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../../governance-flow/page.tsx"), "utf8");
    // At e4082243: two links to /app/settings/ai named "AI Autonomy".
    expect(src).not.toMatch(/AI Autonomy/);
    const named = [...src.matchAll(/label: "([^"]+)",[^}]*href: "\/app\/settings\/ai"/g)].map((m) => m[1]);
    expect(named.length, "the hub's links to /app/settings/ai").toBe(2);
    expect(new Set(named)).toEqual(new Set(["KEY AI"]));
  });
});

describe("SWP-UI-COPY: the breadcrumb on Settings > KEY", () => {
  it("UC-11 RED-BEFORE: the last crumb is the page's name, not the route segment 'Ai'", () => {
    // next/navigation is mocked above with usePathname() === "/app/settings/ai".
    render(<OriginAwareBreadcrumbs />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    const text = (nav.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toMatch(/Settings.*KEY AI/);
    expect(text, "the raw segment").not.toMatch(/\bAi\b/);
  });
});

describe("SWP-UI-COPY: Schedule's Staff screen (Bookings > Setup > Staff, journey J10)", () => {
  // The live screen is catalog-capacity-tab.tsx's Setup > Staff tab (bookings/page.tsx mounts it);
  // bookings/components/staff-panel.tsx is imported nowhere (CONTRADICTION #273 7247352223, ruled yes).
  function staffTab(staff: Array<{ id: string; name: string; email?: string | null }>) {
    const props = {
      services: [], staff, bookings: [], staffForm: { name: "", email: "" }, setStaffForm: () => {},
      onCreateStaff: () => {}, onDeleteStaff: () => {}, calendarConnected: false, calendarEmail: null, loading: false,
      businessId: BUSINESS, businessHoursSet: false, currency: "TTD", focusServiceId: null,
      onServiceUpdated: () => {}, onFocusServiceHandled: () => {},
    };
    const Tab = CatalogCapacityTab as unknown as ComponentType<typeof props>;
    render(<Tab {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /^staff\b/i }));
    return screen.getByRole("heading", { name: /^staff$/i }).closest("div.space-y-3") as HTMLElement;
  }

  it("UC-08 RED-BEFORE: it says booking staff are people you schedule, not app logins, and links to Settings > Team", () => {
    const screenEl = staffTab([{ id: "st1", name: "Shanice", email: null }]);
    const text = (screenEl.textContent ?? "").replace(/\s+/g, " ");
    // The journey's own check (e2e/journeys/j-team.spec.ts J10).
    expect(text, "it says booking staff do not sign in to the app").toMatch(
      /(not|n't|never)\s.{0,30}(app )?(log ?ins?|sign ?ins?|logins|accounts|users)|(do not|don't|cannot|can't) (sign|log) in/i,
    );
    const link = within(screenEl).getByRole("link", { name: /settings\s*>\s*team/i });
    expect(link.getAttribute("href"), "the link goes to Settings > Team").toBe("/app/settings/team");
  });

  it("UC-08b RED-BEFORE: with no staff yet, the note and the link are there too, and nothing calls booking staff 'team members'", () => {
    const screenEl = staffTab([]);
    expect(within(screenEl).getByRole("link", { name: /settings\s*>\s*team/i }).getAttribute("href")).toBe("/app/settings/team");
    expect(screenEl.textContent ?? "", "Settings > Team's members are app logins; booking staff are not").not.toMatch(/team members?/i);
  });

  it("UC-09 RED-BEFORE: each Setup tab is named for screen readers and at phone width, where its text label is hidden", () => {
    staffTab([]);
    for (const label of ["Services", "Staff", "Availability", "Hours"]) {
      const tab = screen.getByRole("button", { name: new RegExp(`^${label}\\b`, "i") });
      expect(tab.getAttribute("aria-label") ?? "(none)", `${label}: named without its sm:inline text`).toMatch(new RegExp(`^${label}`));
    }
    // R2 (review B N12): the counted tabs carry their count, as their text does.
    expect(screen.getByRole("button", { name: /^Services\b/ }).getAttribute("aria-label")).toBe("Services (0)");
    expect(screen.getByRole("button", { name: /^Staff\b/ }).getAttribute("aria-label")).toBe("Staff (0)");
    expect(screen.getByRole("button", { name: /^Availability\b/ }).getAttribute("aria-label")).toBe("Availability");
  });
});
