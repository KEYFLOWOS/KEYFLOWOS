/**
 * SWP-UI-COPY R3 (the two R2 reviews of 7ce32462): the calendar's cursor and the New event sheet's first start when
 * the device's zone is not UTC, or not the business's.
 *
 * Each case sets the process zone (process.env.TZ, which Node's Date reads on use) to the device's zone and a fixed
 * clock, and restores both after.
 *
 *   CM-01  the URL's cursor ("YYYY-MM-DD", written as the device's date) reads back as that device date west of UTC:
 *          Next and Prev step one day in day view and Today stays today (it read as UTC midnight, the day before:
 *          Next went 5, 5, 5 and Prev 5, 3, 1 in Port of Spain and Los Angeles)
 *   CM-02  a picked grid day maps by its offset from the device's today onto the business's today (ruling, option a):
 *          the offset 0 is the next whole business hour, any other day 09:00 business time, and never a time already
 *          past (then the next whole business hour). Four device/business pairs.
 *   CM-03  a calendar left open across midnight (its cursor read when the page loaded) opens Create on today, not
 *          09:00 yesterday
 *   CM-04  the same day number one month on, and one year on, is not today (isDeviceToday reads the month and the year)
 *   CM-05  Los Angeles after 16:00 (already the next day in UTC): today is still today
 *   CM-06  in a fall-back hour the earlier of the two times is taken, in every zone (New York and London 01:30)
 *   CM-07  the next whole hour shown is the one the event is saved at (New York at 01:30 on 8 March shows 03:00, not
 *          the 02:00 that does not exist)
 *   CM-08  a year the sheet cannot use (five digits) is refused in plain words for the end too; a year below 100 is
 *          that year, not 19xx
 *   CM-09  R4 (review B): the next whole hour is never already past. On a fall-back day whose change is not on the hour
 *          (Pacific/Chatham, 4 April 2027: 03:45 CHADT becomes 02:45 CHAST), "03:00" is saved at its first occurrence,
 *          13:15Z; at 14:10Z (02:55 CHAST) that is 55 minutes ago, so the sheet opens at 04:00 (15:15Z)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, cleanup, fireEvent, screen, waitFor, act } from "@testing-library/react";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/app/calendar",
}));
const client = vi.hoisted(() => ({ createCalendarEvent: vi.fn() }));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, ...client };
});
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

import { toast } from "sonner";
import { setCachedBusiness, setStoredBusinessId } from "@/lib/workspace";
import { CreateEventDialog, wallTimeToInstant } from "../create-event-dialog";
import { useCalendarUrlState } from "../use-calendar-url-state";
import { navigate } from "../master-calendar";

const BUSINESS = "biz_cm";
let zoneBefore: string | undefined;
const props = { businessId: BUSINESS, onClose: () => {}, onCreated: () => {} };

function at(deviceZone: string, isoNow: string) {
  process.env.TZ = deviceZone;
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(deviceZone);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(isoNow));
}
function business(timezone: string) {
  setStoredBusinessId(BUSINESS);
  setCachedBusiness({ id: BUSINESS, name: "CM Ltd", timezone });
}
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const startValue = () => document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[0].value;
/** The device's grid day `offset` days from its today (what a click on the calendar passes). */
const gridDay = (offset: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
};
function openOn(day: Date | null) {
  cleanup();
  render(<CreateEventDialog {...props} open defaultDate={day} />);
  return startValue();
}

