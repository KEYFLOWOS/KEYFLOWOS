"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  DUMMY_ARCHETYPE_OPTIONS,
  DUMMY_PLAN_OPTIONS,
  type DummyAccountRecord,
  type DummyArchetype,
  type DummyPlanTier,
  type DummyStartMode,
} from "@/lib/founder-chamber/dummy-account-contract";
import {
  clearAdminSession,
  clearStoredBusinessId,
  getCachedUser,
  setCachedBusiness,
  setCachedUser,
  setStoredBusinessId,
  setStoredToken,
} from "@/lib/workspace";

interface Props {
  founderHeaders?: Record<string, string>;
  onEnteredAccount?: (path: string) => void;
  compact?: boolean;
}

export function KeyCoBuilderDummiesTab({
  founderHeaders = {},
  onEnteredAccount,
  compact = true,
}: Props) {
  const [accounts, setAccounts] = useState<DummyAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [plan, setPlan] = useState<DummyPlanTier>("KEYFLOW");
  const [archetype, setArchetype] = useState<DummyArchetype>("LOCAL_SERVICE");
  const [startMode, setStartMode] = useState<DummyStartMode>("fresh_onboarding");
  const [activeEmail, setActiveEmail] = useState<string | null>(() =>
    typeof window !== "undefined" ? (getCachedUser()?.email ?? null) : null,
  );

  const headerSignature = JSON.stringify(founderHeaders);
  const stableHeaders = useMemo(
    () => JSON.parse(headerSignature) as Record<string, string>,
    [headerSignature],
  );

  const authHeadersJson = useCallback(
    () => ({
      "Content-Type": "application/json",
      ...stableHeaders,
    }),
    [stableHeaders],
  );

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/founder-chamber/dummy-accounts", {
        headers: stableHeaders,
        cache: "no-store",
      });
      const data = (await res.json()) as {
        ok?: boolean;
        accounts?: DummyAccountRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Unable to load dummy accounts.");
      } else {
        setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      }
    } catch {
      setError("Network error loading dummy accounts.");
    } finally {
      setLoading(false);
    }
  }, [stableHeaders]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/founder-chamber/dummy-accounts", {
      headers: stableHeaders,
      cache: "no-store",
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }: { ok: boolean; data: { ok?: boolean; accounts?: DummyAccountRecord[]; error?: string } }) => {
        if (cancelled) return;
        if (!ok || !data.ok) {
          setError(data.error || "Unable to load dummy accounts.");
        } else {
          setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Network error loading dummy accounts.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [stableHeaders]);

  const activateDummySession = (account: DummyAccountRecord, sessionToken: string, targetPath?: string) => {
    // Strip ALL admin credentials so the browser experiences 100% real non-admin USER access.
    clearAdminSession();
    clearStoredBusinessId();
    setStoredToken(sessionToken);
    if (account.businessId) {
      setStoredBusinessId(account.businessId);
      setCachedBusiness({
        id: account.businessId,
        name: account.businessName,
        archetype: account.archetype,
      });
    }
    setCachedUser({
      id: account.userId,
      email: account.email,
      name: account.displayName,
    });
    setActiveEmail(account.email);
    const dest = targetPath || account.recommendedPath || "/app/onboarding";
    if (onEnteredAccount) {
      onEnteredAccount(dest);
    } else if (typeof window !== "undefined") {
      window.location.assign(dest);
    }
  };

  const handleCreate = async (enterImmediately: boolean) => {
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/founder-chamber/dummy-accounts", {
        method: "POST",
        headers: authHeadersJson(),
        body: JSON.stringify({
          action: "create",
          displayName: displayName.trim() || undefined,
          businessName: businessName.trim() || undefined,
          plan,
          archetype,
          startMode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        account?: DummyAccountRecord;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.account) {
        setError(data.error || "Could not create dummy account.");
        return;
      }
      setAccounts((prev) => [data.account!, ...prev]);
      setDisplayName("");
      setBusinessName("");
      setNotice(`Created ${data.account.businessName} (${data.account.plan} · $0 · Non-Admin).`);
      if (enterImmediately && data.sessionToken) {
        activateDummySession(data.account, data.sessionToken);
      }
    } catch {
      setError("Network error creating dummy account.");
    } finally {
      setCreating(false);
    }
  };

  const handleEnter = async (account: DummyAccountRecord, overridePath?: string) => {
    setBusyId(account.userId);
    setError(null);
    try {
      const res = await fetch("/api/founder-chamber/dummy-accounts", {
        method: "POST",
        headers: authHeadersJson(),
        body: JSON.stringify({ action: "impersonate", userId: account.userId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        account?: DummyAccountRecord;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.sessionToken || !data.account) {
        setError(data.error || "Could not launch dummy session.");
        return;
      }
      activateDummySession(data.account, data.sessionToken, overridePath);
    } catch {
      setError("Network error launching dummy session.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (account: DummyAccountRecord) => {
    setBusyId(account.userId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/founder-chamber/dummy-accounts?userId=${encodeURIComponent(account.userId)}`,
        {
          method: "DELETE",
          headers: founderHeaders,
        },
      );
      const data = (await res.json()) as { ok?: boolean; deletedUsers?: number; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not delete dummy account.");
        return;
      }
      setAccounts((prev) => prev.filter((a) => a.userId !== account.userId));
      if (activeEmail === account.email) {
        clearStoredBusinessId();
        setActiveEmail(null);
      }
      setNotice(`Deleted ${account.businessName} cleanly from database.`);
    } catch {
      setError("Network error deleting dummy account.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAll = async () => {
    if (accounts.length === 0) return;
    setWiping(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/founder-chamber/dummy-accounts?all=true", {
        method: "DELETE",
        headers: founderHeaders,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        deletedUsers?: number;
        deletedBusinesses?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not wipe dummy accounts.");
        return;
      }
      setAccounts([]);
      if (activeEmail?.endsWith("@dummy.keyflow.local")) {
        clearStoredBusinessId();
        setActiveEmail(null);
      }
      setNotice(`Deleted ${data.deletedUsers ?? 0} dummy account(s) & ${data.deletedBusinesses ?? 0} workspace(s).`);
    } catch {
      setError("Network error wiping dummy accounts.");
    } finally {
      setWiping(false);
    }
  };

  return (
    <div className={compact ? "space-y-2.5" : "space-y-4"}>
      {/* Policy Banner */}
      <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 p-2.5 text-[10.5px] text-teal-100 space-y-1">
        <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] font-semibold">
          <span className="inline-flex items-center gap-1 text-teal-200">
            <Sparkles className="h-3 w-3" />
            DISPOSABLE USER SANDBOX
          </span>
          <span className="text-orange-300">NON-ADMIN · FREE ACCESS</span>
        </div>
        <p className="text-white/75 leading-relaxed">
          Spin up unlimited real regular-user accounts (<code className="text-teal-200">role: USER</code>, zero admin access) with full{" "}
          <strong className="text-white">KEYFLOW Unlimited ($0)</strong> features unlocked, and hard-delete them anytime.
        </p>
      </div>

      {/* Create Form */}
      <div className="rounded-xl border border-white/[0.09] bg-black/55 p-2.5 space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="User name (auto if blank)"
            className="rounded-lg border border-white/[0.1] bg-black/70 px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/35 focus:border-orange-400/50 focus:outline-none"
          />
          <input
            type="text"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Business name (auto if blank)"
            className="rounded-lg border border-white/[0.1] bg-black/70 px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/35 focus:border-orange-400/50 focus:outline-none"
          />
        </div>

        {/* Start Mode Toggle */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setStartMode("fresh_onboarding")}
            className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
              startMode === "fresh_onboarding"
                ? "border-orange-400/60 bg-orange-500/20 text-orange-100"
                : "border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white"
            }`}
          >
            Fresh Onboarding
          </button>
          <button
            type="button"
            onClick={() => setStartMode("ready_workspace")}
            className={`rounded-lg border px-2 py-1.5 text-[10.5px] font-semibold transition-colors ${
              startMode === "ready_workspace"
                ? "border-teal-400/60 bg-teal-500/20 text-teal-100"
                : "border-white/[0.08] bg-white/[0.03] text-white/60 hover:text-white"
            }`}
          >
            Pre-Loaded Workspace
          </button>
        </div>

        {/* Plan + Archetype */}
        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Dummy account plan tier"
            value={plan}
            onChange={(e) => setPlan(e.target.value as DummyPlanTier)}
            className="rounded-lg border border-white/[0.1] bg-[#090c14] px-2 py-1.5 text-[10.5px] text-white focus:border-orange-400/50 focus:outline-none"
          >
            {DUMMY_PLAN_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Dummy business archetype"
            value={archetype}
            onChange={(e) => setArchetype(e.target.value as DummyArchetype)}
            className="rounded-lg border border-white/[0.1] bg-[#090c14] px-2 py-1.5 text-[10.5px] text-white focus:border-orange-400/50 focus:outline-none"
          >
            {DUMMY_ARCHETYPE_OPTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleCreate(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-teal-500 px-3 py-2 text-[11px] font-bold text-[#0b0d12] hover:brightness-110 disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span>Create &amp; Enter as User</span>
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleCreate(false)}
            className="inline-flex items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-2 text-[11px] font-semibold text-white/85 hover:bg-white/[0.08] disabled:opacity-50"
            title="Create without switching immediately"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-2 text-[10.5px] text-rose-200">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-teal-400/35 bg-teal-500/12 px-2.5 py-1.5 text-[10.5px] text-teal-100">
          {notice}
        </div>
      )}

      {/* List Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-white/50">
          Active Dummy Accounts ({accounts.length})
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadAccounts()}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/70 hover:text-white"
          >
            <RefreshCw className={`h-2.5 w-2.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          {accounts.length > 0 && (
            <button
              type="button"
              disabled={wiping}
              onClick={() => void handleDeleteAll()}
              className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
            >
              {wiping ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Trash2 className="h-2.5 w-2.5" />}
              <span>Delete All</span>
            </button>
          )}
        </div>
      </div>

      {/* Accounts List */}
      {loading && accounts.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-white/50">
          <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
          <span>Loading dummy accounts…</span>
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.12] bg-black/40 p-4 text-center text-[11px] text-white/50">
          No dummy accounts yet. Tap <strong className="text-white/80">Create &amp; Enter as User</strong> above to experience the full product as a regular non-admin customer with free unlimited access.
        </div>
      ) : (
        <div className="space-y-1.5">
          {accounts.map((acc) => {
            const isCurrent = activeEmail === acc.email;
            const isBusy = busyId === acc.userId;
            return (
              <div
                key={acc.userId}
                className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                  isCurrent
                    ? "border-teal-400/50 bg-teal-500/10"
                    : "border-white/[0.08] bg-black/55"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-white truncate">{acc.businessName}</span>
                      <span className="rounded-full border border-orange-400/40 bg-orange-500/15 px-1.5 py-0.2 font-mono text-[9px] text-orange-200">
                        {acc.plan} · $0
                      </span>
                      <span className="rounded-full border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.2 font-mono text-[9px] text-white/65">
                        USER
                      </span>
                      {isCurrent && (
                        <span className="rounded-full bg-teal-400/20 px-1.5 py-0.2 font-mono text-[9px] font-semibold text-teal-200">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[9.5px] text-white/45 truncate mt-0.5">
                      {acc.displayName} · {acc.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(acc)}
                    aria-label={`Delete ${acc.businessName}`}
                    className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-200 hover:bg-rose-500/20 disabled:opacity-45 shrink-0"
                    title="Hard-delete dummy account & workspace"
                  >
                    {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleEnter(acc, acc.recommendedPath)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-teal-400/40 bg-teal-500/15 px-2.5 py-1.5 text-[10.5px] font-semibold text-teal-100 hover:bg-teal-500/25 disabled:opacity-45"
                  >
                    <LogIn className="h-3 w-3" />
                    <span>{acc.onboardingComplete ? "Enter KEY Void" : "Enter Onboarding"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleEnter(acc, "/app/command-center")}
                    className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[10.5px] text-white/80 hover:bg-white/[0.08] disabled:opacity-45"
                  >
                    App Hub
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
