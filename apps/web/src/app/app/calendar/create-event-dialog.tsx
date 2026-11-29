"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@keyflow/ui";
import { toast } from "sonner";
import { SideSheet } from "@/components/ui/side-sheet";
import {
  createCalendarEvent,
  type CalendarEventType,
} from "@/lib/client";
import { businessTimeZone } from "../expenses/components/expense-utils";
import { ALL_TYPES } from "./calendar-utils";

interface Props {
  open: boolean;
  businessId: string;
  defaultDate?: Date | null;
  onClose: () => void;
  onCreated: () => void;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

const DAY_MS = 86400000;
const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

/** Date.UTC without its reading of years 0 to 99 as 1900 to 1999 (R3, review B). */
function utc(year: number, month: number, day: number, hour = 0, minute = 0): number {
  const t = new Date(0);
  t.setUTCFullYear(year, month - 1, day);
  t.setUTCHours(hour, minute, 0, 0);
  return t.getTime();
}

/** The "YYYY-MM-DDTHH:mm" an instant's UTC fields spell (used for wall times kept as UTC numbers). */
function wallOf(t: number): string {
  const d = new Date(t);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** The wall clock ("YYYY-MM-DDTHH:mm", a datetime-local value) an instant shows in a time zone. */
export function wallTimeInZone(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year").padStart(4, "0")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * SWP-UI-COPY: the instant a datetime-local value means in a time zone (not in the browser's zone), or null when it
 * is not a date and time. The zone's offsets a day either side are tried, and the earliest instant that shows the
 * wall time is taken. R3 (review B): a wall time a fall-back hour shows twice is its earlier occurrence, in every zone
 * (New York 01:30 on 1 November is 01:30 EDT, London 01:30 on 25 October is 01:30 BST). R2: a wall time that does not
 * exist (a spring-forward gap) moves later by the gap (New York 02:30 is 03:30 EDT), as most calendars do.
 */
export function wallTimeToInstant(value: string, timeZone: string): Date | null {
  const m = WALL.exec(value);
  if (!m) return null;
  const naive = utc(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
  if (Number.isNaN(naive) || wallOf(naive) !== value.slice(0, 16)) return null;
  const offsetAt = (t: number) => {
    const w = WALL.exec(wallTimeInZone(new Date(t), timeZone))!;
    return utc(Number(w[1]), Number(w[2]), Number(w[3]), Number(w[4]), Number(w[5])) - t;
  };
  const offsets = [offsetAt(naive - DAY_MS), offsetAt(naive), offsetAt(naive + DAY_MS)];
  const shows = offsets
    .map((o) => naive - o)
    .filter((t) => wallTimeInZone(new Date(t), timeZone) === value.slice(0, 16));
  if (shows.length > 0) return new Date(Math.min(...shows));
  // In a gap: no instant shows this wall time. The earlier offset (the smaller), applied, lands after the gap.
  return new Date(naive - Math.min(...offsets));
}

/** A device date's day number (the calendar's grid days are the device's dates). */
function deviceDay(date: Date): number {
  return Math.round(utc(date.getFullYear(), date.getMonth() + 1, date.getDate()) / DAY_MS);
}

/**
 * The next whole hour of the business's wall clock after `now`, as the wall time the event is saved at. R3 (review B):
 * shown as resolved, so an hour a spring-forward gap skips shows the time it is saved at. R4 (review B): a whole hour
 * a fall-back shows twice is saved at its first occurrence, which can be past (Chatham, 4 April 2027: at 02:55 CHAST,
 * "03:00" is 13:15Z); then the hour after it, until the saved instant is after now.
 */
function nextWholeHour(now: Date, timeZone: string): string {
  const w = WALL.exec(wallTimeInZone(now, timeZone))!;
  for (let ahead = 1; ; ahead += 1) {
    const at = wallTimeToInstant(wallOf(utc(Number(w[1]), Number(w[2]), Number(w[3]), Number(w[4]) + ahead, 0)), timeZone)!;
    // A zone's clock goes back at most a few hours, so this ends within a few steps.
    if (at.getTime() > now.getTime() || ahead >= 48) return wallTimeInZone(at, timeZone);
  }
}

/**
 * The sheet's first start, in the business's zone. R3 (ruling, option a; review A): a day picked on the calendar
 * (a device date) is that many days from the business's today as it is from the device's today, so every day the
 * grid shows from today on is a distinct business day, whatever the two zones. Today, or nothing picked, is the next
 * whole hour; another day 09:00; and a start already past (a day before today, or a cursor read before midnight)
 * is the next whole hour instead. Today is read each time the sheet opens.
 */
function defaultStart(picked: Date | null | undefined, timeZone: string, now: Date = new Date()): string {
  const offset = picked ? deviceDay(picked) - deviceDay(now) : 0;
  if (offset === 0) return nextWholeHour(now, timeZone);
  const today = WALL.exec(wallTimeInZone(now, timeZone))!;
  const at = wallTimeToInstant(wallOf(utc(Number(today[1]), Number(today[2]), Number(today[3]) + offset, 9, 0)), timeZone);
  if (!at || at.getTime() <= now.getTime()) return nextWholeHour(now, timeZone);
  return wallTimeInZone(at, timeZone);
}

export function CreateEventDialog({
  open,
  businessId,
  defaultDate,
  onClose,
  onCreated,
}: Props) {
  const timeZone = useMemo(() => businessTimeZone(businessId), [businessId]);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CalendarEventType>("ACTIVITY_LOG");
  const [start, setStart] = useState(() => defaultStart(defaultDate, timeZone));
  const [end, setEnd] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"PRIVATE" | "TEAM" | "PUBLIC">("PRIVATE");
  const [saving, setSaving] = useState(false);

  // The calendar keeps this sheet mounted and only opens it, so the start is set each time it opens (on the day
  // picked then), not once at first render. Adjusted while rendering, not in an effect.
  const openedFor = open ? `${defaultDate ? defaultDate.getTime() : "now"}|${timeZone}` : null;
  const [seenOpenedFor, setSeenOpenedFor] = useState(openedFor);
  if (openedFor !== seenOpenedFor) {
    setSeenOpenedFor(openedFor);
    if (openedFor !== null) {
      setStart(defaultStart(defaultDate, timeZone));
      // R2 (review B): an end left from the last time is not kept against the new start.
      setEnd("");
    }
  }

  const submit = async () => {
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    const startAt = start ? wallTimeToInstant(start, timeZone) : null;
    if (!startAt) {
      toast.error("Choose a start date and time.");
      return;
    }
    // R3 (review B): an end the sheet cannot read (a five-digit year a browser keeps) is refused, not dropped.
    const endAt = end ? wallTimeToInstant(end, timeZone) : null;
    if (end && !endAt) {
      toast.error("Choose an end date and time, or leave it empty.");
      return;
    }
    if (endAt && endAt.getTime() <= startAt.getTime()) {
      toast.error("The end must be after the start.");
      return;
    }
    setSaving(true);
    const res = await createCalendarEvent(businessId, {
      title: title.trim(),
      description: description || null,
      type,
      startAt: startAt.toISOString(),
      endAt: endAt ? endAt.toISOString() : null,
      allDay,
      timezone: timeZone,
      visibility,
    });
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Event created");
    setTitle("");
    setDescription("");
    setEnd("");
    onCreated();
    onClose();
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title="New event"
      subtitle="Create a manual block on the calendar."
      width="md"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
            Create
          </Button>
        </div>
      }
    >
      <div className="p-4 space-y-3 text-sm">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What is this event?"
            className="kf-input w-full"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as CalendarEventType)}
            className="kf-input w-full"
          >
            {ALL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.toLowerCase().replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(e) => setAllDay(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          All-day event
        </label>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Start</label>
            <input
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="kf-input w-full"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">End</label>
            <input
              type="datetime-local"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="kf-input w-full"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Times are in your business&apos;s time zone ({timeZone}).</p>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Visibility</label>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as typeof visibility)}
            className="kf-input w-full"
          >
            <option value="PRIVATE">Private</option>
            <option value="TEAM">Team</option>
            <option value="PUBLIC">Public (customer-facing)</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Notes</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="kf-input w-full resize-none"
          />
        </div>
      </div>
    </SideSheet>
  );
}
