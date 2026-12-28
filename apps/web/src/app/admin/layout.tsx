"use client";

import Link from "next/link";
import { ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Shield,
  Users,
  Building2,
  Activity,
  Bell,
  Cpu,
  Flag,
  Home,
  ExternalLink,
  LogOut,
  Brain,
  Terminal,
  Flame,
  Sparkles,
  Wrench,
  Network,
  Orbit,
  Compass,
  Sliders,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { adminSignOut, canOpenOwnerConsole } from "@/lib/workspace";
import { isAdminLoginPath } from "@/lib/admin-session";
import { toast } from "sonner";

const emptySubscribe = () => () => {};
const getServerAdminAccess = () => false;

const navItems = [
  { label: "Overview", href: "/admin", icon: Home },
  { label: "3D Founder Console", href: "/founder-chamber", icon: Orbit },
  { label: "KEY 3D Studio", href: "/key-studio", icon: Sliders },
  { label: "KEY 360° Sphere", href: "/key-constellation", icon: Compass },
  { label: "Evolution Studio", href: "/admin/evolution-studio", icon: Wrench },
  { label: "Cognition Centre", href: "/admin/cognition", icon: Sparkles },
  { label: "System Constellation", href: "/admin/cognition/constellation", icon: Network },
  { label: "Users", href: "/admin/users", icon: Users },
  { label: "Businesses", href: "/admin/businesses", icon: Building2 },
  { label: "Analytics", href: "/admin/analytics", icon: Activity },
  { label: "Friction Ledger", href: "/admin/friction", icon: Flame },
  { label: "AI Usage", href: "/admin/ai-usage", icon: Brain },
  { label: "Events", href: "/admin/events", icon: Bell },
  { label: "System Health", href: "/admin/system", icon: Cpu },
  { label: "Ops Console", href: "/admin/ops", icon: Terminal },
  { label: "Feature Flags", href: "/admin/feature-flags", icon: Flag },
];

/**
 * The sign-in page is the one admin route a browser without an admin session must reach (the edge middleware sends
 * it there), so it is rendered bare: no shell and no admin-session guard. Guarding it left a logged-out admin with an
 * "Access denied" toast and a blank page, unable to sign in (RR-ADMIN-SHELL-SERVER-GATE OBS-1).
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isAdminLoginPath(pathname ?? "")) return <>{children}</>;
  return <GuardedAdminShell pathname={pathname}>{children}</GuardedAdminShell>;
}

function GuardedAdminShell({ children, pathname }: { children: ReactNode; pathname: string | null }) {
  const router = useRouter();
  const allowed = useSyncExternalStore(emptySubscribe, canOpenOwnerConsole, getServerAdminAccess);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    // D-290: the shell opens only on the separate admin sign-in. The app session (Supabase) is never consulted, so a
    // SUPER_ADMIN signed in to the app, whose kf_admin_token cookie outlived the local admin session, is refused.
    if (!allowed && !signingOut) {
      toast.error("Access denied: sign in to the Owner Console");
      router.replace("/admin/login");
    }
  }, [allowed, signingOut, router]);

  if (!allowed) return null;

  return (
    <div className="relative min-h-dvh bg-black text-[#faf8f5] overflow-x-clip">
      {/* Cinema 4D Obsidian Void × Sovereign Aurora Atmosphere */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute -top-36 right-[-10%] h-[520px] w-[660px] rounded-full opacity-80 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.18) 0%, rgba(13, 148, 136, 0.07) 46%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        <div
          className="absolute -bottom-36 left-[-12%] h-[520px] w-[660px] rounded-full opacity-75 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 46% at 46% 52%, rgba(249, 115, 22, 0.14) 0%, rgba(234, 88, 12, 0.05) 48%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
      </div>

      <div className="relative z-10 flex">
        <aside className="hidden md:flex md:flex-col md:w-64 border-r border-white/[0.08] bg-[#050608]/95 backdrop-blur-2xl min-h-dvh">
          <div className="flex items-center gap-2.5 px-4 py-4 border-b border-white/[0.07]">
            <KeyHologramEntity size={32} state="idle" mood="teal" interactive={false} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-neutral-400">KEYFLOWOS</div>
              <div className="text-sm font-semibold text-[#faf8f5]">Owner Console</div>
            </div>
            <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-teal-400/35 bg-teal-500/12 px-2 py-0.5 font-mono text-[10px] text-teal-300">
              ADMIN
            </span>
          </div>
          <nav className="flex-1 px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors border",
                    active
                      ? "text-[#faf8f5] bg-white/[0.06] border-teal-400/30"
                      : "text-neutral-400 border-transparent hover:text-[#faf8f5] hover:bg-white/[0.04]",
                  )}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-gradient-to-b from-teal-400 to-orange-500"
                    />
                  )}
                  <Icon className={cn("w-4 h-4 shrink-0", active && "text-teal-400")} />
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="px-3 pb-4 space-y-2 border-t border-white/[0.07] pt-3">
            <Link
              href="/app"
              className="group relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors border border-white/[0.08] bg-white/[0.03] text-neutral-200 hover:text-white hover:border-orange-400/35"
            >
              <ExternalLink className="w-4 h-4 shrink-0 text-orange-400" />
              <span className="relative z-10">Business Workspace</span>
            </Link>
            <div className="flex items-center justify-between px-3 text-xs text-neutral-400">
              <span>Platform status</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-teal-300">
                <span className="h-1.5 w-1.5 rounded-full bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.85)]" />
                Stable
              </span>
            </div>
          </div>
        </aside>
        <main className="flex-1 min-h-dvh min-w-0">
          <header className="relative h-14 border-b border-white/[0.07] px-4 md:px-6 flex items-center justify-between bg-black/80 backdrop-blur-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-teal-400/45 to-orange-500/40"
            />
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-neutral-300 min-w-0">
              <Shield className="w-4 h-4 text-teal-400 shrink-0" />
              <span className="font-mono uppercase tracking-[0.14em] text-[11px] text-teal-300 truncate">
                SUPER ADMIN · ARCHITECT MODE
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-300 shrink-0">
              <Link
                href="/app"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-neutral-100 hover:border-orange-400/40 hover:bg-white/[0.08] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
                <span>User View</span>
              </Link>
              <button
                type="button"
                disabled={signingOut}
                onClick={async () => {
                  if (signingOut) return;
                  setSigningOut(true);
                  await adminSignOut();
                  router.replace("/admin/login");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] px-2.5 py-1 text-neutral-300 hover:border-red-400/40 hover:text-white transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </header>
          <nav
            aria-label="Owner Console mobile navigation"
            className="md:hidden flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.07] bg-[#06070a]/90 px-3 py-2 backdrop-blur-xl"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition-colors",
                    active
                      ? "text-teal-200 bg-teal-500/15 border-teal-400/40"
                      : "text-neutral-400 border-white/[0.08] bg-white/[0.02] hover:text-white",
                  )}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="p-4 md:p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
