"use client";

import { useEffect, useState } from "react";
import { Loader2, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@keyflow/ui";
import { toast } from "sonner";
import Link from "next/link";
import { SideSheet } from "@/components/ui/side-sheet";
import {
  cancelCalendarEvent,
  fetchBookings,
  patchCalendarEvent,
  updateBookingStatus,
  type Booking,
  type BookingCancelInitiator,
  type CalendarEvent,
} from "@/lib/client";
import { contactName } from "../bookings/components/bookings-types";
import { fmtMoney, fmtTime, moduleMeta, reschedulePolicy } from "./calendar-utils";

interface Props {
  open: boolean;
  businessId: string;
  event: CalendarEvent | null;
  onClose: () => void;
  onChanged: () => void;
}

/** Whether a calendar event is a booking's projection (the calendar projects a booking with sourceType "booking"). */
function isBookingEvent(event: CalendarEvent | null): event is CalendarEvent {
  return !!event && event.sourceType.toLowerCase() === "booking";
}

export function CalendarEventDrawer({ open, businessId, event, onClose, onChanged }: Props) {
  // SWP-CALENDAR-TRUTH (BUG-120): a booking opens the booking itself, by name, with its own status changes; the
  // generic drawer below printed its raw contact and staff ids and offered only "Mark done" / "Cancel event".
  if (isBookingEvent(event)) {
    return (
      <BookingEventSheet
        key={event.sourceId}
        open={open}
        businessId={businessId}
        event={event}
        onClose={onClose}
        onChanged={onChanged}
      />
    );
  }
  return <GenericEventSheet open={open} businessId={businessId} event={event} onClose={onClose} onChanged={onChanged} />;
}

const CANCEL_INITIATORS = [
  ["BUSINESS", "The business cancelled"],
  ["CUSTOMER", "The customer cancelled"],
] as const;

/**
 * A booking event: reads the booking (the business's bookings list, the read Schedule makes), names the customer and
 * the staff member, and offers the booking's own status changes through the booking's status route, the same write
 * the booking drawer on Schedule makes. Cancel asks who cancelled and sends nothing until the owner chooses
 * (FU-L-087; a customer's cancel forfeits a paid deposit, a business's does not: D-26, D-65, V1-84).
 */
function BookingEventSheet({ open, businessId, event, onClose, onChanged }: Props & { event: CalendarEvent }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  const [cancelledBy, setCancelledBy] = useState<BookingCancelInitiator | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);

  // FU-CAL-CANCEL-QUESTION: closing and reopening the same booking starts with the cancel prompt closed and unselected.
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (!open) {
      setAskCancel(false);
      setCancelledBy(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchBookings(businessId).then((res) => {
      if (cancelled) return;
      const found = res.data?.find((b) => b.id === event.sourceId) ?? null;
      setBooking(found);
      setLoadError(found ? null : res.error ?? "This booking could not be found.");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, businessId, event.sourceId]);

  const setStatus = async (status: string, by?: BookingCancelInitiator) => {
    if (!booking) return;
    setBusy(status);
    const res = await updateBookingStatus(booking.id, status, businessId, by);
    setBusy(null);
    if (res.error || !res.data) {
      toast.error(res.error ?? "The booking could not be updated.");
      return;
    }
    toast.success(`Booking ${status.toLowerCase().replace("_", "-")}.`);
    setBooking(res.data);
    onChanged();
  };

  const start = booking ? new Date(booking.startTime) : new Date(event.startAt);
  const endRaw = booking?.endTime ?? event.endAt;
  const end = endRaw ? new Date(endRaw) : null;
  const status = booking?.status;
  const actionable = status === "PENDING" || status === "CONFIRMED";

  const actionButton = (label: string, next: string, tone: "primary" | "ghost" = "ghost") => (
    <Button key={next} size="sm" variant={tone === "primary" ? "default" : "ghost"} onClick={() => void setStatus(next)} disabled={!!busy}>
      {busy === next && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
      {label}
    </Button>
  );

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={booking?.service?.name ?? event.title}
      subtitle="Booking"
      width="md"
      footer={
        booking && actionable ? (
          <div className="w-full space-y-3">
            {askCancel && (
              <div className="rounded-xl border border-border/50 p-3 space-y-3">
                <div role="radiogroup" aria-labelledby="calendar-cancel-initiator-label" className="space-y-2">
                  <p id="calendar-cancel-initiator-label" className="text-xs font-semibold">
                    Who cancelled?
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    A paid deposit is kept as forfeited only when the customer cancelled.
                  </p>
                  {CANCEL_INITIATORS.map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 min-h-[44px] text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="calendar-cancel-initiator"
                        value={value}
                        checked={cancelledBy === value}
                        onChange={() => setCancelledBy(value)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setAskCancel(false);
                      setCancelledBy(null);
                    }}
                  >
                    Keep booking
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!cancelledBy || !!busy}
                    onClick={() => {
                      if (!cancelledBy) return;
                      const chosen = cancelledBy;
                      setAskCancel(false);
                      setCancelledBy(null);
                      void setStatus("CANCELLED", chosen);
                    }}
                  >
                    Confirm cancel
                  </Button>
                </div>
              </div>
            )}
            <div className="flex items-center justify-end gap-2 w-full flex-wrap">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCancelledBy(null);
                  setAskCancel(true);
                }}
                aria-expanded={askCancel}
                disabled={!!busy}
                className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
              >
                Cancel
              </Button>
              {actionButton("No-show", "NO_SHOW")}
              {status === "PENDING" && actionButton("Confirm", "CONFIRMED", "primary")}
              {status === "CONFIRMED" && actionButton("Complete", "COMPLETED", "primary")}
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="p-4 space-y-4 text-sm">
        {loading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading booking…
          </div>
        )}
        {!loading && loadError && <div className="text-xs text-muted-foreground">{loadError}</div>}
        {booking && (
          <>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/40 text-muted-foreground">
              {booking.status.toLowerCase().replace("_", "-")}
            </span>
            <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
              <dt className="text-muted-foreground">Customer</dt>
              <dd>{contactName(booking)}</dd>
              {booking.staff?.name && (
                <>
                  <dt className="text-muted-foreground">Staff</dt>
                  <dd>{booking.staff.name}</dd>
                </>
              )}
              <dt className="text-muted-foreground">When</dt>
              <dd>{`${start.toLocaleString()}${end ? ` – ${fmtTime(end)}` : ""}`}</dd>
              {event.amount !== null && event.amount !== undefined && (
                <>
                  <dt className="text-muted-foreground">Amount</dt>
                  <dd className="text-emerald-400 font-medium">{fmtMoney(event.amount, event.currency)}</dd>
                </>
              )}
            </dl>
            {booking.notes && (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Notes</div>
                <p className="text-xs whitespace-pre-wrap">{booking.notes}</p>
              </div>
            )}
            {!actionable && (
              <div className="text-center text-xs text-muted-foreground py-2">
                This booking is {booking.status.toLowerCase().replace("_", "-")}
              </div>
            )}
          </>
        )}
      </div>
    </SideSheet>
  );
}

