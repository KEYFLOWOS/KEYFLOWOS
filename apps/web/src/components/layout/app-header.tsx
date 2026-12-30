"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { NewEntityMenu } from "./new-entity-menu";
import { BusinessSwitcher } from "./business-switcher";
import { openKey } from "@/components/key/key-agent";
import { useKeyEnabled } from "@/hooks/use-key-enabled";
import { getCachedUser } from "@/lib/workspace";
import { getNotificationIcon, getNotificationLink, relativeTime } from "@/lib/notifications";
import type { AppNotification } from "@/lib/notifications";
import type { CopilotModule } from "@/components/key/chat";
import type { ModuleLevels } from "@/lib/nav-config";
import {
  Menu,
  Search,
  ChevronDown,
  Plus,
  X,
  User,
  Settings,
  Shield,
  LogOut,
  Calculator,
  Bell,
} from "lucide-react";

interface AppHeaderProps {
  setMobileDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  copilotModule: CopilotModule;
  addMenuOpen: boolean;
  setAddMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notifications: AppNotification[];
  unreadCount: number;
  notifOpen: boolean;
  setNotifOpen: React.Dispatch<React.SetStateAction<boolean>>;
  notifRef: React.RefObject<HTMLDivElement | null>;
  markAllRead: () => Promise<void>;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  isAdminUser: boolean;
  userMenuOpen: boolean;
  setUserMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  userMenuRef: React.RefObject<HTMLDivElement | null>;
  handleLogout: () => void;
  /** P241 R3: a sign-out is under way: the menu's item says so and is disabled. */
  signingOut?: boolean;
  /** The shell's answer to my-access (useAppLayout's moduleLevels), for the New menu's doors; null when unknown. */
  moduleLevels?: ModuleLevels;
}

/* ─── Typing placeholder for KEY search ─── */
// The same list every render (it is the effect's input; at module scope, as the hooks lint asks).
const KEY_SEARCH_PHRASES = [
  "Ask KEY anything...",
  "What should I focus on?",
  "Why is cash slow?",
  "Fill my calendar",
  "Draft a follow-up",
];

function KEYSearchPlaceholder() {
  const [index, setIndex] = useState(0);
  const [text, setText] = useState(KEY_SEARCH_PHRASES[0]);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const current = KEY_SEARCH_PHRASES[index];
    const speed = isDeleting ? 30 : 80;
    let pauseTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      if (!isDeleting) {
        if (text.length < current.length) {
          setText(current.slice(0, text.length + 1));
        } else {
          pauseTimer = setTimeout(() => setIsDeleting(true), 2000);
        }
      } else {
        if (text.length > 0) {
          setText(text.slice(0, -1));
        } else {
          setIsDeleting(false);
          setIndex((i) => (i + 1) % KEY_SEARCH_PHRASES.length);
        }
      }
    }, speed);
    return () => {
      clearTimeout(timer);
      if (pauseTimer !== undefined) clearTimeout(pauseTimer);
    };
  }, [text, isDeleting, index]);

  return (
    <span className="truncate">
      {text}
      <span className="inline-block w-[1px] h-3.5 bg-[hsl(var(--kf-accent2))] ml-0.5 animate-pulse" aria-hidden="true" />
    </span>
  );
}

