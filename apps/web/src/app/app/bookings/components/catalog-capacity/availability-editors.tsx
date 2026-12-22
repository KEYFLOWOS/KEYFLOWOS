"use client";

import { useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Clock, ChevronDown, ChevronUp, Save, AlertTriangle, Copy } from "lucide-react";
import { fetchStaffAvailability, setStaffAvailability, getBusinessById, updateBusiness } from "@/lib/client";
import { toast } from "sonner";

export const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const HOUR_PRESETS = [
  { label: "Mon–Fri 9–5", make: (): HoursMap => {
    const h: HoursMap = {};
    for (let i = 0; i < 7; i++) h[i] = { open: "09:00", close: "17:00", enabled: i >= 1 && i <= 5 };
    return h;
  }},
  { label: "Mon–Sat 8–6", make: (): HoursMap => {
    const h: HoursMap = {};
    for (let i = 0; i < 7; i++) h[i] = { open: "08:00", close: "18:00", enabled: i >= 1 && i <= 6 };
    return h;
  }},
  { label: "Every Day 9–5", make: (): HoursMap => {
    const h: HoursMap = {};
    for (let i = 0; i < 7; i++) h[i] = { open: "09:00", close: "17:00", enabled: true };
    return h;
  }},
];

export type HoursMap = Record<number, { open: string; close: string; enabled: boolean }>;

/**
 * R0-ID-WEB-AUTHORITY-UX (R0-09 review CR-1): business hours are written through
 * PATCH /identity/businesses/:id, which owner ruling D-11 makes OWNER only. A
 * refused write comes back as `{ error, status }` rather than a throw, so the save
 * reads the result and shows the server's refusal; a 403 without a usable message
 * names the owner-only rule.
 */
export const OWNER_ONLY_FALLBACK_TEXT = "Only the business owner can change this.";

export const GENERIC_FORBIDDEN = new Set(["forbidden", "forbidden resource", "request failed"]);

export function saveRefusalText(res: { error: string | null; status?: number }, fallback: string): string {
  const message = res.error?.trim() ?? "";
  if (res.status === 403 && (!message || GENERIC_FORBIDDEN.has(message.toLowerCase()))) return OWNER_ONLY_FALLBACK_TEXT;
  return message || fallback;
}

