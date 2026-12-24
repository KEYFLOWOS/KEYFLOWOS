"use client";

import { useMemo, useState, useCallback, useEffect } from "react";
import { Briefcase, Clock, Users, Plus, Trash2, Mail, Link2, CalendarDays, ExternalLink, Timer, Pencil, AlertTriangle, CheckCircle2 } from "lucide-react";
import NextLink from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import type { Service, StaffMember, Booking } from "./bookings-types";
import { formatAmount } from "../../commerce/utils/commerce-utils";
import { getCachedBusiness } from "@/lib/workspace";
import { toast } from "sonner";
import { ServiceFormDialog } from "./service-form-dialog";
import { DependencyWarning, EmptyServicesState, ServiceDepositEditor, ServiceTimingEditor, ReminderConfig } from "./catalog-capacity/service-policy-editors";
import { StaffAvailabilityEditor, AvailabilityHours } from "./catalog-capacity/availability-editors";
import { DispatchSchedulerPanel } from "./dispatch-scheduler-panel";

export { depositProblem, depositAmount } from "./catalog-capacity/service-policy-editors";
export type { DepositType } from "./catalog-capacity/service-policy-editors";

interface CatalogCapacityTabProps {
  services: Service[];
  staff: StaffMember[];
  /** Review F1: false when the page's staff read failed (the service form then keeps a service's stored staff). */
  staffLoaded?: boolean;
  bookings: Booking[];
  staffForm: { name: string; email: string };
  setStaffForm: (fn: (f: { name: string; email: string }) => { name: string; email: string }) => void;
  onCreateStaff: () => void;
  onDeleteStaff: (staffId: string) => void;
  calendarConnected: boolean;
  calendarEmail: string | null;
  loading: boolean;
  businessId?: string | null;
  businessHoursSet?: boolean;
  onBusinessHoursSaved?: () => void;
  /** The business currency (Business.currency): every amount on this tab is written in it. */
  currency?: string | null;
  /** The deposit tip's door (/app/bookings?tab=catalog&serviceId=<id>): open this service's deposit editor. */
  focusServiceId?: string | null;
  /** Called once the door's service has been opened, or found missing, so the page forgets it. */
  onFocusServiceHandled?: () => void;
  /** A service this tab saved, as the server stored it. */
  onServiceUpdated?: (service: Service) => void;
  /** CATALOG-GAPS (journey B2): a service made with New service, as the server stored it. */
  onServiceCreated?: (service: Service) => void;
}

