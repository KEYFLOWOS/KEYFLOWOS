"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, GitBranch, Lock, XCircle } from "lucide-react";
import {
  BOOKING_STATE_MACHINE,
  type BookingLifecycleEvent,
  type BookingLifecycleState,
} from "@keyflow/shared";

export interface BookingLifecycleRow {
  id: string;
  status: string;
}

export interface BookingLifecycleVerifierPanelProps {
  bookings: readonly BookingLifecycleRow[];
}

const BOOKING_EVENTS: readonly BookingLifecycleEvent[] = [
  "CONFIRM",
  "CHECK_IN",
  "COMPLETE",
  "CANCEL",
  "MARK_NO_SHOW",
];

function isDeclaredBookingState(status: string): status is BookingLifecycleState {
  return (BOOKING_STATE_MACHINE.definition.states as readonly string[]).includes(status);
}

export function BookingLifecycleVerifierPanel({
  bookings,
}: BookingLifecycleVerifierPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [fromState, setFromState] = useState<BookingLifecycleState>("PENDING");
  const [event, setEvent] = useState<BookingLifecycleEvent>("CONFIRM");
  const [slotConflictFree, setSlotConflictFree] = useState(true);
  const [depositSatisfied, setDepositSatisfied] = useState(true);

  const portfolioAudit = useMemo(() => {
    const counts: Record<BookingLifecycleState, number> = {
      PENDING: 0,
      CONFIRMED: 0,
      CHECKED_IN: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      NO_SHOW: 0,
    };
    let undeclaredCount = 0;
    let terminalCount = 0;
    let activeCount = 0;

    for (const row of bookings) {
      const normalized = row.status.toUpperCase();
      if (isDeclaredBookingState(normalized)) {
        counts[normalized] += 1;
        if (BOOKING_STATE_MACHINE.isTerminal(normalized)) {
          terminalCount += 1;
        } else {
          activeCount += 1;
        }
      } else {
        undeclaredCount += 1;
      }
    }

    return { counts, undeclaredCount, terminalCount, activeCount };
  }, [bookings]);

  const context = useMemo(
    () => ({ slotConflictFree, depositSatisfied }),
    [slotConflictFree, depositSatisfied],
  );

  const decision = useMemo(
    () => BOOKING_STATE_MACHINE.transition(fromState, event, context),
    [fromState, event, context],
  );

  const allowedNextEvents = useMemo(
    () => BOOKING_STATE_MACHINE.allowedEvents(fromState, context),
    [fromState, context],
  );

  const isTerminalFrom = BOOKING_STATE_MACHINE.isTerminal(fromState);

  return (
    <section
      aria-label="Engine E01 Booking Lifecycle State Machine Verifier"
      className="mt-4 rounded-xl border border-border/40 bg-card/40 overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-border/30 flex items-center gap-2 flex-wrap">
        <GitBranch className="w-4 h-4 text-primary shrink-0" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
          E01 Booking Lifecycle State Machine
        </h3>
        <span className="text-[11px] rounded-full border border-border/40 bg-background/60 px-2 py-0.5 text-muted-foreground">
          Zero-LLM · Fail-Closed Guards
        </span>
        <span className="text-[11px] font-medium rounded-full px-2 py-0.5 bg-primary/10 text-primary">
          {portfolioAudit.activeCount} active · {portfolioAudit.terminalCount} terminal
        </span>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {expanded ? (
            <>
              Hide <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Inspect <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {BOOKING_STATE_MACHINE.definition.states.map((st) => {
              const terminal = BOOKING_STATE_MACHINE.isTerminal(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFromState(st)}
                  className={`text-left rounded-lg border p-2 transition-colors ${
                    fromState === st
                      ? "border-primary/60 bg-primary/10"
                      : "border-border/30 bg-background/40 hover:bg-background/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono text-muted-foreground">{st}</span>
                    {terminal && <Lock className="w-3 h-3 text-muted-foreground shrink-0" />}
                  </div>
                  <div className="text-base font-mono font-semibold mt-0.5">
                    {portfolioAudit.counts[st]}
                  </div>
                </button>
              );
            })}
          </div>

          {portfolioAudit.undeclaredCount > 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              {portfolioAudit.undeclaredCount} booking(s) carry a legacy status outside E01 declared states.
            </p>
          )}

          <div className="grid sm:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor="e01-booking-from" className="block text-[11px] text-muted-foreground mb-1">
                Current state
              </label>
              <select
                id="e01-booking-from"
                value={fromState}
                onChange={(e) => setFromState(e.target.value as BookingLifecycleState)}
                className="w-full rounded-md border border-border/40 bg-background px-2.5 py-1.5 text-xs font-mono"
              >
                {BOOKING_STATE_MACHINE.definition.states.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="e01-booking-event" className="block text-[11px] text-muted-foreground mb-1">
                Transition event
              </label>
              <select
                id="e01-booking-event"
                value={event}
                onChange={(e) => setEvent(e.target.value as BookingLifecycleEvent)}
                className="w-full rounded-md border border-border/40 bg-background px-2.5 py-1.5 text-xs font-mono"
              >
                {BOOKING_EVENTS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-foreground py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={slotConflictFree}
                onChange={(e) => setSlotConflictFree(e.target.checked)}
                className="rounded border-border/50"
              />
              Slot conflict-free
            </label>

            <label className="flex items-center gap-2 text-xs text-foreground py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={depositSatisfied}
                onChange={(e) => setDepositSatisfied(e.target.checked)}
                className="rounded border-border/50"
              />
              Deposit policy satisfied
            </label>
          </div>

          <div
            className={`rounded-lg border p-3 text-xs space-y-1.5 ${
              decision.allowed
                ? "border-emerald-500/30 bg-emerald-500/5"
                : "border-rose-500/30 bg-rose-500/5"
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              {decision.allowed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
              <span className="font-mono font-semibold">{decision.code}</span>
              <span className="font-mono text-muted-foreground">
                {decision.from} --[{decision.event}]--&gt; {decision.to}
              </span>
              {isTerminalFrom && (
                <span className="ml-auto text-[11px] font-mono text-muted-foreground">
                  TERMINAL (immutable)
                </span>
              )}
            </div>
            <p className="text-muted-foreground">{decision.reason}</p>
            {decision.sideEffects.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[11px] text-muted-foreground">Side effects:</span>
                {decision.sideEffects.map((fx) => (
                  <span
                    key={fx}
                    className="font-mono text-[11px] rounded bg-background/70 border border-border/40 px-1.5 py-0.5"
                  >
                    {fx}
                  </span>
                ))}
              </div>
            )}
            <div className="text-[11px] text-muted-foreground pt-0.5">
              Allowed events from <span className="font-mono">{fromState}</span> under current guards:{" "}
              <span className="font-mono">
                {allowedNextEvents.length > 0 ? allowedNextEvents.join(", ") : "NONE"}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
