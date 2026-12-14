// @keyflow:dormant — gate component used to wrap dormant and v1-hidden module routes (NAV-B-HIDE, D-152).
"use client";

import Link from "next/link";
import { Construction, ArrowLeft, Archive, Loader2 } from "lucide-react";
import { v1HiddenModule, type V1HiddenModuleKey } from "@keyflow/shared";
import { isFeatureEnabled, type DormantFeatureFlagKey } from "@/lib/feature-flags";
import { useLegacyModules } from "@/lib/api/legacy-modules";
import { useBusinessSettings } from "@/lib/business-settings";

interface DormantFeatureGateProps {
  flag: DormantFeatureFlagKey;
  /** Display name shown in the placeholder ("Community", "Payroll", …). */
  label: string;
  /**
   * Optional v1 hidden module key from packages/shared/src/v1-modules.ts.
   * When provided (or inferred when `flag` is itself a V1HiddenModuleKey), a business that
   * already has records in this module (NAV-B-LEGACY-SERVER) sees a read-only view with a
   * "Moved; coming back in V1.x" notice instead of the hidden placeholder.
   */
  moduleKey?: V1HiddenModuleKey;
  /** Optional override for the return release label shown in the legacy banner (e.g. "V1.2"). */
  returnsIn?: string;
  /** Real module content; only rendered when the flag/switch is on or the business has legacy data. */
  children: React.ReactNode;
}

function resolveModuleKey(
  flag: DormantFeatureFlagKey,
  explicit?: V1HiddenModuleKey,
): V1HiddenModuleKey | undefined {
  if (explicit) return explicit;
  const matched = v1HiddenModule(flag);
  return matched ? (matched.key as V1HiddenModuleKey) : undefined;
}

function HiddenPlaceholder({ label, backHref }: { label: string; backHref: string }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center space-y-5 rounded-2xl border border-border/60 bg-card/60 backdrop-blur p-8">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-gradient-to-br from-orange-500/20 to-teal-500/20 border border-border/40 flex items-center justify-center">
          <Construction className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">{label} is coming soon</h1>
          <p className="text-sm text-muted-foreground">
            We&rsquo;re tightening focus on the core operator surfaces. {label} is
            paused while we polish what&rsquo;s next.
          </p>
        </div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground/80 hover:bg-muted/70 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to KEYFLOW
        </Link>
      </div>
    </div>
  );
}

function LegacyCheckedGate({
  moduleKey,
  label,
  returnsIn,
  children,
}: {
  moduleKey: V1HiddenModuleKey;
  label: string;
  returnsIn?: string;
  children: React.ReactNode;
}) {
  const spec = v1HiddenModule(moduleKey);
  const hasSwitch = spec?.switch === "advancedCrm";
  const targetRelease = returnsIn ?? spec?.returnsIn ?? "V1.x";

  const legacy = useLegacyModules(true);
  const settings = useBusinessSettings(hasSwitch ? undefined : null);

  if (hasSwitch && settings.status === "ready" && settings.advancedCrm) {
    return <>{children}</>;
  }

  // Fail closed while checking the business's legacy modules (never mount children before server answers).
  if (!legacy.known) {
    return (
      <div
        className="min-h-[40vh] flex items-center justify-center px-4 text-xs text-muted-foreground"
        data-v1-gate-loading="true"
      >
        <Loader2 className="h-4 w-4 animate-spin mr-2" />
        Checking workspace access…
      </div>
    );
  }

  if (legacy.modules.includes(moduleKey)) {
    const isReadOnly = spec?.legacyAccess !== "read-write";
    return (
      <div className="space-y-4" data-v1-legacy-module={moduleKey} data-v1-legacy-readonly={isReadOnly ? "true" : "false"}>
        <div
          role="status"
          className="mx-auto max-w-6xl rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Archive className="h-4 w-4 shrink-0 text-amber-500" />
            <p className="text-foreground/90">
              <span className="font-semibold">{label}:</span> Moved; coming back in {targetRelease}.{" "}
              {isReadOnly
                ? "Your existing records remain visible here in read-only mode so nothing is lost."
                : "Your existing workspace setup remains available."}
            </p>
          </div>
          <Link
            href="/app/command-center"
            className="inline-flex items-center gap-1 rounded-lg border border-border/60 bg-background/60 px-2.5 py-1 text-[11px] font-medium hover:bg-muted/60 transition-colors shrink-0"
          >
            <ArrowLeft className="h-3 w-3" />
            Back to Today
          </Link>
        </div>
        <div aria-readonly={isReadOnly || undefined}>
          {children}
        </div>
      </div>
    );
  }

  return <HiddenPlaceholder label={label} backHref="/app/command-center" />;
}

/**
 * Render `children` when the dormant feature flag is on; otherwise check the
 * per-business legacy-modules list (NAV-B-LEGACY-SERVER, fail closed) and
 * per-business switch (e.g. `advancedCrm`).
 *
 *   - Flag ON (dev default or build override): render children normally.
 *   - Flag OFF & per-business switch ON: render children normally.
 *   - Flag OFF & business has legacy records: render read-only view with
 *     "Moved; coming back in V1.x" notice.
 *   - Flag OFF & no legacy records: render friendly hidden placeholder without
 *     mounting children (so hidden screens do not fire mount fetches).
 */
export function DormantFeatureGate({ flag, moduleKey, label, returnsIn, children }: DormantFeatureGateProps) {
  if (isFeatureEnabled(flag)) {
    return <>{children}</>;
  }

  const resolvedKey = resolveModuleKey(flag, moduleKey);
  if (!resolvedKey) {
    return <HiddenPlaceholder label={label} backHref="/app/keyflow-command" />;
  }

  return (
    <LegacyCheckedGate moduleKey={resolvedKey} label={label} returnsIn={returnsIn}>
      {children}
    </LegacyCheckedGate>
  );
}
