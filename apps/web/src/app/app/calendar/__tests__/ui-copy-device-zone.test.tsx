/**
 * SWP-UI-COPY R2 (review B of e4082243): Calendar's New event sheet in a device whose zone is not the business's, and
 * at daylight-saving gaps.
 *
 * The test process runs in UTC, where a device-local getter and a UTC getter agree; these cases set the process zone
 * (process.env.TZ, read by Node's Date on each use) to the device's zone, so they fail if the sheet reads the wrong one.
 * Each case restores the zone it found.
 *
 *   DZ-01  the calendar's Create passes its cursor, which is now: the sheet starts at the business's next whole hour,
 *          not 09:00 on the device's date (device Tokyo, business Port of Spain, 19:30 there on 5 December)
 *   DZ-02  the same where the business is a day ahead (device Los Angeles, business Kiritimati)
 *   DZ-03  a day picked on the calendar that is not today starts at 09:00 that day, read from the device's own date
 *          (review B N3: UTC getters gave the day before in Tokyo)
 *   DZ-04  a wall time in a spring-forward gap moves later by the gap, the same way in every zone (New York, Sydney,
 *          London, Lord Howe); New York 02:30 became 01:30 before, the other three already moved later
 *   DZ-05  reopening the sheet clears the end it was left with (it kept it, against a new start)
 *   DZ-06  a start that is cleared is refused in plain words (review B N5)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const client = vi.hoisted(() => ({ createCalendarEvent: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, ...client };
});
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

import { toast } from "sonner";
import { setCachedBusiness, setStoredBusinessId } from "@/lib/workspace";
import { CreateEventDialog, wallTimeToInstant } from "../create-event-dialog";

const BUSINESS = "biz_ui_copy_dz";
let zoneBefore: string | undefined;

function deviceZone(zone: string) {
  process.env.TZ = zone;
  // Node reads TZ on use; the device's zone is now `zone`.
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
}

function businessZone(timezone: string) {
  setStoredBusinessId(BUSINESS);
  setCachedBusiness({ id: BUSINESS, name: "DZ Ltd", timezone });
}

const startInput = () => document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0];
const endInput = () => document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1];
const props = { businessId: BUSINESS, onClose: () => {}, onCreated: () => {} };

beforeEach(() => {
  zoneBefore = process.env.TZ;
  vi.clearAllMocks();
  window.localStorage.clear();
  client.createCalendarEvent.mockResolvedValue({ data: { id: "ev_1" }, error: null, status: 201 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe("SWP-UI-COPY R2: the New event sheet in another device zone", () => {
  it("DZ-01 RED-BEFORE: Create on today starts at the business's next hour, not 09:00 on the device's date", () => {
    deviceZone("Asia/Tokyo");
    businessZone("America/Port_of_Spain");
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 UTC: 19:30 on 5 December in Port of Spain, 08:30 on 6 December in Tokyo.
    vi.setSystemTime(new Date("2026-12-05T23:30:00.000Z"));
    // What master-calendar.tsx passes: its cursor, which is now.
    render(<CreateEventDialog {...props} open defaultDate={new Date()} />);
    // At e4082243: "2026-12-06T09:00", the device's date, the business's tomorrow.
    expect(startInput().value).toBe("2026-12-05T20:00");
  });

  it("DZ-02 RED-BEFORE: the same where the business's today is the device's tomorrow", () => {
    deviceZone("America/Los_Angeles");
    businessZone("Pacific/Kiritimati");
    vi.useFakeTimers({ toFake: ["Date"] });
    // 20:30 UTC: 12:30 on 5 December in Los Angeles, 10:30 on 6 December on Kiritimati (UTC+14).
    vi.setSystemTime(new Date("2026-12-05T20:30:00.000Z"));
    render(<CreateEventDialog {...props} open defaultDate={new Date()} />);
    expect(startInput().value).toBe("2026-12-06T11:00");
  });

  it("DZ-03 (review B N3): a day picked that is not today starts at 09:00 on that day as the device's calendar shows it", () => {
    deviceZone("Asia/Tokyo");
    businessZone("America/Port_of_Spain");
    vi.useFakeTimers({ toFake: ["Date"] });
    // R3: 14:00 UTC is 28 November in Tokyo (23:00) and in Port of Spain (10:00), so the picked day maps to the same
    // date (option a); at 03:00 UTC Port of Spain was still on the 27th.
    vi.setSystemTime(new Date("2026-11-28T14:00:00.000Z"));
    // Local midnight in Tokyo is 15:00 UTC the day before: UTC getters read 2 December.
    render(<CreateEventDialog {...props} open defaultDate={new Date(2026, 11, 3)} />);
    expect(startInput().value).toBe("2026-12-03T09:00");
  });
});

describe("SWP-UI-COPY R2: a wall time in a daylight-saving gap", () => {
  it.each([
    // [zone, wall time that does not exist, the instant of the same wall time moved later by the gap]
    ["America/New_York", "2026-03-08T02:30", "2026-03-08T07:30:00.000Z"], // 03:30 EDT
    ["Australia/Sydney", "2026-10-04T02:30", "2026-10-03T16:30:00.000Z"], // 03:30 AEDT
    ["Europe/London", "2026-03-29T01:30", "2026-03-29T01:30:00.000Z"], // 02:30 BST
    ["Australia/Lord_Howe", "2026-10-04T02:15", "2026-10-03T15:45:00.000Z"], // 02:45 (+11), a 30-minute gap
  ])("DZ-04 (RED-BEFORE for New York; the others pin the same rule): %s %s moves later, to %s", (zone, wall, instant) => {
    expect(wallTimeToInstant(wall, zone)?.toISOString()).toBe(instant);
  });

  it("DZ-04b control: wall times next to the gaps, and the New York fall-back hour, are unchanged", () => {
    expect(wallTimeToInstant("2026-03-08T01:30", "America/New_York")?.toISOString()).toBe("2026-03-08T06:30:00.000Z");
    expect(wallTimeToInstant("2026-03-08T03:30", "America/New_York")?.toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(wallTimeToInstant("2026-11-01T03:00", "America/New_York")?.toISOString()).toBe("2026-11-01T08:00:00.000Z");
    expect(wallTimeToInstant("2026-12-03T09:00", "America/Port_of_Spain")?.toISOString()).toBe("2026-12-03T13:00:00.000Z");
  });

  it("DZ-04c RED-BEFORE: through the sheet, New York 02:30 on the spring-forward day is sent as 03:30 EDT", async () => {
    // R3 (review B MINOR 1): a fixed clock, so the picked day is never today or past whatever the date.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    businessZone("America/New_York");
    render(<CreateEventDialog {...props} open defaultDate={new Date(2026, 2, 8)} />);
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Early open" } });
    fireEvent.change(startInput(), { target: { value: "2026-03-08T02:30" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(client.createCalendarEvent).toHaveBeenCalledTimes(1));
    expect(client.createCalendarEvent.mock.calls[0][1].startAt).toBe("2026-03-08T07:30:00.000Z");
  });
});

describe("SWP-UI-COPY R2: reopening and clearing", () => {
  it("DZ-05 RED-BEFORE: reopening the sheet clears the end it was left with", async () => {
    // R3 (review B MINOR 1): a fixed clock, so the picked day is never today or past whatever the date.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    businessZone("America/Port_of_Spain");
    const view = render(<CreateEventDialog {...props} open defaultDate={new Date(2026, 11, 3)} />);
    fireEvent.change(endInput(), { target: { value: "2026-12-03T10:00" } });
    view.rerender(<CreateEventDialog {...props} open={false} defaultDate={new Date(2026, 11, 3)} />);
    view.rerender(<CreateEventDialog {...props} open defaultDate={new Date(2026, 11, 9)} />);
    await waitFor(() => expect(startInput().value).toBe("2026-12-09T09:00"));
    // At e4082243: the end stays "2026-12-03T10:00", before the new start.
    expect(endInput().value).toBe("");
  });

  it("DZ-06 (review B N5): a cleared start is refused in plain words and nothing is sent", async () => {
    // R3 (review B MINOR 1): a fixed clock, so the picked day is never today or past whatever the date.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T12:00:00.000Z"));
    businessZone("America/Port_of_Spain");
    render(<CreateEventDialog {...props} open defaultDate={new Date(2026, 11, 3)} />);
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Stock count" } });
    fireEvent.change(startInput(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Choose a start date and time."));
    expect(client.createCalendarEvent).not.toHaveBeenCalled();
  });
});
