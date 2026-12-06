"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCommerceStats, type CommerceStats } from "@/lib/client";
import { readState, type ReadState } from "@/lib/failure-kit";

/**
 * FU-S3-02 (RND-SALES-KPI-STRIP-TRUTH; D-339, D-249 to D-252, FAILURE-KIT): the one stats read of the Sales page,
 * feeding the KPI strip and the header chip. Its figures are the server's answer or nothing: no figure computed in the
 * browser, and no zero standing in for an answer that has not come, failed or was refused.
 *
 * - `read` is `loading` until this business's read answers, then the kit's ReadState (`ok`, `no-access`, `failed`).
 * - `stats` is set only on `ok`, and only for the business asked for.
 * - A re-read (`refreshKey` changes, or `retry`) keeps the last `ok` figures with `refreshing: true` while it is out;
 *   if it fails or is refused, the figures are dropped and the state is said (nothing of an earlier read stays on
 *   screen behind a failure or a refusal).
 * - A change of business is `loading` with no figures at once, in the same render; an answer for an older read or for
 *   another business is dropped (a generation counter). A return to a business whose read is out again shows its last
 *   answer as `refreshing`, never `loaded`.
 * - No business id is `loading` and sends no request (`fetchCommerceStats` would otherwise fall back to the stored
 *   business, which the page did not name).
 *
 * The refusal is told by its status where the answer has one (`onStatus`, the 403 ModuleScopeGuard throws), and by the
 * guard's exact sentence when it has none (a network failure carries no status); a BusinessGuard 403 stays `failed`.
 */
export type CommerceStatsRead = { kind: "loading" } | ReadState;

interface Held {
  /** The read this answer is for: business, visit, refresh key and retry count. */
  key: string | null;
  businessId: string | null;
  read: CommerceStatsRead;
  stats: CommerceStats | null;
}

const LOADING: CommerceStatsRead = { kind: "loading" };
const WHAT = "the sales figures";

export function useCommerceStatsRead(businessId: string | null | undefined, refreshKey: string) {
  const bid = businessId || null;
  const [held, setHeld] = useState<Held>({ key: null, businessId: null, read: LOADING, stats: null });
  const [retryCount, setRetryCount] = useState(0);
  // Each arrival at a business is a new visit (build review N1): A -> B -> A sends a new read for A, and its key must
  // differ from A's earlier answer's, or that answer would read as this read's ("loaded" while the read is out).
  // Adjusted during render, React's pattern for state that follows a prop, so no render shows the old visit.
  const [visit, setVisit] = useState({ businessId: bid, n: 0 });
  if (visit.businessId !== bid) setVisit({ businessId: bid, n: visit.n + 1 });
  const generation = useRef(0);
  const key = bid ? `${bid}|${visit.n}|${refreshKey}|${retryCount}` : null;

  useEffect(() => {
    const mine = ++generation.current;
    if (!bid || !key) return;
    let status: number | undefined;
    const answer = (read: ReadState, stats: CommerceStats | null) => {
      if (mine !== generation.current) return;
      setHeld({ key, businessId: bid, read, stats });
    };
    void fetchCommerceStats(bid, { onStatus: (s) => { status = s; } }).then(
      (res) => {
        const state = readState(res ? { ...res, status } : res, { what: WHAT });
        if (state.kind === "ok" && res?.data) answer(state, res.data);
        else answer(state.kind === "ok" ? { kind: "failed", message: `Couldn't load ${WHAT}.` } : state, null);
      },
      (error: unknown) => {
        const words = error instanceof Error && error.message.trim() ? `: ${error.message.trim()}` : ".";
        answer({ kind: "failed", message: `Couldn't load ${WHAT}${words}` }, null);
      },
    );
    return () => {
      // A newer read (or unmount) makes this one's answer stale.
      if (mine === generation.current) generation.current += 1;
    };
  }, [bid, key]);

  const retry = useCallback(() => setRetryCount((n) => n + 1), []);

  // No business, or what is held is another business's: loading, never its figures (not even for one render).
  if (!bid || held.businessId !== bid) return { read: LOADING, stats: null, refreshing: false, retry };
  // The held answer is this read's.
  if (held.key === key) return { read: held.read, stats: held.stats, refreshing: false, retry };
  // A re-read of this business is out: its last answered figures stay, marked refreshing; a failure or a refusal is
  // not kept on screen as if it were current (the re-read may answer otherwise), so that is loading.
  if (held.read.kind === "ok" && held.stats) return { read: held.read, stats: held.stats, refreshing: true, retry };
  return { read: LOADING, stats: null, refreshing: false, retry };
}

export type UseCommerceStatsReadReturn = ReturnType<typeof useCommerceStatsRead>;
