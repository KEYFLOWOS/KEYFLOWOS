"use client";

import { motion, AnimatePresence } from "framer-motion";
import { InfoBadge } from "@/components/ui/info-badge";
import {
  Calendar,
  Clock,
  CalendarDays,
  Search,
  RefreshCw,
  Filter,
  ChevronDown,
  X,
  MessageCircle,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { buildWhatsAppLink, getContactPhone, ownBusinessCountry } from "@/lib/whatsapp";
import type { Booking, StatusFilter } from "./bookings-types";
import { STATUS_STYLE, formatTime, formatDate, contactName } from "./bookings-types";

interface BookingListProps {
  filteredBookings: Booking[];
  loading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  statusFilter: StatusFilter;
  setStatusFilter: (f: StatusFilter) => void;
  showFilters: boolean;
  setShowFilters: (v: boolean) => void;
  onSelectBooking: (booking: Booking) => void;
  selectedBooking: Booking | null;
  onCreateNew: () => void;
  onRefresh: () => void;
}

export default function BookingList({
  filteredBookings,
  loading,
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
  showFilters,
  setShowFilters,
  onSelectBooking,
  selectedBooking,
  onCreateNew,
  onRefresh,
}: BookingListProps) {
  return (
    <div className="kf-card p-4 space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search bookings"
            placeholder="Search bookings..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="kf-input w-full pl-10 text-base sm:text-sm min-h-[44px] sm:min-h-0"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            className={`kf-btn-secondary inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 flex-1 sm:flex-none justify-center ${showFilters ? "ring-2 ring-[hsl(var(--kf-accent1))]" : ""}`}
          >
            <Filter className="w-4 h-4" aria-hidden="true" />
            Filters
            <InfoBadge title="Booking Filters" body="Filter by status (Confirmed, Pending, Cancelled, Completed), date range, or service type to find specific bookings." side="bottom" iconSize={11} />
            <ChevronDown className={`w-4 h-4 transition-transform ${showFilters ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh bookings"
            className="kf-btn-secondary inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="flex flex-wrap gap-2"
          >
            {(["ALL", "PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"] as StatusFilter[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={statusFilter === s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 text-sm rounded-lg transition-colors ${
                  statusFilter === s ? "kf-btn-primary" : "kf-btn-secondary"
                }`}
              >
                {s === "ALL" ? "All" : s.charAt(0) + s.slice(1).toLowerCase()}
              </button>
            ))}
            {statusFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("ALL");
                  setSearchQuery("");
                }}
                className="min-h-[44px] sm:min-h-0 px-2 text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-1.5">
        {loading && filteredBookings.length === 0 ? (
          <CardListSkeleton rows={4} />
        ) : filteredBookings.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title={searchQuery || statusFilter !== "ALL" ? "No matching bookings" : "No bookings yet"}
            description={
              searchQuery || statusFilter !== "ALL"
                ? "Try adjusting your search or filters."
                : "Create your first booking to start managing your schedule."
            }
            tip={!searchQuery && statusFilter === "ALL" ? "Share your booking page link to let clients self-schedule. Set up services in the Catalog tab first." : undefined}
            actionLabel={!searchQuery && statusFilter === "ALL" ? "New Booking" : undefined}
            onAction={!searchQuery && statusFilter === "ALL" ? onCreateNew : undefined}
          />
        ) : (
          filteredBookings.map((b, index) => {
            const waPhone = b.contact ? getContactPhone(b.contact) : null;
            const name = contactName(b);
            const serviceName = b.service?.name ?? "upcoming";

            return (
              <motion.div
                key={b.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index < 15 ? index * 0.02 : 0 }}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors hover:bg-muted/40 hover:border-border/70 group ${
                  selectedBooking?.id === b.id
                    ? "border-[hsl(var(--kf-accent1))]/40 bg-[hsl(var(--kf-accent1))]/[0.06]"
                    : "border-border/50 bg-card/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectBooking(b)}
                  className="flex flex-1 items-center gap-2.5 min-w-0 text-left py-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "hsl(var(--kf-accent1) / 0.1)", borderColor: "hsl(var(--kf-accent1) / 0.15)", borderWidth: 1 }}>
                    <Calendar className="w-4 h-4" style={{ color: "hsl(var(--kf-accent1))" }} aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-sm truncate">{name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium border leading-none" style={STATUS_STYLE[b.status] ?? { background: "hsl(var(--muted) / 0.2)", color: "hsl(var(--muted-foreground))" }}>
                        {b.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 text-xs text-muted-foreground mt-0.5">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> {formatDate(b.startTime)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {formatTime(b.startTime)}–{formatTime(b.endTime)}
                      </span>
                    </div>
                  </div>
                  {b.service && (
                    <div className="text-right hidden sm:block shrink-0">
                      <div className="text-xs font-medium truncate max-w-[110px]">{b.service.name}</div>
                      <div className="text-[11px] text-muted-foreground">{b.service.duration}m</div>
                    </div>
                  )}
                  {b.staff && (
                    <div className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0" style={{ background: "hsl(var(--kf-accent2) / 0.12)", borderColor: "hsl(var(--kf-accent2) / 0.2)", borderWidth: 1, color: "hsl(var(--kf-accent2))" }}>
                      {b.staff.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </button>

                {waPhone && (
                  <a
                    href={buildWhatsAppLink({ to: waPhone, text: `Hi ${name}, regarding your ${serviceName} appointment...`, country: ownBusinessCountry() })}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Message ${name} on WhatsApp`}
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:w-8 md:h-8 rounded-lg hover:bg-emerald-500/15 transition-colors opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  </a>
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
