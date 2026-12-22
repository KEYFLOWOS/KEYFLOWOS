"use client";

import { motion } from "framer-motion";
import { PiggyBank, Plus, Trash2, Loader2 } from "lucide-react";
import { SectionCard } from "@/components/ui/section-card";
import type { ReserveBucket } from "@/lib/api/finance";

export interface ReserveBucketsSectionProps {
  buckets: ReserveBucket[];
  bucketsRefusal: string | null;
  reserveError: string | null;
  showAdd: boolean;
  setShowAdd: (next: boolean) => void;
  newName: string;
  setNewName: (v: string) => void;
  newPurpose: string;
  setNewPurpose: (v: string) => void;
  newTarget: string;
  setNewTarget: (v: string) => void;
  newCurrent: string;
  setNewCurrent: (v: string) => void;
  saving: boolean;
  handleAdd: () => void | Promise<void>;
  handleDelete: (id: string) => void | Promise<void>;
}

export function ReserveBucketsSection({
  buckets,
  bucketsRefusal,
  reserveError,
  showAdd,
  setShowAdd,
  newName,
  setNewName,
  newPurpose,
  setNewPurpose,
  newTarget,
  setNewTarget,
  newCurrent,
  setNewCurrent,
  saving,
  handleAdd,
  handleDelete,
}: ReserveBucketsSectionProps) {
  return (
      <SectionCard
        title="Cash Reserve Buckets"
        icon={PiggyBank}
        compact
        headerRight={
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:opacity-80"
            style={{ color: "hsl(var(--kf-accent1))" }}
          >
            <Plus className="w-3 h-3" />
            {showAdd ? "Cancel" : "Add bucket"}
          </button>
        }
      >
        <div className="p-3 space-y-2">
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:opacity-80"
            style={{ color: "hsl(var(--kf-accent1))" }}
          >
            <Plus className="w-3 h-3" />
            {showAdd ? "Cancel" : "Add bucket"}
          </button>
        </div>

        {showAdd && (
          <div className="kf-card p-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Bucket name (e.g. Tax Reserve)"
                className="px-3 py-2 rounded-lg border text-sm bg-background focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20"
                style={{ borderColor: "hsl(var(--kf-border))" }}
              />
              <input
                type="text"
                value={newPurpose}
                onChange={(e) => setNewPurpose(e.target.value)}
                placeholder="Purpose"
                className="px-3 py-2 rounded-lg border text-sm bg-background focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20"
                style={{ borderColor: "hsl(var(--kf-border))" }}
              />
              <input
                type="number"
                value={newTarget}
                onChange={(e) => setNewTarget(e.target.value)}
                placeholder="Target amount"
                className="px-3 py-2 rounded-lg border text-sm bg-background focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20"
                style={{ borderColor: "hsl(var(--kf-border))" }}
              />
              <input
                type="number"
                value={newCurrent}
                onChange={(e) => setNewCurrent(e.target.value)}
                placeholder="Current amount"
                className="px-3 py-2 rounded-lg border text-sm bg-background focus:outline-none focus:ring-2 focus:ring-[hsl(var(--kf-accent1))]/20"
                style={{ borderColor: "hsl(var(--kf-border))" }}
              />
            </div>
            <button
              onClick={handleAdd}
              disabled={!newName.trim() || saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[hsl(var(--kf-accent1))] text-white hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
              Create bucket
            </button>
          </div>
        )}

        {reserveError && (
          <p className="text-xs text-amber-500 py-2" role="alert">{reserveError}</p>
        )}

        {bucketsRefusal ? (
          <p className="text-xs text-amber-500 py-2" role="alert">{bucketsRefusal}</p>
        ) : buckets.length === 0 && !showAdd ? (
          <p className="text-xs text-muted-foreground py-2">No reserve buckets yet. Add one to track tax, payroll, or other cash allocations.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {buckets.map((bucket, i) => (
              <motion.div
                key={bucket.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="kf-card p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PiggyBank className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="text-sm font-medium">{bucket.name}</span>
                  </div>
                  <button
                    onClick={() => handleDelete(bucket.id)}
                    aria-label={`Delete ${bucket.name}`}
                    className="text-muted-foreground hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <p className="text-[10px] text-muted-foreground">{bucket.purpose}</p>
                <div className="flex items-end justify-between">
                  <span className="text-sm font-semibold">{bucket.currency} {bucket.currentAmount.toLocaleString()}</span>
                  {bucket.targetAmount && (
                    <span className="text-[10px] text-muted-foreground">
                      of {bucket.currency} {bucket.targetAmount.toLocaleString()} target
                    </span>
                  )}
                </div>
                {bucket.targetAmount && bucket.targetAmount > 0 && (
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-emerald-500"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, (bucket.currentAmount / bucket.targetAmount) * 100)}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                    />
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </SectionCard>
  );
}
