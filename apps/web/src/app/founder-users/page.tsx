"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Lock, Sparkles } from "lucide-react";
import { FounderChamberLockGate } from "@/components/founder-chamber/founder-chamber-lock-gate";
import { KeyCoBuilderDummiesTab } from "@/components/founder-cobuild/key-cobuilder-dummies-tab";

function getHeaders(sessionToken: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (sessionToken) headers["x-founder-session"] = sessionToken;
  if (typeof window !== "undefined") {
    try {
      const jwt = window.localStorage.getItem("kf_admin_token") || window.localStorage.getItem("kf_token");
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
    } catch {
      // Ignore storage read errors
    }
  }
  return headers;
}

export default function FounderDummyUsersPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [checking, setChecking] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [passkey, setPasskey] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/founder-chamber/unlock", { headers: getHeaders(null), cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { unlocked: false }))
      .then((d: { unlocked?: boolean }) => {
        if (!cancelled) {
          setUnlocked(Boolean(d?.unlocked));
          setChecking(false);
        }
      })
      .catch(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUnlock = async (withPasskey: boolean) => {
    setAuthErr(null);
    setUnlocking(true);
    try {
      const res = await fetch("/api/founder-chamber/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getHeaders(null) },
        body: JSON.stringify(withPasskey ? { passkey } : {}),
      });
      const data = (await res.json()) as { ok?: boolean; sessionToken?: string; error?: string };
      if (!res.ok || !data.ok) {
        setAuthErr(data.error || "Founder access denied.");
      } else {
        setSessionToken(data.sessionToken ?? null);
        setUnlocked(true);
      }
    } catch {
      setAuthErr("Unable to verify Founder credentials.");
    } finally {
      setUnlocking(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-dvh bg-black text-white flex items-center justify-center gap-2 text-xs font-mono">
        <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
        <span>Verifying Founder Sandbox…</span>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <FounderChamberLockGate
        passkey={passkey}
        onPasskeyChange={setPasskey}
        authErr={authErr}
        unlocking={unlocking}
        onUnlockWithPasskey={() => void handleUnlock(true)}
        onUnlockWithAdmin={() => void handleUnlock(false)}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-black text-white flex flex-col">
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.08] bg-[#040509]">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/founder-studio"
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-xs text-white/80 hover:text-white shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Studio</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 text-orange-400 shrink-0" />
            <h1 className="text-xs sm:text-sm font-bold tracking-[0.12em] uppercase truncate">
              KEYFLOWOS · Dummy User Sandbox
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-orange-400/40 bg-orange-500/15 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-orange-200">
              <Lock className="h-2.5 w-2.5" />
              FOUNDER ONLY
            </span>
          </div>
        </div>
        <Link
          href="/app/key/void"
          className="rounded-full border border-teal-400/35 bg-teal-500/12 px-3 py-1 text-xs font-semibold text-teal-200 hover:bg-teal-500/20 shrink-0"
        >
          Open KEY
        </Link>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto p-4 sm:p-6">
        <KeyCoBuilderDummiesTab
          founderHeaders={getHeaders(sessionToken)}
          compact={false}
        />
      </main>
    </div>
  );
}