beforeEach(() => {
  zoneBefore = process.env.TZ;
  vi.clearAllMocks();
  window.localStorage.clear();
  nav.search = "";
  client.createCalendarEvent.mockResolvedValue({ data: { id: "ev_1" }, error: null, status: 201 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (zoneBefore === undefined) delete process.env.TZ;
  else process.env.TZ = zoneBefore;
});

describe("CM-01: the URL's cursor is the device's date it was written as", () => {
  for (const zone of ["America/Port_of_Spain", "America/Los_Angeles"]) {
    it(`CM-01 RED-BEFORE (${zone}): Next and Prev step one day, and Today stays today`, () => {
      at(zone, "2026-12-05T16:00:00.000Z"); // 12:00 in Port of Spain, 08:00 in Los Angeles, both on 5 December
      // The hook as master-calendar uses it, with the URL fed back after each write.
      const visit = (search: string) => {
        nav.search = search;
        const { result, unmount } = renderHook(() => useCalendarUrlState());
        const state = result.current.state;
        const write = (cursor: Date) => {
          nav.replace.mockClear();
          act(() => result.current.update({ cursor }));
          return String(nav.replace.mock.calls[0][0]).replace(/^\?/, "");
        };
        return { state, write, unmount };
      };
      let page = visit("view=day&cursor=2026-12-05");
      expect(localDay(page.state.cursor), "the cursor read back").toBe("2026-12-05");
      const seen: string[] = [];
      let search = page.write(navigate("day", page.state.cursor, 1));
      for (let i = 0; i < 3; i++) {
        page.unmount();
        page = visit(search);
        seen.push(localDay(page.state.cursor));
        search = page.write(navigate("day", page.state.cursor, 1));
      }
      // At 7ce32462: 2026-12-05 three times.
      expect(seen).toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]);
      page.unmount();
      page = visit("view=day&cursor=2026-12-05");
      search = page.write(navigate("day", page.state.cursor, -1));
      page.unmount();
      page = visit(search);
      expect(localDay(page.state.cursor), "Prev from the 5th").toBe("2026-12-04");
      // Today: the cursor is written as now, and reads back as today.
      search = page.write(new Date());
      page.unmount();
      page = visit(search);
      expect(localDay(page.state.cursor), "Today").toBe("2026-12-05");
      page.unmount();
    });
  }
});

describe("CM-02: a picked grid day maps onto the business's days (option a)", () => {
  // [device zone, business zone, now, expected first starts for offsets -1, 0, +1, +2]
  const PAIRS: Array<[string, string, string, [string, string, string, string]]> = [
    // Tokyo 6 Dec 08:30; Port of Spain 5 Dec 19:30.
    ["Asia/Tokyo", "America/Port_of_Spain", "2026-12-05T23:30:00.000Z", ["2026-12-05T20:00", "2026-12-05T20:00", "2026-12-06T09:00", "2026-12-07T09:00"]],
    // Los Angeles 5 Dec 12:30; Kiritimati (UTC+14) 6 Dec 10:30.
    ["America/Los_Angeles", "Pacific/Kiritimati", "2026-12-05T20:30:00.000Z", ["2026-12-06T11:00", "2026-12-06T11:00", "2026-12-07T09:00", "2026-12-08T09:00"]],
    // Honolulu 5 Dec 08:30; Tokyo 6 Dec 03:30.
    ["Pacific/Honolulu", "Asia/Tokyo", "2026-12-05T18:30:00.000Z", ["2026-12-06T04:00", "2026-12-06T04:00", "2026-12-07T09:00", "2026-12-08T09:00"]],
    // New York 5 Dec 21:30; London 6 Dec 02:30.
    ["America/New_York", "Europe/London", "2026-12-06T02:30:00.000Z", ["2026-12-06T03:00", "2026-12-06T03:00", "2026-12-07T09:00", "2026-12-08T09:00"]],
  ];
  for (const [device, biz, now, expected] of PAIRS) {
    it(`CM-02 RED-BEFORE: device ${device}, business ${biz}`, () => {
      at(device, now);
      business(biz);
      const got = [-1, 0, 1, 2].map((offset) => openOn(gridDay(offset)));
      expect(got).toEqual(expected);
      // No pick opens in the past, and the days from today on are each reachable once.
      for (const value of got) expect(wallTimeToInstant(value, biz)!.getTime()).toBeGreaterThan(Date.now());
      expect(new Set(got.slice(1).map((v) => v.slice(0, 10))).size).toBe(3);
      expect(openOn(null), "nothing picked").toBe(expected[1]);
    });
  }
});

