"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Bot, ShieldCheck, Users } from "lucide-react";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";

// P319 (D-330, D-303) & FU-L-085: strictly factual workspace summary, zero unbacked claims.
const WORKSPACE_PILLARS = [
  { icon: Bot, label: "KEY Assistant", desc: "Workspace chat, drafts, and approvals" },
  { icon: Users, label: "Full CRM", desc: "Pipeline, contacts & engagement" },
  { icon: BarChart3, label: "Reports", desc: "Revenue, expense and cash-flow reports" },
  { icon: ShieldCheck, label: "Caribbean-Ready", desc: "TTD currency & local payments" },
] as const;

interface AuthShellProps {
  headlineTop: string;
  headlineAccent: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthShell({
  headlineTop,
  headlineAccent,
  subtitle,
  children,
}: AuthShellProps) {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <div className="min-h-dvh flex bg-black text-[#faf8f5] relative overflow-hidden selection:bg-orange-500/30 selection:text-white">
      {/* Option A Obsidian Void × Option C Sovereign Aurora Atmosphere */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        {/* Sovereign Teal sweeping aurora ribbon (upper-right) */}
        <div
          className="absolute -top-36 right-[-12%] h-[540px] w-[680px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.24) 0%, rgba(13, 148, 136, 0.1) 46%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        {/* Solar Amber sweeping aurora ribbon (lower-left) */}
        <div
          className="absolute -bottom-36 left-[-14%] h-[560px] w-[720px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 46% at 46% 52%, rgba(249, 115, 22, 0.23) 0%, rgba(234, 88, 12, 0.09) 48%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
      </div>

      {/* Left Obsidian Void × Aurora Showcase (Desktop 50/50 split) */}
      <div className="hidden lg:flex flex-col justify-between flex-1 relative z-10 px-12 xl:px-18 py-10">
        <Link href="/" className="inline-flex items-center gap-2.5 self-start group">
          <KeyHologramEntity size={34} state="idle" mood="amber" interactive={false} className="group-hover:scale-105 transition-transform" />
          <span className="text-lg font-bold tracking-[0.12em] text-[#faf8f5]">KEYFLOWOS</span>
        </Link>

        <div className="max-w-lg mx-auto w-full my-auto py-4 flex flex-col items-center text-center animate-kf-slide-in-left">
          {/* Large Suspended Borderless Option A 3D KEY (mounted only on desktop to avoid duplicate WebGL context) */}
          <div className="relative flex items-center justify-center mb-5 h-[252px] w-[252px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-64 w-64 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.28),transparent_58%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.22),transparent_62%)] blur-3xl"
            />
            {isDesktop && (
              <KeyHologram3DLazy
                size={252}
                state="idle"
                mood="amber"
                preset="obsidian-void-keyhole"
                enableZoom={false}
              />
            )}
          </div>

          <h2 className="text-3xl xl:text-4xl font-bold leading-[1.1] tracking-[-0.025em] mb-3">
            <span className="text-[#faf8f5]">{headlineTop} </span>
            <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-teal-300 bg-clip-text text-transparent">
              {headlineAccent}
            </span>
          </h2>
          <p className="text-neutral-400 text-sm xl:text-base max-w-md mb-8 leading-relaxed">
            {subtitle}
          </p>

          <div className="grid grid-cols-2 gap-3 w-full text-left">
            {WORKSPACE_PILLARS.map(({ icon: Icon, label, desc }, i) => (
              <div
                key={label}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.025] backdrop-blur-md animate-kf-slide-in-up-sm animate-kf-delay-${Math.min(i + 2, 6)}`}
              >
                <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-gradient-to-br from-orange-500/18 to-teal-500/12 border border-white/[0.07] flex-shrink-0">
                  <Icon className="w-4 h-4 text-orange-400" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#faf8f5]">{label}</p>
                  <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs font-mono text-neutral-500">
          KEYFLOWOS — Your business, in one place.
        </p>
      </div>

      {/* Right Frameless Entry Column */}
      <div className="flex-1 lg:max-w-[540px] flex items-center justify-center relative z-10 px-5 py-6 sm:px-10 lg:border-l lg:border-white/[0.06] lg:bg-[#07080b]/85 lg:backdrop-blur-2xl">
        <div className="w-full max-w-[392px] animate-kf-slide-in-up animate-kf-delay-1">
          <div className="lg:hidden flex items-center gap-2 mb-3 justify-center">
            <Link href="/" className="inline-flex items-center gap-2">
              <KeyHologramEntity size={28} state="idle" mood="amber" interactive={false} />
              <span className="text-base font-bold tracking-[0.12em] text-[#faf8f5]">KEYFLOWOS</span>
            </Link>
          </div>

          {children}

          <p className="lg:hidden text-center text-xs mt-7 text-neutral-500">
            KEYFLOWOS — Your business, in one place.
          </p>
        </div>
      </div>
    </div>
  );
}