function GenericEventSheet({ open, businessId, event, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);

  if (!event) {
    return (
      <SideSheet open={open} onClose={onClose} title="Event" width="md">
        <div className="p-4 text-sm text-muted-foreground">No event selected.</div>
      </SideSheet>
    );
  }

  const meta = moduleMeta(event.module);
  const policy = reschedulePolicy(event);
  const start = new Date(event.startAt);
  const end = event.endAt ? new Date(event.endAt) : null;

  const markComplete = async () => {
    setBusy("complete");
    const res = await patchCalendarEvent(businessId, event.id, { status: "COMPLETED" });
    setBusy(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Marked complete");
    onChanged();
    onClose();
  };

  const cancel = async () => {
    if (!confirm("Cancel this event?")) return;
    setBusy("cancel");
    const res = await cancelCalendarEvent(businessId, event.id);
    setBusy(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Event cancelled");
    onChanged();
    onClose();
  };

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={event.title}
      subtitle={`${meta.label} · ${event.type.toLowerCase()}`}
      width="md"
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <Button
            variant="ghost"
            size="sm"
            onClick={cancel}
            disabled={!!busy || event.status === "CANCELLED"}
            className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
          >
            {busy === "cancel" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
            ) : (
              <Trash2 className="h-3.5 w-3.5 mr-1" />
            )}
            Cancel event
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={!!busy}>
              Close
            </Button>
            {event.status !== "COMPLETED" && (
              <Button size="sm" onClick={markComplete} disabled={!!busy}>
                {busy === "complete" && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                Mark done
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="p-4 space-y-4 text-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full font-medium"
            style={{ background: `${meta.color}1f`, color: meta.color }}
          >
            {meta.label}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/40 text-muted-foreground">
            {event.status.toLowerCase()}
          </span>
          {event.priority !== "NORMAL" && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/40 uppercase">
              {event.priority}
            </span>
          )}
          {event.visibility !== "PRIVATE" && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/40">
              {event.visibility.toLowerCase()}
            </span>
          )}
          {event.syncStatus === "SYNCED" && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
              Synced to Google
            </span>
          )}
        </div>

        <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
          <dt className="text-muted-foreground">When</dt>
          <dd>
            {event.allDay
              ? `All day · ${start.toLocaleDateString()}`
              : `${start.toLocaleString()}${end ? ` – ${fmtTime(end)}` : ""}`}
          </dd>
          {event.timezone && (
            <>
              <dt className="text-muted-foreground">Timezone</dt>
              <dd>{event.timezone}</dd>
            </>
          )}
          {event.contactId && (
            <>
              <dt className="text-muted-foreground">Contact</dt>
              <dd className="font-mono text-[11px]">{event.contactId}</dd>
            </>
          )}
          {event.staffId && (
            <>
              <dt className="text-muted-foreground">Staff</dt>
              <dd className="font-mono text-[11px]">{event.staffId}</dd>
            </>
          )}
          {event.assigneeId && (
            <>
              <dt className="text-muted-foreground">Assignee</dt>
              <dd className="font-mono text-[11px]">{event.assigneeId}</dd>
            </>
          )}
          {event.amount !== null && event.amount !== undefined && (
            <>
              <dt className="text-muted-foreground">Amount</dt>
              <dd className="text-emerald-400 font-medium">
                {fmtMoney(event.amount, event.currency)}
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">Source</dt>
          <dd className="font-mono text-[11px] truncate">
            {event.sourceType}/{event.sourceId.slice(0, 12)}…
          </dd>
        </dl>

        {event.description && (
          <div className="space-y-1.5">
            <div className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">
              Notes
            </div>
            <p className="text-xs whitespace-pre-wrap">{event.description}</p>
          </div>
        )}

        {policy.locked && (
          <div
            className="p-2.5 rounded-lg text-xs"
            style={{
              background: "hsl(0 0% 50% / 0.08)",
              border: "1px solid hsl(0 0% 50% / 0.2)",
            }}
          >
            {policy.reason}
          </div>
        )}

        {event.sourceUrl && (
          <Link
            href={event.sourceUrl}
            className="inline-flex items-center text-xs text-blue-400 hover:text-blue-300"
          >
            <ExternalLink className="h-3 w-3 mr-1" />
            Open source object
          </Link>
        )}
      </div>
    </SideSheet>
  );
}
