"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { useOverlayLayer } from "@/components/ui/overlay-stack";
import {
  X,
  ChevronDown,
  Lock,
  Shield,
  Sparkles,
  LogOut,
  Layers,
} from "lucide-react";
import type { NavItem, NavSection } from "@/lib/nav-config";
import { NAV_ROUTE_LABELS } from "@/lib/semantic-routes";
import { navItemsForOperationsAccess, sectionsForOperationsAccess, useOperationsAccess } from "./operations-nav";
import { sectionsForKey } from "./key-nav";
import { useKeyEnabled } from "@/hooks/use-key-enabled";
import {
  partitionNavItemsForAdaptiveShell,
  partitionSectionsForAdaptiveShell,
  useAdaptiveWorkspaceShell,
} from "@/lib/adaptive-workspace-store";

interface MobileDrawerProps {
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pathname: string;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  visibleOperateSections: NavSection[];
  visibleBuildSections: NavSection[];
  visibleMoreNav: NavItem[];
  meNav: NavItem[];
  isSecondaryActive: (item: NavItem) => boolean;
  isFeatureLocked: (item: NavItem) => boolean;
  connectorAlertCount: number;
  isAdminUser: boolean;
  handleLogout: () => void;
  /** P241 R3: a sign-out is under way: the button says so and is disabled. */
  signingOut?: boolean;
}

function triggerHaptic() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(12);
  }
}

