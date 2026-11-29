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

/** The wall clock ("YYYY-MM-DDTHH:mm", a datetime-local value) an instant shows in a time zone. */
export function wallTimeInZone(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * SWP-UI-COPY: the instant a datetime-local value means in a time zone (not in the browser's zone), or null when it
 * is not a date and time. Daylight saving is handled by re-reading the zone's offset at the first guess. R2 (review
 * B): a wall time that does not exist (a spring-forward gap) moves later by the gap, in every zone (New York 02:30 is
 * 03:30 EDT), as most calendars do.
 */
export function wallTimeToInstant(value: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const naive = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (Number.isNaN(naive)) return null;
  const offsetAt = (t: number) => {
    const w = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wallTimeInZone(new Date(t), timeZone))!;
    return Date.UTC(Number(w[1]), Number(w[2]) - 1, Number(w[3]), Number(w[4]), Number(w[5])) - t;
  };
  const before = offsetAt(naive);
  const first = naive - before;
  const after = offsetAt(first);
  const second = naive - after;
  if (wallTimeInZone(new Date(second), timeZone) === value.slice(0, 16)) return new Date(second);
  // In a gap: no instant shows this wall time. The earlier offset of the two, applied, lands after the gap.
  return new Date(naive - Math.min(before, after));
}

/** Whether a date falls on the device's today (the calendar's grid days are the device's dates). */
function isDeviceToday(date: Date): boolean {
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
}

/**
 * The sheet's first start, in the business's zone: 09:00 on a day picked on the calendar (its grid days are the
 * browser's dates), else the next whole hour. R2 (review B): the calendar's Create passes its cursor, which is now
 * unless the member moved it, so today is "nothing picked": the next whole hour in the business's zone, not 09:00 on
 * the device's date (a device in Tokyo for a business in Port of Spain is a day ahead).
 */
function defaultStart(date: Date | null | undefined, timeZone: string) {
  if (date && !isDeviceToday(date)) return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T09:00`;
  const now = wallTimeInZone(new Date(), timeZone);
  const [day, time] = now.split("T");
  const [y, mo, d] = day.split("-").map(Number);
  const next = new Date(Date.UTC(y, mo - 1, d, Number(time.slice(0, 2)) + 1, 0));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}T${pad(next.getUTCHours())}:00`;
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
    // A datetime-local input's value is a full date and time or empty (the browser drops anything else).
    const endAt = end ? wallTimeToInstant(end, timeZone) : null;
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