export default function CatalogCapacityTab({
  services,
  staff,
  staffLoaded = true,
  bookings,
  staffForm,
  setStaffForm,
  onCreateStaff,
  onDeleteStaff,
  calendarConnected,
  calendarEmail,
  loading,
  businessId,
  businessHoursSet,
  onBusinessHoursSaved,
  currency,
  focusServiceId,
  onFocusServiceHandled,
  onServiceUpdated,
  onServiceCreated,
}: CatalogCapacityTabProps) {
  const [setupTab, setSetupTab] = useState<"services" | "staff" | "availability" | "hours">("services");
  // The business currency; before the page has read it, the workspace's cached business, then the app default.
  const money = currency || getCachedBusiness()?.currency || "TTD";
  const [openDepositFor, setOpenDepositFor] = useState<string | null>(null);
  const [revealDepositFor, setRevealDepositFor] = useState<string | null>(null);
  // CATALOG-GAPS (journey B2): New service (null service) or a service's Edit.
  const [serviceForm, setServiceForm] = useState<{ open: boolean; service: Service | null }>({ open: false, service: null });
  const closeServiceForm = useCallback(() => setServiceForm({ open: false, service: null }), []);

  // The deposit tip's door: once the services are loaded, open the named service's deposit editor (while rendering),
  // then tell the page it is handled, or say the service is gone (side effects, in an effect).
  const doorService = focusServiceId && !loading && services.some((s) => s.id === focusServiceId) ? focusServiceId : null;
  const [openedDoor, setOpenedDoor] = useState<string | null>(null);
  if (doorService && doorService !== openedDoor) {
    setOpenedDoor(doorService);
    setSetupTab("services");
    setOpenDepositFor(doorService);
    setRevealDepositFor(doorService);
  } else if (!focusServiceId && openedDoor) {
    setOpenedDoor(null);
  }
  useEffect(() => {
    if (!focusServiceId || loading) return;
    if (!services.some((s) => s.id === focusServiceId)) {
      toast.error("That service was not found. It may have been removed.");
    }
    onFocusServiceHandled?.();
  }, [focusServiceId, loading, services, onFocusServiceHandled]);

  const serviceStats = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const map = new Map<string, number>();
    bookings.forEach((b) => {
      if (b.serviceId && new Date(b.startTime) >= monthStart) {
        map.set(b.serviceId, (map.get(b.serviceId) ?? 0) + 1);
      }
    });
    return map;
  }, [bookings]);

  const staffBookingCounts = useMemo(() => {
    const map = new Map<string, number>();
    bookings.forEach((b) => {
      if (b.staff?.id) {
        map.set(b.staff.id, (map.get(b.staff.id) ?? 0) + 1);
      }
    });
    return map;
  }, [bookings]);

  const readinessItems = useMemo(() => {
    const items: { label: string; ok: boolean; tabKey: "services" | "staff" | "availability" | "hours" }[] = [
      { label: `${services.length} service${services.length !== 1 ? "s" : ""} configured`, ok: services.length > 0, tabKey: "services" },
      { label: `${staff.length} staff assigned`, ok: staff.length > 0, tabKey: "staff" },
      { label: "Business hours set", ok: !!businessHoursSet, tabKey: "hours" },
      { label: "Calendar connected", ok: calendarConnected, tabKey: "hours" },
    ];
    return items;
  }, [services, staff, calendarConnected, businessHoursSet]);

  const readyCount = readinessItems.filter((r) => r.ok).length;

  const SETUP_TABS = [
    { key: "services" as const, label: "Services", icon: Briefcase, count: services.length },
    { key: "staff" as const, label: "Staff", icon: Users, count: staff.length },
    { key: "availability" as const, label: "Availability", icon: Clock },
    { key: "hours" as const, label: "Hours", icon: CalendarDays },
  ];

  return (
    // SWP-SERVICE-DEPOSIT: below md the last card's controls (Save deposit, Buffer & lead time) must clear the floating
    // Mobile navigation bar when scrolled to the end; the app shell's clearance does it (FU-SHELL-BOTTOM-PADDING).
    <div className="space-y-4">
      <div className="kf-card rounded-xl p-3">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h3 className="text-sm font-semibold">Setup Readiness</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">
              {readyCount === readinessItems.length ? "All set! Your booking system is ready." : `${readyCount}/${readinessItems.length} configured — complete the items below.`}
            </p>
          </div>
          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-semibold"
            style={{
              background: readyCount === readinessItems.length ? "hsl(var(--kf-success) / 0.1)" : "hsl(var(--kf-warning) / 0.1)",
              color: readyCount === readinessItems.length ? "hsl(var(--kf-success))" : "hsl(var(--kf-warning))",
            }}
          >
            {readyCount === readinessItems.length ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : null}
            {readyCount}/{readinessItems.length}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {readinessItems.map((item) => (
            <button
              key={item.label}
              onClick={() => setSetupTab(item.tabKey)}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-medium transition-colors hover:ring-1"
              style={{
                background: item.ok ? "hsl(var(--kf-success) / 0.06)" : "hsl(var(--kf-error) / 0.06)",
                color: item.ok ? "hsl(var(--kf-success))" : "hsl(var(--kf-error))",
                borderWidth: 1,
                borderColor: item.ok ? "hsl(var(--kf-success) / 0.15)" : "hsl(var(--kf-error) / 0.15)",
              }}
            >
              <div
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: item.ok ? "hsl(var(--kf-success))" : "hsl(var(--kf-error))" }}
              />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center gap-1 p-1 rounded-xl" style={{ background: "hsl(var(--muted) / 0.15)" }}>
          {SETUP_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setSetupTab(t.key)}
              aria-label={t.count !== undefined ? `${t.label} (${t.count})` : t.label}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all min-h-[36px]"
              style={{
                background: setupTab === t.key ? "hsl(var(--kf-accent1) / 0.1)" : "transparent",
                color: setupTab === t.key ? "hsl(var(--kf-accent1))" : "hsl(var(--muted-foreground))",
                borderWidth: setupTab === t.key ? 1 : 0,
                borderColor: setupTab === t.key ? "hsl(var(--kf-accent1) / 0.2)" : "transparent",
              }}
            >
              <t.icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.label}</span>
              {t.count !== undefined && (
                <span
                  className="text-[9px] px-1.5 py-0.5 rounded-full font-semibold"
                  style={{
                    background: setupTab === t.key ? "hsl(var(--kf-accent1) / 0.15)" : "hsl(var(--muted) / 0.3)",
                    color: setupTab === t.key ? "hsl(var(--kf-accent1))" : "hsl(var(--muted-foreground))",
                  }}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {setupTab === "services" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4" style={{ color: "hsl(var(--kf-accent1))" }} />
              <h3 className="text-sm font-semibold">Services</h3>
              <span className="text-[10px] text-muted-foreground">({services.length})</span>
            </div>
            <div className="flex items-center gap-2">
              <NextLink
                href="/app/store?tab=products"
                className="inline-flex items-center gap-1 text-[10px] hover:underline min-h-[36px] justify-center"
                style={{ color: "hsl(var(--kf-accent2))" }}
              >
                <ExternalLink className="w-3 h-3" />
                Manage in Store
              </NextLink>
              <button
                type="button"
                onClick={() => setServiceForm({ open: true, service: null })}
                disabled={!businessId}
                className="inline-flex items-center gap-1 px-3 text-xs font-semibold rounded-md min-h-[36px] disabled:opacity-50"
                style={{ background: "hsl(var(--kf-accent1))", color: "white" }}
              >
                <Plus className="w-3.5 h-3.5" />
                New service
              </button>
            </div>
          </div>

          <ServiceFormDialog
            open={serviceForm.open}
            service={serviceForm.service}
            staff={staff}
            staffLoaded={staffLoaded}
            businessId={businessId}
            currency={money}
            onClose={closeServiceForm}
            onSaved={(saved, created) => (created ? onServiceCreated?.(saved) : onServiceUpdated?.(saved))}
          />

          {services.length > 0 && staff.length === 0 && (
            <DependencyWarning
              message={`You have ${services.length} service${services.length !== 1 ? "s" : ""} but no staff to handle bookings.`}
              actionLabel="Add Staff"
              onAction={() => setSetupTab("staff")}
            />
          )}

          {services.length === 0 ? (
            <EmptyServicesState loading={loading} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {services.map((service) => {
                const monthCount = serviceStats.get(service.id) ?? 0;
                const svc = service as Service & { bufferMins?: number | null; leadTimeMins?: number | null };
                const isActive = monthCount > 0;
                return (
                  <article
                    key={service.id}
                    aria-labelledby={`service-card-${service.id}`}
                    className="kf-card p-3 space-y-2 hover:ring-1 hover:ring-[hsl(var(--kf-accent1)/0.2)] transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h4 id={`service-card-${service.id}`} className="text-xs font-semibold truncate">{service.name}</h4>
                          <div
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ background: isActive ? "hsl(var(--kf-success))" : "hsl(var(--muted-foreground) / 0.3)" }}
                            title={isActive ? "Active this month" : "No bookings this month"}
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-bold" style={{ color: "hsl(var(--kf-accent1))" }}>
                          {formatAmount(service.price, money)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setServiceForm({ open: true, service })}
                          aria-label={`Edit ${service.name}`}
                          className="inline-flex items-center gap-1 px-2 text-[10px] rounded-md min-h-[32px] text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {service.durationMins ?? service.duration ?? 60}m
                      </span>
                      <span className="flex items-center gap-1">
                        <CalendarDays className="w-2.5 h-2.5" />
                        {monthCount} this month
                      </span>
                      {svc.bufferMins ? (
                        <span className="flex items-center gap-1" style={{ color: "hsl(var(--kf-accent2))" }}>
                          <Timer className="w-2.5 h-2.5" />
                          {svc.bufferMins}m buf
                        </span>
                      ) : null}
                      {svc.leadTimeMins ? (
                        <span className="flex items-center gap-1" style={{ color: "hsl(var(--kf-warning))" }}>
                          <Timer className="w-2.5 h-2.5" />
                          {svc.leadTimeMins}m lead
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-border/20 text-[9px]">
                      {staff.length === 0 ? (
                        <span className="flex items-center gap-1" style={{ color: "hsl(var(--kf-error))" }}>
                          <AlertTriangle className="w-2.5 h-2.5" /> No staff
                        </span>
                      ) : (
                        <span className="flex items-center gap-1" style={{ color: "hsl(var(--kf-success))" }}>
                          <CheckCircle2 className="w-2.5 h-2.5" /> {staff.length} staff ready
                        </span>
                      )}
                      {!calendarConnected && (
                        <span className="flex items-center gap-1 text-muted-foreground/50">
                          <Link2 className="w-2.5 h-2.5" /> No calendar
                        </span>
                      )}
                    </div>

                    <ServiceDepositEditor
                      service={service}
                      businessId={businessId ?? undefined}
                      currency={money}
                      open={openDepositFor === service.id}
                      reveal={revealDepositFor === service.id}
                      onOpenChange={(next) => {
                        setOpenDepositFor(next ? service.id : null);
                        if (!next && revealDepositFor === service.id) setRevealDepositFor(null);
                      }}
                      onSaved={onServiceUpdated}
                    />

                    <ServiceTimingEditor
                      serviceId={service.id}
                      businessId={businessId ?? undefined}
                      initialBuffer={svc.bufferMins ?? null}
                      initialLead={svc.leadTimeMins ?? null}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {setupTab === "staff" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: "hsl(var(--kf-accent2))" }} />
            <h3 className="text-sm font-semibold">Staff</h3>
            <span className="text-[10px] text-muted-foreground">({staff.length})</span>
          </div>

          {services.length === 0 && (
            <DependencyWarning
              message="Add services first so staff can be assigned to handle bookings."
              actionLabel="Add Services"
              onAction={() => setSetupTab("services")}
            />
          )}

          <div className="kf-card p-3 space-y-2.5">
            <p className="text-[10px] text-muted-foreground">
              People you schedule for bookings. Each can have their own availability schedule.
            </p>
            <p className="text-[10px] text-muted-foreground">
              Booking staff are not app logins: they do not sign in to KeyFlowOS. To give someone access to the app,
              invite them in{" "}
              <NextLink href="/app/settings/team" className="underline underline-offset-2 hover:text-foreground">
                Settings &gt; Team
              </NextLink>
              .
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
              <div>
                <label className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider mb-1 block">
                  Name
                </label>
                <input
                  placeholder="Jane Doe"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm((f) => ({ ...f, name: e.target.value }))}
                  className="kf-input w-full text-xs min-h-[36px]"
                />
              </div>
              <div>
                <label className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider mb-1 block">
                  Email
                </label>
                <input
                  placeholder="jane@example.com"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
                  className="kf-input w-full text-xs min-h-[36px]"
                />
              </div>
              <button
                onClick={onCreateStaff}
                className="kf-btn-primary inline-flex items-center gap-1.5 text-xs min-h-[36px]"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          {staff.length === 0 && !loading && (
            <EmptyState
              icon={Users}
              title="No staff members"
              description="Add the first person you schedule above. They'll be available for booking assignments."
              tip="After adding staff, set their availability in the Availability tab."
            />
          )}

          {staff.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {staff.map((s) => {
                const bookingCount = staffBookingCounts.get(s.id) ?? 0;
                return (
                  <div
                    key={s.id}
                    className="kf-card p-3 group hover:ring-1 hover:ring-[hsl(var(--kf-accent2)/0.2)] transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                          style={{
                            background: "hsl(var(--kf-accent2) / 0.1)",
                            color: "hsl(var(--kf-accent2))",
                            borderWidth: 1,
                            borderColor: "hsl(var(--kf-accent2) / 0.2)",
                          }}
                        >
                          {s.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{s.name}</p>
                          <div className="flex items-center gap-2">
                            {s.email && (
                              <p className="text-[9px] text-muted-foreground flex items-center gap-1 truncate">
                                <Mail className="w-2.5 h-2.5" /> {s.email}
                              </p>
                            )}
                            <span
                              className="text-[9px] px-1.5 py-0.5 rounded-full font-medium"
                              style={{
                                background: bookingCount > 0 ? "hsl(var(--kf-accent1) / 0.1)" : "hsl(var(--muted) / 0.2)",
                                color: bookingCount > 0 ? "hsl(var(--kf-accent1))" : "hsl(var(--muted-foreground))",
                              }}
                            >
                              {bookingCount} booking{bookingCount !== 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => onDeleteStaff(s.id)}
                        className="p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-all shrink-0 min-w-[36px] min-h-[36px] flex items-center justify-center"
                        style={{ color: "hsl(var(--kf-error) / 0.7)" }}
                        title={`Remove ${s.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {businessId && (
                      <StaffAvailabilityEditor staffId={s.id} staffName={s.name} businessId={businessId} />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <DispatchSchedulerPanel staff={staff} />
        </div>
      )}

      {setupTab === "availability" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4" style={{ color: "hsl(var(--kf-accent2))" }} />
            <h3 className="text-sm font-semibold">Staff Availability</h3>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Define when each staff member is available. This controls bookable time slots.
          </p>

          {staff.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No staff yet"
              description="Add staff members first to configure their availability."
              actionLabel="Go to Staff"
              onAction={() => setSetupTab("staff")}
              tip="Each staff member can have their own schedule."
            />
          ) : (
            <div className="space-y-2">
              {staff.map((s) => (
                <div key={s.id} className="kf-card p-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                      style={{
                        background: "hsl(var(--kf-accent2) / 0.1)",
                        color: "hsl(var(--kf-accent2))",
                      }}
                    >
                      {s.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-xs font-semibold">{s.name}</span>
                    <span className="text-[9px] text-muted-foreground ml-auto">
                      {staffBookingCounts.get(s.id) ?? 0} total bookings
                    </span>
                  </div>
                  {businessId && (
                    <StaffAvailabilityEditor staffId={s.id} staffName={s.name} businessId={businessId} />
                  )}
                </div>
              ))}
            </div>
          )}

          <ReminderConfig businessId={businessId} />
        </div>
      )}

      {setupTab === "hours" && (
        <div className="space-y-4">
          <AvailabilityHours businessId={businessId} onSaved={onBusinessHoursSaved} />

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold">Calendar Integration</h3>
            </div>

            <NextLink
              href="/app/key-connect"
              className="kf-card p-3 flex items-center justify-between group hover:border-[hsl(var(--kf-accent1))]/40 transition-colors w-full text-left"
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: "hsl(var(--kf-accent2) / 0.1)" }}
                >
                  <CalendarDays className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent2))" }} />
                </div>
                <div>
                  <p className="text-xs font-medium">Google Calendar</p>
                  <p className="text-[10px] text-muted-foreground">
                    {calendarConnected
                      ? `Synced as ${calendarEmail ?? "your account"}`
                      : "Manage in Settings → Connections"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {calendarConnected ? (
                  <div
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg"
                    style={{
                      background: "hsl(var(--kf-success) / 0.1)",
                      borderWidth: 1,
                      borderColor: "hsl(var(--kf-success) / 0.3)",
                    }}
                  >
                    <div className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "hsl(var(--kf-success))" }} />
                    <span className="text-[10px] font-medium" style={{ color: "hsl(var(--kf-success))" }}>Synced ✓</span>
                  </div>
                ) : (
                  <span className="text-[10px] text-muted-foreground group-hover:text-[hsl(var(--kf-accent1))] transition-colors">
                    Open Settings →
                  </span>
                )}
              </div>
            </NextLink>
          </div>
        </div>
      )}
    </div>
  );
}
