"use client";

import { useState } from "react";
import { Filter, RefreshCw, Loader2, Inbox, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui-v2/button";
import type { CommandItem } from "@/lib/api/command";
import { commandActionsDisabledReason, type OperationsLevel } from "@/lib/module-access";
import { CommandCardV2 } from "./command-card-v2";

/**
 * W7-WEB-OPS-SCOPE (owner rulings D-40 and D-96; OPS-T02): the queue follows the
 * member's 'operations' level in this business, as the server last stated it.
 *
 * Every command-item route needs operations (R0-13g, D-40): read to list, write
 * for every action (complete, approve, dismiss, execute, assign, snooze,
 * reopen). The web cannot read a STAFF member's own scope map, so the level is
 * read the way the other module gates read scope, from the server's answer:
 * ModuleScopeGuard refuses with 403 "Insufficient permissions: operations
 * requires <level> access (you have <level>)" (lib/module-access.ts
 * operationsLevelFromAnswer, shared with the nav, the due-obligations panel and
 * the item's detail page). The list read cannot tell read from write, so until
 * a refusal names the level it is "unknown" and the actions are offered (D-85's
 * pattern: learn from the 403, then withdraw them). The cockpit around the
 * queue stays open to every member, each tile filtered by the member's own
 * permissions (D-96).
 */

interface CommandQueueProps {
  items: CommandItem[];
  total: number;
  loading?: boolean;
  onRefresh?: () => void;
  selectedIds?: Set<string>;
  onSelect?: (id: string, selected: boolean) => void;
  onDismiss?: (id: string) => Promise<void>;
  onApprove?: (id: string) => Promise<void>;
  onExecute?: (id: string) => Promise<void>;
  onComplete?: (id: string) => Promise<void>;
  onAssign?: (id: string) => Promise<void>;
  onSnooze?: (id: string) => Promise<void>;
  onReopen?: (id: string) => Promise<void>;
  /** W7-WEB-OPS-SCOPE (D-40): below write the item actions are disabled, with the reason shown once above the list. */
  operationsLevel?: OperationsLevel;
}

const CATEGORIES = [
  "ALL",
  "MONEY",
  "TIME",
  "PEOPLE",
  "WORK",
  "SALES",
  "MARKETING",
  "GOVERNANCE",
  "STRATEGY",
  "SYSTEM",
];
const STATUSES = [
  "ALL",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_APPROVAL",
  "SNOOZED",
  "COMPLETED",
  "DISMISSED",
];

export function CommandQueueV2({
  items,
  total,
  loading,
  onRefresh,
  selectedIds,
  onSelect,
  onDismiss,
  onApprove,
  onExecute,
  onComplete,
  onAssign,
  onSnooze,
  onReopen,
  operationsLevel = "unknown",
}: CommandQueueProps) {
  const [filter, setFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const actionsDisabledReason = commandActionsDisabledReason(operationsLevel);

  const filtered = items
    .filter((i) => (filter === "ALL" ? true : i.category === filter))
    .filter((i) => (statusFilter === "ALL" ? true : i.status === statusFilter));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {/* Compact mobile filter selects (prevents 17 micro-pill sprawl on phones) */}
        <div className="flex w-full items-center gap-2 sm:hidden">
          <label className="sr-only" htmlFor="command-queue-category-select">
            Filter by category
          </label>
          <select
            id="command-queue-category-select"
            aria-label="Filter by category"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3 py-2 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "ALL" ? `All categories (${total})` : cat.charAt(0) + cat.slice(1).toLowerCase()}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="command-queue-status-select">
            Filter by status
          </label>
          <select
            id="command-queue-status-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-border bg-card px-3 py-2 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === "ALL" ? "Any status" : status.toLowerCase().replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop pill filters */}
        <div className="hidden sm:block space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <Filter className="w-3.5 h-3.5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={filter === cat}
                onClick={() => setFilter(cat)}
                className={cn(
                  "px-2.5 py-1.5 rounded-full text-xs font-medium tracking-wide transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filter === cat
                    ? "bg-foreground text-background"
                    : "bg-surface-muted text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {cat === "ALL" ? `All (${total})` : cat.charAt(0) + cat.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  "px-2.5 py-1.5 rounded-full text-xs font-medium tracking-wide transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  statusFilter === status
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "bg-surface-muted text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {status === "ALL" ? "Any status" : status.toLowerCase().replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </div>
        {onRefresh && (
          <Button
            onClick={onRefresh}
            isLoading={loading}
            disabled={loading}
            variant="ghost"
            className="min-h-[44px] sm:min-h-0 sm:h-9 px-3 text-xs text-primary"
            leftIcon={loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        )}
      </div>

      {actionsDisabledReason && (
        <p
          data-testid="command-actions-withheld"
          role="note"
          className="flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1.5 text-xs text-muted-foreground"
        >
          <Lock className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
          {actionsDisabledReason}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={operationsLevel === "none" ? Lock : Inbox}
          title={operationsLevel === "none" ? "No access" : "No command items"}
          description={
            // A member refused the list read has no queue to call clear.
            operationsLevel === "none"
              ? "The command queue needs operations access in this business."
              : filter === "ALL" && statusFilter === "ALL"
              ? "Your queue is clear. Great work!"
              : "No items match the current filters."
          }
          actionLabel={onRefresh ? "Refresh queue" : undefined}
          actionIcon={RefreshCw}
          onAction={onRefresh}
          secondaryAction={
            filter !== "ALL" || statusFilter !== "ALL"
              ? {
                  label: "Clear filters",
                  onClick: () => {
                    setFilter("ALL");
                    setStatusFilter("ALL");
                  },
                }
              : undefined
          }
          variant="inline"
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => (
            <CommandCardV2
              key={item.id}
              item={item}
              selected={selectedIds?.has(item.id)}
              onSelect={onSelect}
              onDismiss={onDismiss}
              onApprove={onApprove}
              onExecute={onExecute}
              onComplete={onComplete}
              onAssign={onAssign}
              onSnooze={onSnooze}
              onReopen={onReopen}
              actionsDisabledReason={actionsDisabledReason}
            />
          ))}
        </div>
      )}
    </div>
  );
}