export function AppHeader({
  setMobileDrawerOpen,
  addMenuOpen,
  setAddMenuOpen,
  notifications,
  unreadCount,
  notifOpen,
  setNotifOpen,
  notifRef,
  markAllRead,
  displayName,
  initials,
  avatarUrl,
  isAdminUser,
  userMenuOpen,
  setUserMenuOpen,
  userMenuRef,
  handleLogout,
  signingOut = false,
  moduleLevels = null,
}: AppHeaderProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  // KEY's door (journey K: "KEY opens only from the header button, on phones
  // too, or Cmd/Ctrl+J"). app/app/layout.tsx mounts KeyAgent, which answers
  // it, everywhere but onboarding, so the door is not shown there. Nor under
  // the server's KEY_DISABLED, nor until /identity/me has said KEY is on
  // (SWP-KEY-SHELL-SMOKE: a KEY-disabled business never sees the door flash).
  const { enabled: keyEnabled } = useKeyEnabled();
  const showKeyDoor = keyEnabled && !pathname?.startsWith("/app/onboarding");
  const isOnVoid = pathname === "/app/key/void" || Boolean(pathname?.startsWith("/app/key/void/"));

  useEffect(() => {
    if (!showKeyDoor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "v" || e.key === "V")) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        router.push("/app/key/void");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, showKeyDoor]);


  return (
    <header
      // The header layer (app/globals.css): the header is the stacking context
      // of every menu it opens, so this layer is theirs: over the page, its
      // floating buttons and bottom action bars, and the phone's bottom bar;
      // under sheets, drawers and dialogs (BUG-041). A page's own dropdown
      // click-catcher (the popover layer) and dialog backdrop (the modal
      // layer) are over it (LAY-CR-2, FU-OVERLAY-LAYER-TABLE). Inside the
      // header, menus and their backdrops stack locally (z-10, z-20).
      className="min-h-14 pt-safe border-b border-border/70 dark:border-white/[0.07] px-3 md:px-5 flex items-center justify-between flex-shrink-0 z-[var(--kf-z-header)] relative"
      style={{
        background: "hsl(var(--kf-header-bg))",
      }}
    >
      {/* Whisper-thin Solar-Amber to Sovereign-Teal aurora hairline */}
      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-orange-500/35 to-teal-400/30" />

      {/* The left group may shrink below its content (min-w-0): the header sits
          in the shell's overflow-hidden root, so a left group as wide as its
          content (the whole wordmark, Ask KEY, the KEY bar's typing text)
          would push Search, New and Notifications off a phone's screen, where
          nobody can reach them (LAY-CR-1). The logo gives way first. */}
      <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 flex-1 min-w-0 overflow-hidden">
        {/* Mobile hamburger */}
        <button
          onClick={() => setMobileDrawerOpen(true)}
          className="md:hidden p-1.5 sm:p-2 -ml-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted dark:hover:bg-white/[0.06] transition-colors min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Mobile logo: hidden on narrow phones when Ask KEY already shows the KEY emblem so header never overflows */}
        <div className={cn("md:hidden items-center gap-2 min-w-0 overflow-hidden", showKeyDoor ? "hidden sm:flex" : "flex max-[359px]:hidden flex-1")}>
          <KeyHologramEntity size={26} state="idle" mood="amber" interactive={false} className="flex-shrink-0" />
          <span className="hidden sm:block text-sm font-bold tracking-[0.12em] truncate">KEYFLOWOS</span>
        </div>

        {/* KEY Dynamic Command Pill (Ask KEY — opens chat drawer, ⌘J; hidden when already inside KEY Void center) */}
        {showKeyDoor && !isOnVoid && (
          <motion.button
            type="button"
            aria-label="Ask KEY"
            title="Ask KEY (⌘J)"
            onClick={() => openKey({ mode: "chat" })}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            className={cn(
              "flex shrink min-w-0 md:flex-1 md:max-w-xl min-h-[40px] sm:min-h-[44px] md:min-h-0 items-center gap-1.5 sm:gap-2 md:gap-2.5 rounded-full border px-2.5 sm:px-3 md:px-4 py-1.5 text-sm transition-all cursor-pointer relative overflow-hidden",
              searchFocused
                ? "border-orange-500/45 bg-muted/40 dark:bg-white/[0.07] shadow-[0_0_28px_-8px_rgba(249,115,22,0.35)]"
                : "border-border/70 dark:border-white/[0.1] bg-muted/25 dark:bg-white/[0.04] hover:border-orange-400/35 hover:bg-muted/40 dark:hover:bg-white/[0.07]"
            )}
          >
            {searchFocused && (
              <div className="absolute inset-0 rounded-full opacity-20 bg-gradient-to-r from-orange-500 via-transparent to-teal-400" />
            )}
            <KeyHologramEntity size={20} state="idle" mood="amber" interactive={false} className="relative z-10 flex-shrink-0" />
            <span className="md:hidden relative z-10 text-xs font-semibold text-foreground whitespace-nowrap truncate">Ask KEY</span>
            <span className="hidden md:block text-muted-foreground relative z-10 truncate text-left flex-1 text-xs">
              <KEYSearchPlaceholder />
            </span>
            <kbd className="hidden md:inline relative z-10 ml-auto px-1.5 py-0.5 rounded-md bg-muted/70 dark:bg-white/[0.06] border border-border/60 dark:border-white/[0.09] text-[10px] font-mono shrink-0 text-muted-foreground">
              ⌘J
            </kbd>
          </motion.button>
        )}

        {/* 1-Tap Return to KEY Center (shown on sm+ whenever away from KEY center so 390px mobile headers stay uncluttered) */}
        {showKeyDoor && !isOnVoid && (
          <Link
            href="/app/key/void"
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-teal-700 dark:text-teal-200 hover:border-orange-400/45 hover:bg-orange-500/12 transition-all shrink-0 whitespace-nowrap"
            title="Talk to KEY (Alt+V)"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-teal-400 shrink-0" aria-hidden="true" />
            <span>← KEY</span>
          </Link>
        )}

        {/* Command Palette Button */}
        <button
          onClick={() =>
            window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { mode: "palette" } }))
          }
          className="hidden md:flex items-center gap-1.5 rounded-full border border-border/70 dark:border-white/[0.09] bg-muted/20 dark:bg-white/[0.03] px-3 py-1.5 text-xs text-muted-foreground hover:border-teal-400/35 hover:text-foreground transition-all shrink-0"
          title="Command palette (⌘K)"
        >
          <Search className="w-3.5 h-3.5" />
          <kbd className="px-1 py-0.5 rounded bg-muted/70 dark:bg-white/[0.06] border border-border/50 dark:border-white/[0.08] text-[10px] font-mono">⌘K</kbd>
        </button>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Mobile search */}
        <button
          onClick={() =>
            window.dispatchEvent(new CustomEvent("kf:open-key", { detail: { mode: "palette" } }))
          }
          className="lg:hidden p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
          aria-label="Search"
        >
          <Search className="w-5 h-5" />
        </button>

        {/* New Entity Button */}
        <div className="relative">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setAddMenuOpen((v) => !v)}
            className="kf-btn-glow inline-flex items-center justify-center gap-1.5 !px-2.5 !py-1.5 !text-xs !rounded-xl min-w-[44px] min-h-[44px] sm:min-w-0 md:min-h-0"
            title="New (⌘N)"
            aria-label="New"
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">New</span>
            <kbd className="hidden sm:inline px-1 py-0.5 rounded bg-black/20 text-[9px] font-mono">⌘N</kbd>
          </motion.button>
          <AnimatePresence>
            {addMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
              >
                <NewEntityMenu onClose={() => setAddMenuOpen(false)} levels={moduleLevels} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => { setNotifOpen((v) => !v); }}
            className={cn(
              "relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors",
              unreadCount > 0 && "text-[hsl(var(--kf-accent1))]"
            )}
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 h-3.5 w-3.5 rounded-full text-[9px] font-bold flex items-center justify-center text-white animate-slow-pulse" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }}>
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>
          <AnimatePresence>
            {notifOpen && (
              <>
                <div className="fixed inset-0 z-10 md:hidden bg-black/40" onClick={() => setNotifOpen(false)} aria-hidden="true" />
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  className="fixed inset-x-0 bottom-0 top-auto md:absolute md:right-0 md:left-auto md:bottom-auto md:top-full mt-0 md:mt-2 w-full md:w-80 max-h-[70dvh] md:max-h-96 overflow-y-auto rounded-t-2xl md:rounded-xl border border-border bg-card/95 backdrop-blur-xl shadow-xl z-20"
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border sticky top-0 bg-card z-10">
                    <span className="text-sm font-semibold">Notifications</span>
                    <div className="flex items-center gap-3">
                      {unreadCount > 0 && (
                        <button onClick={markAllRead} className="text-xs hover:underline text-gradient-key min-h-[44px] md:min-h-0 flex items-center">
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Close notifications"
                        className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-sm text-muted-foreground">No notifications yet</div>
                  ) : (
                    notifications.slice(0, 20).map((n) => {
                      const notifLink = getNotificationLink(n);
                      const NotifIcon = getNotificationIcon(n);
                      const itemClass = cn(
                        "block px-4 py-3 border-b border-border last:border-0 hover:bg-muted/50 transition-colors active:bg-muted/70",
                        !n.read && "bg-gradient-to-r from-[hsl(var(--kf-accent1)/0.03)] to-transparent",
                        notifLink && "cursor-pointer"
                      );
                      const content = (
                        <div className="flex items-start gap-2.5">
                          <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 bg-muted/50">
                            <NotifIcon className="w-3.5 h-3.5 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium">{n.title}</p>
                              {!n.read && (
                                <div className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5" style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }} />
                              )}
                            </div>
                            {n.body && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>}
                            <p className="text-[10px] text-muted-foreground mt-1">
                              {relativeTime(n.createdAt)}
                            </p>
                          </div>
                        </div>
                      );
                      if (notifLink) {
                        return (
                          <Link key={n.id} href={notifLink} onClick={() => setNotifOpen(false)} className={itemClass}>
                            {content}
                          </Link>
                        );
                      }
                      return (
                        <div key={n.id} className={itemClass}>
                          {content}
                        </div>
                      );
                    })
                  )}
                  <div className="h-safe-area-inset-bottom md:hidden" />
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>

        {/* User avatar */}
        <div className="hidden sm:flex items-center relative" ref={userMenuRef}>
          <button
            onClick={() => setUserMenuOpen((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 p-1 rounded-xl hover:bg-muted transition-all min-h-[44px]",
              userMenuOpen && "bg-muted"
            )}
            aria-label="User menu"
            aria-expanded={userMenuOpen}
            aria-haspopup="true"
          >
            {avatarUrl ? (
              <div className="relative rounded-full p-[2px] bg-[hsl(var(--kf-accent1)/0.3)]">
                <Image
                  src={avatarUrl}
                  alt={displayName || "User"}
                  className="h-7 w-7 rounded-full object-cover"
                  width={28} height={28} unoptimized />
              </div>
            ) : (
              <div
                className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white"
                style={{ background: "linear-gradient(135deg, hsl(var(--kf-accent1)), hsl(var(--kf-accent2)))" }}
              >
                {initials}
              </div>
            )}
            <ChevronDown className={cn("w-3 h-3 text-muted-foreground transition-transform duration-200", userMenuOpen && "rotate-180")} />
          </button>

          <AnimatePresence>
            {userMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-border shadow-xl z-50 py-1 overflow-hidden"
                style={{ background: "hsl(var(--kf-card))" }}
                role="menu"
              >
                <div className="px-3 py-2 border-b border-border">
                  <p className="text-xs font-medium text-foreground truncate">{displayName || "User"}</p>
                  <p className="text-[10px] text-muted-foreground truncate mt-0.5">{getCachedUser()?.email}</p>
                </div>
                {/* BIZ-SWITCHER (D-10): hidden for single-business users; switches via lib/workspace.ts */}
                <BusinessSwitcher onSwitched={() => setUserMenuOpen(false)} />
                {/* NAV-A3 (BUG-118): the member's own account, not the business's profile (/app/profile). */}
                <Link
                  href="/app/settings/profile"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground/80 hover:bg-muted transition-colors min-h-[44px]"
                  role="menuitem"
                >
                  <User className="w-3.5 h-3.5 text-muted-foreground" />
                  My account
                </Link>
                <Link
                  href="/app/profile?tab=pricing"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground/80 hover:bg-muted transition-colors min-h-[44px]"
                  role="menuitem"
                >
                  <Calculator className="w-3.5 h-3.5 text-muted-foreground" />
                  Pricing Calculator
                </Link>
                <Link
                  href="/app/settings"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground/80 hover:bg-muted transition-colors min-h-[44px]"
                  role="menuitem"
                >
                  <Settings className="w-3.5 h-3.5 text-muted-foreground" />
                  Settings
                </Link>
                {isAdminUser && (
                  <Link
                    href="/admin"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground/80 hover:bg-muted transition-colors min-h-[44px]"
                    role="menuitem"
                  >
                    <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                    Owner Console
                  </Link>
                )}
                <div className="border-t border-border mt-1 pt-1">
                  <button
                    // P241 R3: the menu stays open while signing out, so the member sees it under way.
                    onClick={() => { void handleLogout(); }}
                    disabled={signingOut}
                    aria-busy={signingOut || undefined}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground/80 hover:bg-muted transition-colors w-full text-left min-h-[44px] disabled:opacity-60 disabled:cursor-wait"
                    role="menuitem"
                  >
                    <LogOut className="w-3.5 h-3.5 text-muted-foreground" />
                    {signingOut ? "Signing out…" : "Log out"}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