function MobileSection({
  section,
  isSecondaryActive,
  isFeatureLocked,
  connectorAlertCount,
  onNavigate,
}: {
  section: NavSection;
  isSecondaryActive: (item: NavItem) => boolean;
  isFeatureLocked: (item: NavItem) => boolean;
  connectorAlertCount: number;
  onNavigate: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="mt-2"
    >
      <div className="flex items-center gap-2 px-2 mb-1">
        <div className="w-3 h-[2px] rounded-full bg-gradient-to-r from-[hsl(var(--kf-accent2))] to-transparent" />
        {section.href ? (
          // A hub's section (NAV-A1): its heading opens the hub's own page.
          <Link
            href={section.href}
            onClick={onNavigate}
            className="text-[12px] font-semibold uppercase tracking-wider text-foreground/80 hover:text-foreground min-h-[44px] flex items-center focus-ring rounded"
          >
            {section.label}
          </Link>
        ) : (
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{section.label}</h3>
        )}
      </div>
      <div className="flex flex-col gap-px">
        {section.items.map((item) => {
          const Icon = item.icon;
          const active = isSecondaryActive(item);
          const showConnectorBadge =
            item.href === "/app/key-connect" && connectorAlertCount > 0;
          const isLocked = isFeatureLocked(item);
          if (isLocked) {
            return (
              <button
                key={item.href + item.label}
                type="button"
                aria-disabled="true"
                title="Unlock with upgrade"
                onClick={(e) => e.preventDefault()}
                className="flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-[13px] text-muted-foreground/40 cursor-not-allowed opacity-50"
              >
                <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                <span>{item.label}</span>
                <Lock className="w-3 h-3 ml-auto text-muted-foreground/40" />
              </button>
            );
          }
          return (
            <Link
              key={item.href + item.label}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-[13px] transition-all relative active:scale-[0.98]",
                active
                  ? "bg-gradient-to-r from-[hsl(var(--kf-accent1))]/8 to-[hsl(var(--kf-accent2))]/4 text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              {active && (
                <div
                  className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full"
                  style={{
                    background: "linear-gradient(180deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))",
                  }}
                />
              )}
              <Icon className={cn("w-[18px] h-[18px] flex-shrink-0", active && "text-[hsl(var(--kf-accent1))]")} />
              <span>{item.label}</span>
              {showConnectorBadge && (
                <span
                  className="ml-auto h-4 min-w-[16px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white animate-slow-pulse"
                  style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }}
                  aria-label={`${connectorAlertCount} connectors need attention`}
                >
                  {connectorAlertCount > 9 ? "9+" : connectorAlertCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </motion.div>
  );
}

export function MobileDrawer({
  mobileDrawerOpen,
  setMobileDrawerOpen,
  pathname,
  displayName,
  initials,
  avatarUrl,
  visibleOperateSections: operateSectionsIn,
  visibleBuildSections: buildSectionsIn,
  visibleMoreNav: moreNavIn,
  isSecondaryActive,
  isFeatureLocked,
  connectorAlertCount,
  isAdminUser,
  handleLogout,
  signingOut = false,
}: MobileDrawerProps) {
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [dormantExpanded, setDormantExpanded] = useState(false);
  // W7-WEB-OPS-SCOPE (D-40): no Purchasing entry for a member the server refuses operations; the cockpit stays (D-96).
  const operationsAccess = useOperationsAccess();
  const baseOperateSections = sectionsForOperationsAccess(operateSectionsIn, operationsAccess);
  const { enabled: keyEnabled } = useKeyEnabled();
  const baseBuildSections = sectionsForKey(sectionsForOperationsAccess(buildSectionsIn, operationsAccess), keyEnabled);
  const baseMoreNav = navItemsForOperationsAccess(moreNavIn, operationsAccess);

  // D01: Self-adapting global shell focus — keeps dormant platform capacity tucked away until turned on.
  const { plan: adaptivePlan, shellFocusActive } = useAdaptiveWorkspaceShell();
  const { activeSections: visibleOperateSections, dormantItems: dormantOperateItems } =
    partitionSectionsForAdaptiveShell(baseOperateSections, adaptivePlan, shellFocusActive);
  const { activeSections: visibleBuildSections, dormantItems: dormantBuildItems } =
    partitionSectionsForAdaptiveShell(baseBuildSections, adaptivePlan, shellFocusActive);
  const { activeItems: visibleMoreNav, dormantItems: dormantMoreItems } =
    partitionNavItemsForAdaptiveShell(baseMoreNav, adaptivePlan, shellFocusActive);
  const dormantShellItems: NavItem[] = [
    ...dormantOperateItems,
    ...dormantBuildItems,
    ...dormantMoreItems,
  ];

  useEffect(() => {
    const handler = () => {
      triggerHaptic();
      setMobileDrawerOpen(true);
    };
    window.addEventListener("kf:mobile-drawer-open", handler);
    return () => window.removeEventListener("kf:mobile-drawer-open", handler);
  }, [setMobileDrawerOpen]);

  const drawerRef = useRef<HTMLDivElement>(null);
  const closeDrawer = () => setMobileDrawerOpen(false);
  useOverlayLayer(mobileDrawerOpen, drawerRef, closeDrawer);

  if (!mobileDrawerOpen) return null;

  return (
    <div ref={drawerRef} className="md:hidden fixed inset-0 z-[var(--kf-z-modal)]" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={closeDrawer}
      />
      <motion.div
        initial={{ x: "-100%" }}
        animate={{ x: 0 }}
        exit={{ x: "-100%" }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        className="absolute left-0 top-0 bottom-0 w-72 pt-safe pb-safe border-r border-border/70 dark:border-white/[0.08] flex flex-col overflow-y-auto backdrop-blur-2xl"
        role="navigation"
        aria-label="Main navigation"
        style={{ background: "hsl(var(--kf-sidebar-bg) / 0.96)" }}
      >
        {/* Header with KEYFLOWOS Void × Aurora branding */}
        <div className="flex items-center justify-between px-3 py-3 border-b border-border/70 dark:border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <KeyHologramEntity size={30} state="idle" mood="amber" interactive={false} className="flex-shrink-0" />
            <div>
              <h1 className="text-sm font-bold tracking-[0.12em]">KEYFLOWOS</h1>
              <p className="text-[10px] text-muted-foreground uppercase tracking-[0.18em]">Menu</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close navigation menu"
            className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {displayName && (
          // NAV-A3 (BUG-118): the name opens the member's own account, not the business's profile.
          <Link
            href="/app/settings/profile"
            onClick={closeDrawer}
            className="px-3 py-2.5 border-b border-border flex items-center gap-2.5 hover:bg-muted transition-colors min-h-[44px]"
          >
            {avatarUrl ? (
              <Image src={avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" width={28} height={28} unoptimized />
            ) : (
              <div
                className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold text-white flex-shrink-0"
                style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }}
              >
                {initials}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{displayName}</p>
              {/* NAV-A3 review MAJOR-1: on a phone the header's account menu is hidden; this is "My account". */}
              <p className="text-xs text-muted-foreground truncate">My account</p>
            </div>
            <ChevronDown className="w-3 h-3 text-muted-foreground -rotate-90" aria-hidden="true" />
          </Link>
        )}

        <div className="flex-1 py-2 px-2">
          {/* Primary KEY Center Entry (gated on keyEnabled so KEY_DISABLED hides it cleanly) */}
          {keyEnabled && (
            <Link
              href="/app/key/void"
              onClick={closeDrawer}
              className={cn(
                "flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition-all relative active:scale-[0.98] mb-2 border",
                pathname.startsWith("/app/key/void")
                  ? "border-orange-400/50 bg-gradient-to-r from-orange-500/18 to-teal-500/14 text-foreground shadow-[0_0_24px_-10px_rgba(249,115,22,0.5)]"
                  : "border-teal-400/30 bg-gradient-to-r from-teal-500/10 to-orange-500/8 text-foreground hover:border-orange-400/40",
              )}
            >
              <span className="h-2 w-2 rounded-full bg-gradient-to-r from-orange-400 to-teal-400 flex-shrink-0" aria-hidden="true" />
              <span>Talk to KEY</span>
              <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-teal-500 dark:text-teal-300">KEYFLOWOS</span>
            </Link>
          )}

          {/* Cockpit link. Straight to /app/command-center: /app/keyflow-command
              is a redirect stub to it, so the stub's path is never the one the
              user is on and the active state keys on the cockpit's own path.
              Label under decision D-09 — see NAV_ROUTE_LABELS. */}
          <Link
            href="/app/command-center"
            onClick={closeDrawer}
            className={cn(
              "flex items-center gap-2.5 px-2.5 py-2.5 min-h-[44px] rounded-lg text-sm transition-colors relative active:scale-[0.98] mb-2",
              (pathname === "/app" ||
                pathname.startsWith("/app/command-center") ||
                pathname.startsWith("/app/control-tower")) &&
                "bg-gradient-to-r from-[hsl(var(--kf-accent1))]/10 to-[hsl(var(--kf-accent2))]/5 text-foreground font-medium"
            )}
          >
            {(pathname === "/app" ||
              pathname.startsWith("/app/command-center") ||
              pathname.startsWith("/app/control-tower")) && (
              <div
                className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-full"
                style={{
                  background: "linear-gradient(180deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))",
                }}
              />
            )}
            <Sparkles className="w-[18px] h-[18px] text-[hsl(var(--kf-accent1))] flex-shrink-0" aria-hidden="true" />
            <span>{NAV_ROUTE_LABELS["/app/command-center"]}</span>
          </Link>

          {/* The hubs' screens (NAV-A1): each hub heading opens the hub */}
          <AnimatePresence>
            {visibleOperateSections.map((section, i) => (
              <motion.div
                key={section.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <MobileSection
                  section={section}
                  isSecondaryActive={isSecondaryActive}
                  isFeatureLocked={isFeatureLocked}
                  connectorAlertCount={connectorAlertCount}
                  onNavigate={closeDrawer}
                />
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Everything else */}
          <AnimatePresence>
            {visibleBuildSections.map((section, i) => (
              <motion.div
                key={section.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: (visibleOperateSections.length + i) * 0.05 }}
              >
                <MobileSection
                  section={section}
                  isSecondaryActive={isSecondaryActive}
                  isFeatureLocked={isFeatureLocked}
                  connectorAlertCount={connectorAlertCount}
                  onNavigate={closeDrawer}
                />
              </motion.div>
            ))}
          </AnimatePresence>

          {/* MORE — dormant modules */}
          {visibleMoreNav.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setMoreExpanded((v) => !v)}
                className="flex items-center gap-1.5 px-2 min-h-[44px] text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors w-full"
              >
                <div className="w-3 h-[2px] rounded-full bg-gradient-to-r from-[hsl(var(--kf-accent2))] to-transparent" />
                <span>More</span>
                <ChevronDown
                  className={cn(
                    "w-3.5 h-3.5 ml-auto transition-transform",
                    moreExpanded && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </button>
              <AnimatePresence>
                {moreExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col gap-px mt-1">
                      {visibleMoreNav.map((item) => {
                        const Icon = item.icon;
                        const active = isSecondaryActive(item);
                        return (
                          <Link
                            key={item.href + item.label}
                            href={item.href}
                            onClick={closeDrawer}
                            className={cn(
                              "flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-all opacity-70 hover:opacity-100 active:scale-[0.98]",
                              active && "opacity-100 bg-gradient-to-r from-[hsl(var(--kf-accent1))]/8 to-[hsl(var(--kf-accent2))]/4 text-foreground font-medium"
                            )}
                          >
                            <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* D01 — Dormant platform capacity tucked until expanded or customized */}
          {shellFocusActive && dormantShellItems.length > 0 && (
            <div className="mt-2 pt-2 border-t border-dashed border-border/60" data-testid="mobile-dormant-section">
              <button
                type="button"
                data-testid="mobile-dormant-toggle"
                onClick={() => setDormantExpanded((v) => !v)}
                className="flex items-center gap-1.5 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80 hover:text-foreground transition-colors w-full"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Dormant capacity ({dormantShellItems.length})</span>
                <ChevronDown
                  className={cn(
                    "w-3 h-3 ml-auto transition-transform",
                    dormantExpanded && "rotate-180"
                  )}
                />
              </button>
              {dormantExpanded && (
                <div className="flex flex-col gap-px mt-1" data-testid="mobile-dormant-list">
                  {dormantShellItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={`mobile-dormant-${item.href}-${item.label}`}
                        href={item.href}
                        onClick={closeDrawer}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-muted-foreground/75 hover:text-foreground hover:bg-muted/40 transition-colors"
                      >
                        <Icon className="w-[18px] h-[18px] flex-shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                  <Link
                    href="/app/workspace"
                    onClick={closeDrawer}
                    className="mt-1 px-2.5 py-2 text-[12px] font-medium text-primary hover:underline"
                  >
                    Customize active workspace →
                  </Link>
                </div>
              )}
            </div>
          )}

          <div className="h-px bg-gradient-to-r from-transparent via-border to-transparent my-2" />

          {isAdminUser && (
            <Link
              href="/admin"
              onClick={closeDrawer}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-all active:scale-[0.98]"
            >
              <Shield className="w-[18px] h-[18px] flex-shrink-0" />
              <span>Owner Console</span>
            </Link>
          )}
        </div>

        <div className="mt-auto px-2 pb-4 space-y-1 border-t border-border pt-2">
          <div className="flex items-center justify-between px-2">
            <ThemeToggle />
          </div>
          <button
            onClick={() => { void handleLogout(); }}
            disabled={signingOut}
            aria-busy={signingOut || undefined}
            className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-muted-foreground hover:text-foreground hover:bg-muted transition-all w-full active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait"
          >
            <LogOut className="w-4 h-4" />
            {signingOut ? "Signing out…" : "Log Out"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
