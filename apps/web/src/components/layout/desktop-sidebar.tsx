"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  Shield,
  X,
  Lock,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  User,
  Layers,
} from "lucide-react";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { hubNav, isHubPage } from "@/lib/nav-config";
import { NAV_ROUTE_LABELS } from "@/lib/semantic-routes";
import type { HubNavItem, NavItem, NavSection, DrawerSurface } from "@/lib/nav-config";
import { navItemsForOperationsAccess, sectionsForOperationsAccess, useOperationsAccess } from "./operations-nav";
import { sectionsForDesktopMore } from "./key-nav";
import {
  partitionHubsForAdaptiveShell,
  partitionNavItemsForAdaptiveShell,
  partitionSectionsForAdaptiveShell,
  useAdaptiveWorkspaceShell,
} from "@/lib/adaptive-workspace-store";

interface DesktopSidebarProps {
  drawerSurface: DrawerSurface;
  setDrawerSurface: React.Dispatch<React.SetStateAction<DrawerSurface>>;
  isPrimaryActive: (hub: HubNavItem) => boolean;
  /** The hubs this member is shown (NAV-A1); every hub when the shell passes none. */
  visibleHubs?: HubNavItem[];
  visibleOperateSections: NavSection[];
  visibleBuildSections: NavSection[];
  visibleMoreNav: NavItem[];
  meNav: NavItem[];
  isSecondaryActive: (item: NavItem) => boolean;
  isFeatureLocked: (item: NavItem) => boolean;
  connectorAlertCount: number;
  isAdminUser: boolean;
}

