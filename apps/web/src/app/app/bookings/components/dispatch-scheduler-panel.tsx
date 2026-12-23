"use client";

import { useMemo, useState } from "react";
import { CalendarClock, ChevronDown, ChevronUp, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  solveDispatchSchedule,
  type DispatchJob,
  type DispatchWorker,
} from "@keyflow/shared";
import type { StaffMember } from "./bookings-types";

export interface DispatchSchedulerPanelProps {
  staff: readonly StaffMember[];
}

interface EditableJobRow {
  id: string;
  label: string;
  requiredSkill: string;
  territory: string;
  startHour: number;
  durationMinutes: number;
  priority: number;
}

const DEFAULT_JOBS: EditableJobRow[] = [
  {
    id: "job_1",
    label: "Morning Assessment",
    requiredSkill: "general",
    territory: "central",
    startHour: 9,
    durationMinutes: 60,
    priority: 2,
  },
  {
    id: "job_2",
    label: "Fitting & Follow-Up",
    requiredSkill: "general",
    territory: "central",
    startHour: 10,
    durationMinutes: 60,
    priority: 1,
  },
];

function formatMinuteOfDay(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function DispatchSchedulerPanel({ staff }: DispatchSchedulerPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [defaultSkills, setDefaultSkills] = useState("general, fitting");
  const [defaultTerritories, setDefaultTerritories] = useState("central, north");
  const [maxJobsPerWorker, setMaxJobsPerWorker] = useState("4");
  const [jobs, setJobs] = useState<EditableJobRow[]>(DEFAULT_JOBS);

  const [newLabel, setNewLabel] = useState("");
  const [newSkill, setNewSkill] = useState("general");
  const [newTerritory, setNewTerritory] = useState("central");
  const [newStartHour, setNewStartHour] = useState("11");
  const defaultDurationMinutes = 60;

  const parsedSkills = useMemo(
    () =>
      defaultSkills
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [defaultSkills],
  );

  const parsedTerritories = useMemo(
    () =>
      defaultTerritories
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    [defaultTerritories],
  );

  const scheduleResult = useMemo(() => {
    if (staff.length === 0 || jobs.length === 0) return null;
    const cap = Math.max(1, Number.parseInt(maxJobsPerWorker, 10) || 4);
    const workers: DispatchWorker[] = staff.map((s) => ({
      id: s.id,
      name: s.name,
      skills: parsedSkills.length > 0 ? parsedSkills : ["general"],
      territories: parsedTerritories.length > 0 ? parsedTerritories : ["central"],
      availability: [{ startMinute: 8 * 60, endMinute: 17 * 60 }],
      maxJobs: cap,
    }));

    const dispatchJobs: DispatchJob[] = jobs.map((j) => {
      const startMinute = Math.max(0, Math.min(23 * 60, Math.round(j.startHour * 60)));
      const endMinute = startMinute + Math.max(15, Math.round(j.durationMinutes));
      return {
        id: j.id,
        requiredSkills: j.requiredSkill
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
        territory: j.territory.trim().toLowerCase() || undefined,
        window: { startMinute, endMinute },
        priority: j.priority,
      };
    });

    return solveDispatchSchedule(workers, dispatchJobs);
  }, [staff, jobs, parsedSkills, parsedTerritories, maxJobsPerWorker]);

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staff) map.set(s.id, s.name);
    return map;
  }, [staff]);

  const jobLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const j of jobs) map.set(j.id, j.label);
    return map;
  }, [jobs]);

  const handleAddJob = () => {
    const label = newLabel.trim() || `Dispatch Job #${jobs.length + 1}`;
    const startHour = Number(newStartHour);
    const durationMinutes = defaultDurationMinutes;
    if (!Number.isFinite(startHour) || startHour < 0 || startHour > 23) return;

    setJobs((prev) => [
      ...prev,
      {
        id: `job_${Date.now()}_${prev.length + 1}`,
        label,
        requiredSkill: newSkill.trim() || "general",
        territory: newTerritory.trim(),
        startHour,
        durationMinutes,
        priority: 1,
      },
    ]);
    setNewLabel("");
  };

  return (
    <section
      aria-label="Deterministic constraint dispatch scheduler"
      className="rounded-xl border border-border bg-card/70"
    >
      <button
        type="button"
        data-testid="dispatch-scheduler-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarClock className="h-4 w-4 text-primary shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold">
                Constraint Dispatch Scheduler
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E02 · 0 LLM calls
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              Match staff skills, territories, non-overlapping windows, and daily caps deterministically.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-4" data-testid="dispatch-scheduler-body">
          {staff.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Add at least one staff member above to run deterministic dispatch scheduling.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Team skills (comma-separated)</span>
                  <input
                    type="text"
                    aria-label="Team skills"
                    value={defaultSkills}
                    onChange={(e) => setDefaultSkills(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Team territories</span>
                  <input
                    type="text"
                    aria-label="Team territories"
                    value={defaultTerritories}
                    onChange={(e) => setDefaultTerritories(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Max jobs / staff / day</span>
                  <input
                    type="number"
                    min={1}
                    aria-label="Max jobs per staff member"
                    value={maxJobsPerWorker}
                    onChange={(e) => setMaxJobsPerWorker(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </label>
              </div>

              {/* Add job row */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 items-end">
                <label className="space-y-1 text-[11px] sm:col-span-2">
                  <span className="text-muted-foreground">Job label</span>
                  <input
                    type="text"
                    aria-label="New job label"
                    placeholder="e.g. Clinic Audiogram"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Required skill</span>
                  <input
                    type="text"
                    aria-label="New job required skill"
                    value={newSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Territory</span>
                  <input
                    type="text"
                    aria-label="New job territory"
                    value={newTerritory}
                    onChange={(e) => setNewTerritory(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-muted-foreground">Start hr (0-23)</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    aria-label="New job start hour"
                    value={newStartHour}
                    onChange={(e) => setNewStartHour(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAddJob}
                  className="inline-flex items-center justify-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 min-h-[34px]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Job
                </button>
              </div>

              {/* Queued jobs quick list */}
              <div className="flex flex-wrap gap-1.5">
                {jobs.map((j) => (
                  <span
                    key={j.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px]"
                  >
                    <span>
                      {j.label} ({j.requiredSkill} · {j.startHour}:00)
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${j.label}`}
                      onClick={() => setJobs((prev) => prev.filter((item) => item.id !== j.id))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              {/* Deterministic schedule output */}
              {scheduleResult && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="dispatch-schedule-result">
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Assigned ({scheduleResult.assignments.length})
                    </div>
                    {scheduleResult.assignments.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">No jobs could be assigned.</p>
                    ) : (
                      <ul className="space-y-1 text-xs">
                        {scheduleResult.assignments.map((a) => (
                          <li key={a.jobId} className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">
                              {jobLabelById.get(a.jobId) ?? a.jobId}
                            </span>
                            <span className="text-[11px] text-muted-foreground shrink-0">
                              {staffNameById.get(a.workerId) ?? a.workerId} ·{" "}
                              {formatMinuteOfDay(a.window.startMinute)}–{formatMinuteOfDay(a.window.endMinute)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Unassigned ({scheduleResult.unassigned.length})
                    </div>
                    {scheduleResult.unassigned.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">All jobs satisfied every constraint.</p>
                    ) : (
                      <ul className="space-y-1 text-xs">
                        {scheduleResult.unassigned.map((u) => (
                          <li key={u.jobId} className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">
                              {jobLabelById.get(u.jobId) ?? u.jobId}
                            </span>
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-mono">
                              {u.reason}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
