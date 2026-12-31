"use client";

import { KeyRound, Unlock } from "lucide-react";

interface FounderChamberLockGateProps {
  passkey: string;
  onPasskeyChange: (val: string) => void;
  authErr: string | null;
  unlocking: boolean;
  onUnlockWithPasskey: () => void;
  onUnlockWithAdmin: () => void;
}

export function FounderChamberLockGate({
  passkey,
  onPasskeyChange,
  authErr,
  unlocking,
  onUnlockWithPasskey,
  onUnlockWithAdmin,
}: FounderChamberLockGateProps) {
  return (
    <div className="min-h-dvh w-full bg-[#000000] text-white flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-[28px] border border-[hsl(24_95%_55%/0.28)] bg-[hsl(20_16%_6%/0.96)] p-7 space-y-6 shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[hsl(24_95%_53%/0.28)] to-[hsl(173_70%_45%/0.16)] border border-[hsl(24_95%_55%/0.4)] flex items-center justify-center text-[hsl(24_95%_66%)] shrink-0">
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">Your Founder Console</h1>
            <p className="text-xs text-[hsl(30_14%_64%)]">
              Private 3D map &amp; DNA controls for KEYFLOWOS
            </p>
          </div>
        </div>

        <p className="text-sm text-[hsl(30_14%_78%)] leading-relaxed">
          Only you can open this room. Enter your personal passkey below to see every part of
          KEYFLOWOS in 3D, check system health, and test upgrades safely.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUnlockWithPasskey();
          }}
          className="space-y-3"
        >
          <input
            type="password"
            value={passkey}
            onChange={(e) => onPasskeyChange(e.target.value)}
            placeholder="Paste your Founder Passkey"
            autoFocus
            className="w-full min-h-[48px] rounded-2xl border border-white/[0.14] bg-black/70 px-4 py-3 text-sm text-white placeholder:text-[hsl(30_10%_48%)] focus:border-[hsl(24_95%_55%)] focus:outline-none"
          />
          {authErr && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {authErr}
            </div>
          )}
          <button
            type="submit"
            disabled={unlocking || !passkey.trim()}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[hsl(24_95%_53%)] px-4 py-3 text-sm font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50 transition-colors"
          >
            <Unlock className="h-4 w-4" />
            <span>{unlocking ? "Opening Console…" : "Open My Console"}</span>
          </button>
        </form>

        <button
          type="button"
          disabled={unlocking}
          onClick={onUnlockWithAdmin}
          className="w-full min-h-[44px] rounded-2xl border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[hsl(30_14%_82%)] hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          Or unlock with my signed-in Admin account
        </button>
      </div>
    </div>
  );
}
