import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart3, Bot, Layers, ShieldCheck, Users } from "lucide-react";
import { KeyLatticeField } from "@/components/ui/key-lattice-field";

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
  return (
    <div className="min-h-screen flex bg-[hsl(20_14%_4%)] text-[hsl(30_20%_98%)] relative overflow-hidden selection:bg-[hsl(24_95%_53%/0.3)] selection:text-white">
      {/* Warm Obsidian atmospheric lighting + interactive Fibonacci geometric lattice */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-56 -right-48 w-[620px] h-[620px] rounded-full bg-[radial-gradient(circle,hsl(24_95%_53%/0.15),transparent_66%)]" />
        <div className="absolute -bottom-56 -left-48 w-[580px] h-[580px] rounded-full bg-[radial-gradient(circle,hsl(173_58%_39%/0.11),transparent_66%)]" />
        <KeyLatticeField mood="amber" className="absolute inset-0 w-full h-full opacity-55" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.7) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.7) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
      </div>

      {/* Left architectural OS showcase (desktop) */}
      <div className="hidden lg:flex flex-col justify-between flex-1 relative z-10 px-12 xl:px-20 py-12 border-r border-white/[0.06] bg-gradient-to-br from-white/[0.015] via-transparent to-[hsl(173_58%_39%/0.03)]">
        <Link href="/" className="inline-flex items-center gap-3 self-start group">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br from-[hsl(24_95%_53%)] to-[hsl(173_58%_39%)] shadow-md shadow-orange-500/20 group-hover:scale-[1.03] transition-transform">
            <Layers className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <span className="text-xl font-bold tracking-tight text-[hsl(30_20%_98%)]">KeyFlowOS</span>
        </Link>

        <div className="max-w-lg my-auto py-8 animate-kf-slide-in-left">
          <h2 className="text-4xl xl:text-5xl font-bold leading-[1.08] tracking-tight mb-4">
            <span className="text-[hsl(30_20%_98%)]">{headlineTop}</span>
            <br />
            <span className="bg-gradient-to-r from-[hsl(24_95%_58%)] via-[hsl(34_95%_62%)] to-[hsl(173_60%_50%)] bg-clip-text text-transparent">
              {headlineAccent}
            </span>
          </h2>
          <p className="text-[hsl(30_12%_62%)] text-base xl:text-lg max-w-md mb-10 leading-relaxed">
            {subtitle}
          </p>

          <div className="grid grid-cols-2 gap-3.5">
            {WORKSPACE_PILLARS.map(({ icon: Icon, label, desc }, i) => (
              <div
                key={label}
                className={`flex items-start gap-3 p-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] backdrop-blur-md animate-kf-slide-in-up-sm animate-kf-delay-${Math.min(i + 2, 6)}`}
              >
                <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-[hsl(24_95%_53%/0.16)] to-[hsl(173_58%_39%/0.08)] border border-white/[0.06] flex-shrink-0">
                  <Icon className="w-4.5 h-4.5 text-[hsl(24_95%_58%)]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[hsl(30_20%_98%)]">{label}</p>
                  <p className="text-xs text-[hsl(30_12%_56%)] mt-0.5 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs font-mono text-[hsl(30_10%_42%)]">
          KeyFlowOS — Your business, in one place.
        </p>
      </div>

      {/* Right entry column */}
      <div className="flex-1 lg:max-w-[540px] flex items-center justify-center relative z-10 px-5 py-8 sm:px-8">
        <div className="w-full max-w-[420px] animate-kf-slide-in-up animate-kf-delay-1">
          <div className="lg:hidden flex items-center gap-2.5 mb-7 justify-center">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-[hsl(24_95%_53%)] to-[hsl(173_58%_39%)] shadow-md shadow-orange-500/20">
                <Layers className="w-4.5 h-4.5 text-white" aria-hidden="true" />
              </div>
              <span className="text-lg font-bold tracking-tight text-[hsl(30_20%_98%)]">KeyFlowOS</span>
            </Link>
          </div>

          {children}

          <p className="lg:hidden text-center text-xs mt-6 text-[hsl(30_10%_40%)]">
            KeyFlowOS — Your business, in one place.
          </p>
        </div>
      </div>
    </div>
  );
}