export function AvailabilityHours({ businessId, onSaved }: { businessId?: string | null; onSaved?: () => void }) {
  const [hours, setHours] = useState<HoursMap>(() => {
    const defaults: HoursMap = {};
    for (let i = 0; i < 7; i++) {
      defaults[i] = { open: "09:00", close: "17:00", enabled: i >= 1 && i <= 5 };
    }
    return defaults;
  });
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [loadedForBiz, setLoadedForBiz] = useState<string | null>(null);

  useEffect(() => {
    if (!businessId || loadedForBiz === businessId) return;
    getBusinessById(businessId).then((res) => {
      const bh = res.data?.businessHours;
      if (bh) {
        const parsed: HoursMap = {};
        for (let i = 0; i < 7; i++) {
          const key = DAY_LABELS[i].toLowerCase();
          const entry = bh[key];
          if (entry) {
            parsed[i] = { open: entry.open ?? "09:00", close: entry.close ?? "17:00", enabled: !entry.closed };
          } else {
            parsed[i] = { open: "09:00", close: "17:00", enabled: i >= 1 && i <= 5 };
          }
        }
        setHours(parsed);
      }
      setLoadedForBiz(businessId);
      setDirty(false);
    }).catch(() => setLoadedForBiz(businessId));
  }, [businessId, loadedForBiz]);

  const updateHours = useCallback((fn: (prev: HoursMap) => HoursMap) => {
    setHours(fn);
    setDirty(true);
    setRefusal(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (!businessId) return;
    setSaving(true);
    const payload: Record<string, { open: string; close: string; closed: boolean }> = {};
    for (let i = 0; i < 7; i++) {
      const key = DAY_LABELS[i].toLowerCase();
      payload[key] = { open: hours[i].open, close: hours[i].close, closed: !hours[i].enabled };
    }
    try {
      const res = await updateBusiness({ businessId, businessHours: payload });
      if (res.error) {
        const text = saveRefusalText(res, "Failed to save business hours");
        setRefusal(text);
        toast.error(text);
        return;
      }
      setRefusal(null);
      toast.success("Business hours saved");
      setDirty(false);
      onSaved?.();
    } catch (__nfErr) { console.warn(`[catalog-capacity-tab] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      toast.error("Failed to save business hours");
    } finally {
      setSaving(false);
    }
  }, [businessId, hours, onSaved]);

  const activeDays = Object.values(hours).filter((h) => h.enabled).length;
  const totalHours = Object.values(hours)
    .filter((h) => h.enabled)
    .reduce((sum, h) => {
      const [oh, om] = h.open.split(":").map(Number);
      const [ch, cm] = h.close.split(":").map(Number);
      return sum + (ch + cm / 60) - (oh + om / 60);
    }, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4" style={{ color: "hsl(var(--kf-accent1))" }} />
          <h3 className="text-sm font-semibold">Business Hours</h3>
          <span className="text-[10px] text-muted-foreground">
            {activeDays} days · {Math.round(totalHours)}h/week
          </span>
        </div>
        <button
          onClick={handleSave}
          disabled={saving || !dirty}
          className="inline-flex items-center gap-1 px-2.5 min-h-[36px] text-[10px] font-medium rounded-lg transition-colors disabled:opacity-40"
          style={{
            background: dirty ? "hsl(var(--kf-accent1) / 0.1)" : "hsl(var(--muted) / 0.1)",
            color: dirty ? "hsl(var(--kf-accent1))" : "hsl(var(--muted-foreground))",
            borderWidth: 1,
            borderColor: dirty ? "hsl(var(--kf-accent1) / 0.2)" : "hsl(var(--border) / 0.3)",
          }}
        >
          <Save className="w-2.5 h-2.5" />
          {saving ? "Saving..." : "Save Hours"}
        </button>
      </div>

      {refusal && (
        <p
          role="alert"
          className="flex items-center gap-1.5 text-[11px] rounded-lg px-2.5 py-1.5"
          style={{ background: "hsl(var(--kf-error) / 0.06)", color: "hsl(var(--kf-error))" }}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          {refusal}
        </p>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        {HOUR_PRESETS.map((preset) => (
          <button
            key={preset.label}
            onClick={() => updateHours(() => preset.make())}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-colors hover:bg-muted/20"
            style={{
              background: "hsl(var(--muted) / 0.1)",
              borderWidth: 1,
              borderColor: "hsl(var(--border) / 0.5)",
              color: "hsl(var(--muted-foreground))",
            }}
          >
            <Copy className="w-2.5 h-2.5" />
            {preset.label}
          </button>
        ))}
      </div>

      <div className="kf-card p-3 space-y-1">
        {DAY_LABELS.map((day, idx) => {
          const entry = hours[idx];
          return (
            <div key={day} className="flex items-center gap-2 py-1">
              <button
                onClick={() =>
                  updateHours((prev) => ({
                    ...prev,
                    [idx]: { ...prev[idx], enabled: !prev[idx].enabled },
                  }))
                }
                className="w-5 h-5 rounded border flex items-center justify-center shrink-0 min-w-[36px] min-h-[36px]"
                style={{
                  borderColor: entry.enabled ? "hsl(var(--kf-success) / 0.5)" : "hsl(var(--border))",
                  background: entry.enabled ? "hsl(var(--kf-success) / 0.1)" : "transparent",
                }}
              >
                {entry.enabled && (
                  <div className="w-2.5 h-2.5 rounded-sm" style={{ background: "hsl(var(--kf-success))" }} />
                )}
              </button>
              <span className={`text-xs font-medium w-20 ${!entry.enabled ? "text-muted-foreground/50" : ""}`}>{day}</span>
              {entry.enabled ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={entry.open}
                    onChange={(e) =>
                      updateHours((prev) => ({
                        ...prev,
                        [idx]: { ...prev[idx], open: e.target.value },
                      }))
                    }
                    className="kf-input text-xs px-2 py-1 w-[90px] min-h-[36px]"
                  />
                  <span className="text-[10px] text-muted-foreground">to</span>
                  <input
                    type="time"
                    value={entry.close}
                    onChange={(e) =>
                      updateHours((prev) => ({
                        ...prev,
                        [idx]: { ...prev[idx], close: e.target.value },
                      }))
                    }
                    className="kf-input text-xs px-2 py-1 w-[90px] min-h-[36px]"
                  />
                </div>
              ) : (
                <span className="text-[10px] text-muted-foreground/50 italic">Closed</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StaffAvailabilityEditor({ staffId, staffName, businessId }: { staffId: string; staffName: string; businessId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [slots, setSlots] = useState<Record<number, { enabled: boolean; startTime: string; endTime: string }>>(() => {
    const defaults: Record<number, { enabled: boolean; startTime: string; endTime: string }> = {};
    for (let i = 0; i < 7; i++) {
      defaults[i] = { enabled: i >= 1 && i <= 5, startTime: "09:00", endTime: "17:00" };
    }
    return defaults;
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (expanded && !loaded) {
      fetchStaffAvailability(businessId, staffId).then((res) => {
        if (res.data && Array.isArray(res.data) && res.data.length > 0) {
          const newSlots: Record<number, { enabled: boolean; startTime: string; endTime: string }> = {};
          for (let i = 0; i < 7; i++) {
            newSlots[i] = { enabled: false, startTime: "09:00", endTime: "17:00" };
          }
          for (const s of res.data) {
            newSlots[s.dayOfWeek] = { enabled: true, startTime: s.startTime, endTime: s.endTime };
          }
          setSlots(newSlots);
        }
        setLoaded(true);
      });
    }
  }, [expanded, loaded, businessId, staffId]);

  const activeDays = Object.values(slots).filter((s) => s.enabled).length;

  const handleSave = useCallback(async () => {
    setSaving(true);
    const enabledSlots = Object.entries(slots)
      .filter(([, v]) => v.enabled)
      .map(([k, v]) => ({ dayOfWeek: Number(k), startTime: v.startTime, endTime: v.endTime }));
    await setStaffAvailability(businessId, staffId, enabledSlots);
    setSaving(false);
    toast.success(`${staffName}'s availability saved`);
  }, [businessId, staffId, staffName, slots]);

  return (
    <div className="mt-1.5">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 text-[10px] font-medium min-h-[36px] px-2 rounded-lg hover:bg-muted/30 transition-colors w-full justify-between"
        style={{ color: "hsl(var(--kf-accent2))" }}
      >
        <span className="flex items-center gap-1.5">
          <Clock className="w-3 h-3" />
          Availability
          <span className="text-muted-foreground">({activeDays} days)</span>
        </span>
        {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="pt-2 space-y-1">
              {DAY_SHORT.map((day, idx) => {
                const slot = slots[idx];
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      onClick={() => setSlots((prev) => ({ ...prev, [idx]: { ...prev[idx], enabled: !prev[idx].enabled } }))}
                      className="w-4 h-4 rounded border flex items-center justify-center shrink-0 min-w-[36px] min-h-[36px]"
                      style={{
                        borderColor: slot.enabled ? "hsl(var(--kf-success) / 0.5)" : "hsl(var(--border))",
                        background: slot.enabled ? "hsl(var(--kf-success) / 0.1)" : "transparent",
                      }}
                    >
                      {slot.enabled && <div className="w-2 h-2 rounded-sm" style={{ background: "hsl(var(--kf-success))" }} />}
                    </button>
                    <span className="text-[10px] font-medium w-8">{day}</span>
                    {slot.enabled ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="time"
                          value={slot.startTime}
                          onChange={(e) => setSlots((prev) => ({ ...prev, [idx]: { ...prev[idx], startTime: e.target.value } }))}
                          className="kf-input text-[10px] px-1.5 py-0.5 w-[80px] min-h-[36px]"
                        />
                        <span className="text-[9px] text-muted-foreground">–</span>
                        <input
                          type="time"
                          value={slot.endTime}
                          onChange={(e) => setSlots((prev) => ({ ...prev, [idx]: { ...prev[idx], endTime: e.target.value } }))}
                          className="kf-input text-[10px] px-1.5 py-0.5 w-[80px] min-h-[36px]"
                        />
                      </div>
                    ) : (
                      <span className="text-[9px] text-muted-foreground/50 italic">Off</span>
                    )}
                  </div>
                );
              })}
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 min-h-[36px] text-[10px] font-medium rounded-lg transition-colors mt-1"
                style={{ background: "hsl(var(--kf-accent2) / 0.1)", color: "hsl(var(--kf-accent2))", borderWidth: 1, borderColor: "hsl(var(--kf-accent2) / 0.2)" }}
              >
                <Save className="w-2.5 h-2.5" />
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