describe("CM-03 to CM-05: today is read when the sheet opens", () => {
  it("CM-03 RED-BEFORE: a calendar left open past midnight opens Create on today, not 09:00 yesterday", () => {
    at("America/Port_of_Spain", "2026-12-06T03:50:00.000Z"); // 23:50 on 5 December in Port of Spain
    business("America/Port_of_Spain");
    nav.search = "";
    const { result } = renderHook(() => useCalendarUrlState());
    const cursor = result.current.state.cursor; // read once, as the page keeps it
    vi.setSystemTime(new Date("2026-12-06T04:10:00.000Z")); // 00:10 on 6 December
    // At 7ce32462: "2026-12-05T09:00", yesterday.
    expect(openOn(cursor)).toBe("2026-12-06T01:00");
  });

  it("CM-04: the same day number a month on and a year on is not today (09:00 that day)", () => {
    at("America/Port_of_Spain", "2026-12-05T16:00:00.000Z");
    business("America/Port_of_Spain");
    expect(openOn(new Date(2027, 0, 5)), "a month on").toBe("2027-01-05T09:00");
    expect(openOn(new Date(2027, 11, 5)), "a year on").toBe("2027-12-05T09:00");
  });

  it("CM-05: in Los Angeles after 16:00 (the next day in UTC), today is today", () => {
    at("America/Los_Angeles", "2026-12-06T01:30:00.000Z"); // 17:30 on 5 December in Los Angeles
    business("America/Los_Angeles");
    expect(openOn(gridDay(0))).toBe("2026-12-05T18:00");
    expect(openOn(gridDay(1))).toBe("2026-12-06T09:00");
  });
});

describe("CM-06 to CM-08: wall times the zone does not have once, or at all", () => {
  it("CM-06 RED-BEFORE: a fall-back hour's wall time is its earlier occurrence (New York, London)", () => {
    expect(wallTimeToInstant("2026-11-01T01:30", "America/New_York")?.toISOString(), "01:30 EDT").toBe("2026-11-01T05:30:00.000Z");
    // At 7ce32462: 01:30 GMT (01:30Z), the later one.
    expect(wallTimeToInstant("2026-10-25T01:30", "Europe/London")?.toISOString(), "01:30 BST").toBe("2026-10-25T00:30:00.000Z");
  });

  it("CM-07 RED-BEFORE: the next hour shown is the one the event is saved at (New York, 8 March at 01:30)", () => {
    at("America/New_York", "2026-03-08T06:30:00.000Z"); // 01:30 EST; 02:00 to 03:00 does not exist
    business("America/New_York");
    // At 7ce32462: "2026-03-08T02:00".
    expect(openOn(null)).toBe("2026-03-08T03:00");
  });

  it("CM-09 RED-BEFORE: the next whole hour is not already past on Chatham's fall-back day (02:55 CHAST, 03:00 was 13:15Z)", () => {
    at("Pacific/Chatham", "2027-04-03T14:10:00.000Z");
    business("Pacific/Chatham");
    // At 41ba54c7: "2027-04-04T03:00", which the sheet saves at 13:15Z.
    const value = openOn(null);
    expect(wallTimeToInstant(value, "Pacific/Chatham")!.getTime(), `${value} is saved in the past`).toBeGreaterThan(Date.now());
    expect(value).toBe("2027-04-04T04:00");
    // The 09:00 branch falls back to the same rule for a day already past.
    expect(openOn(gridDay(-1))).toBe("2027-04-04T04:00");
  });

  it("CM-08 RED-BEFORE: a five-digit year is refused for the end in plain words; a year below 100 is that year", async () => {
    at("America/Port_of_Spain", "2026-11-28T12:00:00.000Z");
    business("America/Port_of_Spain");
    cleanup();
    render(<CreateEventDialog {...props} open defaultDate={gridDay(2)} />);
    fireEvent.change(screen.getByPlaceholderText(/what is this event/i), { target: { value: "Inventory" } });
    const end = document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')[1];
    fireEvent.change(end, { target: { value: "20260-01-01T10:00" } });
    expect(end.value, "the browser keeps a five-digit year").toBe("20260-01-01T10:00");
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    // At 7ce32462: the end is dropped and the event is sent without it.
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Choose an end date and time, or leave it empty."));
    expect(client.createCalendarEvent).not.toHaveBeenCalled();
    // At 7ce32462: 1926 (Date.UTC reads 0 to 99 as 19xx).
    expect(wallTimeToInstant("0026-06-01T10:00", "UTC")?.toISOString()).toBe("0026-06-01T10:00:00.000Z");
  });
});