/* ─── Flow Connector SVG ─── */
function FlowConnector({ active }: { active: boolean }) {
  return (
    <svg
      className={cn("absolute -right-[1px] top-1/2 -translate-y-1/2 w-3 h-8 transition-opacity duration-300", active ? "opacity-100" : "opacity-0")}
      viewBox="0 0 12 32"
      fill="none"
    >
      <path
        d="M0 16 Q6 12, 12 8"
        stroke="url(#flowLine)"
        strokeWidth="1.5"
        fill="none"
        className={active ? "animate-flow-line" : ""}
      />
      <path
        d="M0 16 Q6 20, 12 24"
        stroke="url(#flowLine)"
        strokeWidth="1.5"
        fill="none"
        className={active ? "animate-flow-line" : ""}
        style={{ animationDelay: "0.5s" }}
      />
      <defs>
        <linearGradient id="flowLine" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="hsl(var(--kf-accent1))" />
          <stop offset="100%" stopColor="hsl(var(--kf-accent2))" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/* ─── Rail Active Indicator ─── */
function RailIndicator({ active }: { active: boolean }) {
  return (
    <motion.div
      layoutId="rail-indicator"
      className={cn(
        "absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 rounded-r-full",
        active ? "opacity-100" : "opacity-0"
      )}
      style={{
        background: "linear-gradient(180deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))",
        boxShadow: "0 0 8px hsl(var(--kf-accent1) / 0.5)",
      }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
    />
  );
}

function DrawerSection({
  section,
  isSecondaryActive,
  isFeatureLocked,
  connectorAlertCount,
}: {
  section: NavSection;
  isSecondaryActive: (item: NavItem) => boolean;
  isFeatureLocked: (item: NavItem) => boolean;
  connectorAlertCount: number;
}) {
  return (
    <div className="mb-3">
      <div className="flex items-center gap-2 px-2 mb-1.5">
        <div className="w-3 h-[2px] rounded-full bg-gradient-to-r from-[hsl(var(--kf-accent2))] to-transparent" />
        {section.href ? (
          // A hub's section: its heading opens the hub's own page.
          <Link
            href={section.href}
            className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground focus-ring rounded"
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
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-muted-foreground/40 cursor-not-allowed opacity-50 hover:opacity-70 transition-opacity group"
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span>{item.label}</span>
                <Lock className="w-3 h-3 ml-auto text-muted-foreground/40" />
              </button>
            );
          }
          return (
            <Link
              key={item.href + item.label}
              href={item.href}
              className={cn(
                "flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors relative group",
                active
                  ? "bg-gradient-to-r from-[hsl(var(--kf-accent1))]/8 to-[hsl(var(--kf-accent2))]/4 text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              )}
            >
              {active && (
                <div
                  className="absolute left-0 top-0.5 bottom-0.5 w-[3px] rounded-r-full"
                  style={{
                    background: "linear-gradient(180deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))",
                    boxShadow: "0 0 6px hsl(var(--kf-accent1) / 0.4)",
                  }}
                />
              )}
              <Icon className={cn("w-4 h-4 flex-shrink-0 transition-transform group-hover:scale-110", active && "text-[hsl(var(--kf-accent1))]")} />
              <span>{item.label}</span>
              {showConnectorBadge && (
                <span
                  className="ml-auto h-4 min-w-[16px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white animate-slow-pulse"
                  style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }}
                  title={`${connectorAlertCount} connector${connectorAlertCount === 1 ? "" : "s"} need${connectorAlertCount === 1 ? "s" : ""} attention`}
                  aria-label={`${connectorAlertCount} connectors need attention`}
                >
                  {connectorAlertCount > 9 ? "9+" : connectorAlertCount}
                </span>
              )}
              {active && !showConnectorBadge && (
                <ChevronRight className="w-3 h-3 ml-auto text-muted-foreground/40" />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function MeDrawer({
  meNav,
  isSecondaryActive,
  onClose,
}: {
  meNav: NavItem[];
  isSecondaryActive: (item: NavItem) => boolean;
  onClose: () => void;
}) {
  return (
    <motion.div
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: -20, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="w-[220px] border-r border-border h-full flex flex-col overflow-hidden"
      style={{ background: "hsl(var(--kf-sidebar-bg) / 0.85)" }}
    >
      <div className="px-3 py-3 border-b border-border/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-1 h-4 rounded-full bg-gradient-to-b from-[hsl(var(--kf-accent2))] to-[hsl(var(--kf-accent1))]" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Me
          </h2>
        </div>
        <button
          onClick={onClose}
          className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
          aria-label="Close menu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto py-1.5 px-1.5">
        <div className="flex flex-col gap-px">
          {meNav.map((item) => {
            const Icon = item.icon;
            const active = isSecondaryActive(item);
            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors relative",
                  active
                    ? "bg-gradient-to-r from-[hsl(var(--kf-accent1))]/8 to-[hsl(var(--kf-accent2))]/4 text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                )}
              >
                {active && (
                  <div
                    className="absolute left-0 top-0.5 bottom-0.5 w-[3px] rounded-r-full"
                    style={{
                      background: "linear-gradient(180deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))",
                    }}
                  />
                )}
                <Icon className={cn("w-4 h-4 flex-shrink-0", active && "text-[hsl(var(--kf-accent1))]")} />
                <span>{item.label}</span>
                {active && (
                  <ChevronRight className="w-3 h-3 ml-auto text-muted-foreground/40" />
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}

export function DesktopSidebar({
  drawerSurface,
  setDrawerSurface,
  isPrimaryActive,
  visibleHubs: visibleHubsIn = hubNav,
  visibleOperateSections: operateSectionsIn,
  visibleBuildSections: buildSectionsIn,
  visibleMoreNav: moreNavIn,
  meNav,
  isSecondaryActive,
  isFeatureLocked,
  connectorAlertCount,
  isAdminUser,
}: DesktopSidebarProps) {
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [dormantExpanded, setDormantExpanded] = useState(false);
  const pathname = usePathname() ?? "";
  // W7-WEB-OPS-SCOPE (D-40): no Purchasing entry for a member the server refuses operations; the cockpit stays (D-96).
  const operationsAccess = useOperationsAccess();
  const baseOperateSections = sectionsForOperationsAccess(operateSectionsIn, operationsAccess);
  // KEY-JOURNEY-K (D-402 (7)): no KEY section in the desktop More menu, KEY on or off (off was D-368's rule).
  const baseBuildSections = sectionsForDesktopMore(sectionsForOperationsAccess(buildSectionsIn, operationsAccess));
  const baseMoreNav = navItemsForOperationsAccess(moreNavIn, operationsAccess);

  // D01: Self-adapting global shell focus — keeps dormant platform capacity tucked away until turned on.
  const { plan: adaptivePlan, shellFocusActive } = useAdaptiveWorkspaceShell();
  const { activeHubs: visibleHubs, dormantHubs } = partitionHubsForAdaptiveShell(
    visibleHubsIn,
    adaptivePlan,
    shellFocusActive,
    isPrimaryActive,
  );
  const { activeSections: visibleOperateSections, dormantItems: dormantOperateItems } =
    partitionSectionsForAdaptiveShell(baseOperateSections, adaptivePlan, shellFocusActive);
  const { activeSections: visibleBuildSections, dormantItems: dormantBuildItems } =
    partitionSectionsForAdaptiveShell(baseBuildSections, adaptivePlan, shellFocusActive);
  const { activeItems: visibleMoreNav, dormantItems: dormantMoreItems } =
    partitionNavItemsForAdaptiveShell(baseMoreNav, adaptivePlan, shellFocusActive);
  const dormantShellItems: NavItem[] = [
    ...dormantHubs.map((h) => ({ label: h.label, href: h.href, icon: h.icon })),
    ...dormantOperateItems,
    ...dormantBuildItems,
    ...dormantMoreItems,
  ];

  return (
    <aside
      role="navigation"
      aria-label="Main navigation"
      className="hidden md:flex h-full"
    >
      {/* ─── Primary Rail (Obsidian Void × Sovereign Aurora) ─── */}
      <div
        className="w-[76px] flex flex-col items-center border-r border-border/70 dark:border-white/[0.07] h-full py-3 px-1 gap-1 flex-shrink-0 relative overflow-y-auto backdrop-blur-2xl"
        style={{ background: "hsl(var(--kf-sidebar-bg) / 0.94)" }}
      >
        {/* KEYFLOWOS Home Mark — straight to Today */}
        <Link
          href="/app/command-center"
          className="h-11 w-11 min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center flex-shrink-0 mb-2.5 relative group hover:bg-white/[0.05] transition-colors"
          title={`KEYFLOWOS — ${NAV_ROUTE_LABELS["/app/command-center"]}`}
        >
          <KeyHologramEntity size={34} state="idle" mood="amber" interactive={false} className="group-hover:scale-105 transition-transform" />
        </Link>

        {/* Subtle aurora divider */}
        <div className="w-8 h-[1px] bg-gradient-to-r from-transparent via-orange-500/30 to-teal-400/30 mb-1" />

        {/* The hubs (NAV-A1, D-150): plain labels under each icon. */}
        {visibleHubs.map((hub) => {
          const Icon = hub.icon;
          const isActive = isPrimaryActive(hub);
          return (
            <Link
              key={hub.id}
              href={hub.href}
              className={cn(
                "w-[66px] min-h-[48px] py-1 px-1 rounded-xl flex flex-col items-center justify-center transition-all relative group focus-ring",
                isActive
                  ? "text-foreground dark:text-[#faf8f5] bg-primary/10 dark:bg-white/[0.06]"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40 dark:hover:bg-white/[0.04]",
              )}
              aria-label={hub.label}
              aria-current={isActive ? (isHubPage(hub, pathname) ? "page" : "true") : undefined}
              onClick={() => setDrawerSurface(null)}
            >
              <RailIndicator active={isActive} />
              <Icon className={cn("w-[18px] h-[18px] transition-transform group-hover:scale-110", isActive && "text-primary")} aria-hidden="true" />
              <span className="mt-0.5 text-[10.5px] leading-tight font-medium text-center truncate max-w-[60px]">{hub.label}</span>
            </Link>
          );
        })}

        <div className="w-8 h-[1px] bg-gradient-to-r from-transparent via-border to-transparent my-1" />

        {/* D-404 (1): no KEY link on the rail; KEY opens from the header button or Ctrl+J / Cmd+J (D-263, journey K2). */}

        {(
          [
            { surface: "operate" as const, label: "More", Icon: LayoutGrid },
            { surface: "me" as const, label: "Me", Icon: User },
          ]
        ).map(({ surface, label, Icon }) => {
          const open = drawerSurface === surface;
          return (
            <button
              key={surface}
              type="button"
              onClick={() => setDrawerSurface((prev) => (prev === surface ? null : surface))}
              className={cn(
                "w-[66px] min-h-[44px] py-1 px-1 rounded-xl flex flex-col items-center justify-center transition-all relative group focus-ring",
                open
                  ? "text-foreground bg-primary/10 dark:bg-white/[0.07]"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40 dark:hover:bg-white/[0.04]",
              )}
              aria-label={label}
              aria-expanded={open}
            >
              <RailIndicator active={open} />
              <FlowConnector active={open} />
              <Icon className={cn("w-[18px] h-[18px]", open && "text-primary")} aria-hidden="true" />
              <span className="mt-0.5 text-[10.5px] leading-tight font-medium">{label}</span>
            </button>
          );
        })}

        <div className="mt-auto flex flex-col items-center gap-1 pt-2">
          {/* Divider */}
          <div className="w-8 h-[1px] bg-gradient-to-r from-transparent via-border to-transparent mb-1" />
          
          {isAdminUser && (
            <Link
              href="/admin"
              className="w-10 h-10 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-teal-400 hover:text-teal-300 bg-teal-500/10 border border-teal-400/20 hover:bg-teal-500/15 transition-colors relative group"
              title="Owner Console"
            >
              <Shield className="w-[18px] h-[18px] transition-transform group-hover:scale-110" />
            </Link>
          )}
          <ThemeToggle />
        </div>
      </div>

      {/* ─── ME DRAWER ─── */}
      <AnimatePresence>
        {drawerSurface === "me" && (
          <MeDrawer
            meNav={meNav}
            isSecondaryActive={isSecondaryActive}
            onClose={() => setDrawerSurface(null)}
          />
        )}
      </AnimatePresence>

      {/* ─── OPERATE / BUILD DRAWER ─── */}
      <AnimatePresence>
        {(drawerSurface === "operate" || drawerSurface === "build") && (
          <motion.div
            role="region"
            aria-label={drawerSurface === "operate" ? "More" : "Build"}
            initial={{ x: -20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -20, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className="w-[220px] border-r border-border h-full flex flex-col overflow-hidden"
            style={{ background: "hsl(var(--kf-sidebar-bg) / 0.85)" }}
          >
            {/* Header with flow line */}
            <div className="px-3 py-3 border-b border-border/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-1 h-4 rounded-full bg-gradient-to-b from-[hsl(var(--kf-accent2))] to-[hsl(var(--kf-accent1))]" />
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {drawerSurface === "operate" ? "More" : "Build"}
                </h2>
              </div>
              <button
                onClick={() => setDrawerSurface(null)}
                className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                aria-label="Close menu"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto py-2 px-1.5">
              {drawerSurface === "operate" && visibleOperateSections.map((section) => (
                <DrawerSection
                  key={section.id}
                  section={section}
                  isSecondaryActive={isSecondaryActive}
                  isFeatureLocked={isFeatureLocked}
                  connectorAlertCount={connectorAlertCount}
                />
              ))}

              {/* More holds every section: the hubs' screens above, everything else below. */}
              {(drawerSurface === "operate" || drawerSurface === "build") && (
                <>
                  {visibleBuildSections.map((section) => (
                    <DrawerSection
                      key={section.id}
                      section={section}
                      isSecondaryActive={isSecondaryActive}
                      isFeatureLocked={isFeatureLocked}
                      connectorAlertCount={connectorAlertCount}
                    />
                  ))}

                  {/* More — collapsible dormant modules */}
                  {visibleMoreNav.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-border/40">
                      <button
                        onClick={() => setMoreExpanded((v) => !v)}
                        className="w-full flex items-center justify-between px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 hover:text-muted-foreground transition-colors"
                      >
                        <span>More</span>
                        <ChevronDown
                          className={cn(
                            "w-3 h-3 transition-transform",
                            moreExpanded && "rotate-180"
                          )}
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
                                    className={cn(
                                      "flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors opacity-70 hover:opacity-100",
                                      active
                                        ? "bg-gradient-to-r from-[hsl(var(--kf-accent1))]/8 to-[hsl(var(--kf-accent2))]/4 text-foreground font-medium opacity-100"
                                        : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
                                    )}
                                  >
                                    <Icon className="w-4 h-4 flex-shrink-0" />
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

                  {/* D01 — Dormant platform capacity (tucked cleanly until user expands or customizes) */}
                  {shellFocusActive && dormantShellItems.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-dashed border-border/60" data-testid="sidebar-dormant-section">
                      <button
                        type="button"
                        data-testid="sidebar-dormant-toggle"
                        onClick={() => setDormantExpanded((v) => !v)}
                        className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80 hover:text-foreground transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Layers className="w-3 h-3" />
                          Dormant capacity ({dormantShellItems.length})
                        </span>
                        <ChevronDown
                          className={cn(
                            "w-3 h-3 transition-transform",
                            dormantExpanded && "rotate-180"
                          )}
                        />
                      </button>
                      {dormantExpanded && (
                        <div className="flex flex-col gap-px mt-1" data-testid="sidebar-dormant-list">
                          {dormantShellItems.map((item) => {
                            const Icon = item.icon;
                            return (
                              <Link
                                key={`dormant-${item.href}-${item.label}`}
                                href={item.href}
                                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] text-muted-foreground/75 hover:text-foreground hover:bg-muted/40 transition-colors"
                              >
                                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>{item.label}</span>
                              </Link>
                            );
                          })}
                          <Link
                            href="/app/workspace"
                            className="mt-1 px-2.5 py-1.5 text-[11px] font-medium text-primary hover:underline"
                          >
                            Customize active workspace →
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
