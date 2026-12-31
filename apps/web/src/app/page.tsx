import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Check,
  Globe,
  Layers,
  Play,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import { HeroTypingWord } from "@/components/home/hero-typing-word";
import { HttpsTrustBadge } from "@/components/home/https-trust-badge";
import { KeyCommandPreview } from "@/components/home/key-command-preview";
import { EngineBento } from "@/components/home/engine-bento";
import { KeyHomepageExperience } from "@/components/home/key-homepage-experience";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { MagneticSurface } from "@/components/ui/magnetic-surface";
import { OBSIDIAN_VOID_KEYHOLE_CONFIG } from "@/lib/key-avatar/key-avatar-config";

const STATS = [
  { value: "6", label: "Core Engines" },
  { value: "TTD", label: "Local currency" },
] as const;

const STEPS = [
  { num: "01", title: "Create your account", desc: "Create your workspace with email or Google. No credit card required." },
  { num: "02", title: "Tell us about your business", desc: "Our AI detects your industry and pre-configures everything automatically." },
  { num: "03", title: "Go live", desc: "Start accepting bookings, sending invoices, and managing clients." },
] as const;

export default function Home() {
  const sections = [
    {
      id: "cover",
      content: (
        <section className="relative z-10 pt-11 md:pt-4">
          <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
            {/* Suspended Borderless Option A × Sovereign Aurora 3D KEY Centerpiece */}
            <div className="relative flex justify-center items-center mb-3 sm:mb-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-64 w-64 sm:h-72 sm:w-72 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.28),transparent_58%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.22),transparent_62%)] blur-3xl"
              />
              <div className="relative flex items-center justify-center bg-transparent">
                <KeyHologram3DLazy
                  size={236}
                  state="idle"
                  mood="amber"
                  config={OBSIDIAN_VOID_KEYHOLE_CONFIG}
                  enableZoom={false}
                />
              </div>
            </div>

            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.09] text-xs font-medium text-amber-200/85 mb-5 backdrop-blur-md">
              <Sparkles className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
              AI-Powered Business Operating System
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.06] mb-5 tracking-[-0.03em] text-[#faf8f5]">
              Run your business
              <br />
              <span className="text-4xl sm:text-5xl md:text-6xl">with </span>
              <HeroTypingWord />
            </h1>

            <p className="text-base sm:text-lg text-neutral-400 max-w-xl mx-auto mb-8 leading-relaxed">
              KEYFLOWOS is built to automate your daily operations. CRM, invoicing, bookings, marketing — managed by AI so you can focus on growth.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <Link
                href="/auth/signup"
                className="group w-full sm:w-auto px-7 py-3.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] hover:brightness-110 font-semibold text-base text-white transition-all flex items-center justify-center gap-2 shadow-[0_0_40px_-8px_rgba(249,115,22,0.65)]"
              >
                Get Started Free
                <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing"
                className="group w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.11] font-semibold text-base text-neutral-100 transition-all flex items-center justify-center gap-2 backdrop-blur-md"
              >
                <Play className="w-4 h-4 text-orange-400" aria-hidden="true" />
                See pricing
              </Link>
            </div>
          </div>

          {/* Interactive KEY Command Console Preview */}
          <div className="mb-10">
            <KeyCommandPreview />
          </div>

          {/* Stats strip (exact 2-column grid pinned by P238) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-6 max-w-md mx-auto">
            {STATS.map(({ value, label }) => (
              <div
                key={label}
                className="text-center py-4 px-4 rounded-2xl border border-white/[0.08] bg-[#07080b]/85 backdrop-blur-md"
              >
                <p className="text-2xl sm:text-3xl font-bold font-mono tracking-tight bg-gradient-to-r from-orange-400 via-amber-300 to-teal-300 bg-clip-text text-transparent">
                  {value}
                </p>
                <p className="text-xs sm:text-sm text-neutral-400 mt-1">{label}</p>
              </div>
            ))}
          </div>

          {/* Trust badges — P238 (D-303): SSL Encrypted strictly conditional on HTTPS */}
          <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
            <HttpsTrustBadge />
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] text-xs sm:text-sm text-neutral-300 backdrop-blur-md">
              <Globe className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              Caribbean-Native
            </div>
          </div>
        </section>
      ),
    },
    {
      id: "engines",
      content: (
        <section className="relative z-10">
          <div className="text-center mb-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-orange-400 mb-3">
              Everything You Need
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-[#faf8f5] mb-3">
              Six engines. One platform.
            </h2>
            <p className="text-neutral-400 max-w-lg mx-auto">
              Every module works together seamlessly — from first contact to recurring revenue.
            </p>
          </div>
          <EngineBento />
        </section>
      ),
    },
    {
      id: "steps",
      content: (
        <section className="relative z-10">
          <div className="text-center mb-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.22em] text-teal-400 mb-3">
              How It Works
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-[#faf8f5] mb-3">
              Live in 3 steps
            </h2>
            <p className="text-neutral-400 max-w-lg mx-auto">
              From sign-up to your first automated workflow, in three steps.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 sm:gap-6">
            {STEPS.map(({ num, title, desc }, i) => (
              <MagneticSurface
                key={num}
                maxTilt={3}
                className="relative overflow-hidden p-6 rounded-2xl border border-white/[0.08] bg-[#08090c]/88 backdrop-blur-md"
              >
                <span className="font-mono text-4xl font-black bg-gradient-to-b from-orange-400/35 to-transparent bg-clip-text text-transparent absolute top-4 right-5">
                  {num}
                </span>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500/18 to-teal-500/14 border border-white/[0.07] flex items-center justify-center mb-4">
                  {i === 0 && <Zap className="w-5 h-5 text-orange-400" aria-hidden="true" />}
                  {i === 1 && <Bot className="w-5 h-5 text-amber-300" aria-hidden="true" />}
                  {i === 2 && <TrendingUp className="w-5 h-5 text-teal-400" aria-hidden="true" />}
                </div>
                <h3 className="text-lg font-semibold text-[#faf8f5] mb-2">{title}</h3>
                <p className="text-sm text-neutral-400 leading-relaxed">{desc}</p>
              </MagneticSurface>
            ))}
          </div>
        </section>
      ),
    },
    {
      id: "activate",
      content: (
        <section className="relative z-10">
          <div className="relative overflow-hidden text-center rounded-3xl border border-white/[0.09] bg-[#08090c]/90 p-8 sm:p-14 backdrop-blur-xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-28 left-1/3 -translate-x-1/2 h-56 w-96 rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.22),transparent_70%)] blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 right-1/4 h-56 w-96 rounded-full bg-[radial-gradient(circle,rgba(20,184,166,0.18),transparent_70%)] blur-3xl"
            />
            <h2 className="relative text-3xl sm:text-4xl font-bold tracking-[-0.02em] text-[#faf8f5] mb-4">
              Ready to automate your business?
            </h2>
            <p className="relative text-neutral-400 max-w-md mx-auto mb-8">
              Spend less of your day on operations and more on your customers.
            </p>
            <div className="relative flex flex-col sm:flex-row gap-3 justify-center items-center mb-8">
              <Link
                href="/auth/signup"
                className="group w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] hover:brightness-110 font-semibold text-base text-white transition-all flex items-center justify-center gap-2 shadow-[0_0_40px_-8px_rgba(249,115,22,0.6)]"
              >
                Start Free — No Credit Card
                <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </Link>
            </div>
            <div className="relative flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-neutral-400">
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-teal-400" aria-hidden="true" /> Free forever plan
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-teal-400" aria-hidden="true" /> No credit card
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-teal-400" aria-hidden="true" /> Guided setup
              </span>
            </div>
          </div>
        </section>
      ),
    },
  ] as const;

  return (
    <div className="relative min-h-dvh bg-black text-[#faf8f5] overflow-x-clip selection:bg-orange-500/30 selection:text-white">
      {/* Option A Obsidian Void × Option C Living Sovereign Aurora Atmosphere */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
        {/* Sovereign Teal sweeping aurora ribbon (upper-right to mid-right) */}
        <div
          className="absolute -top-32 right-[-14%] h-[620px] w-[780px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.24) 0%, rgba(13, 148, 136, 0.11) 42%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        {/* Solar Amber sweeping aurora ribbon (mid-left sweeping beneath hero) */}
        <div
          className="absolute top-[24%] left-[-18%] h-[580px] w-[820px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 70% 44% at 45% 52%, rgba(249, 115, 22, 0.22) 0%, rgba(234, 88, 12, 0.09) 46%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
        {/* Deep lower-right secondary sovereign teal horizon veil */}
        <div
          className="absolute bottom-[-18%] right-[-8%] h-[520px] w-[680px] rounded-full opacity-75 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 65% 50% at 50% 50%, rgba(45, 212, 191, 0.14) 0%, transparent 70%)",
          }}
        />
      </div>

      {/* Scroll-driven aurora progress filament */}
      <div
        aria-hidden="true"
        className="kf-scroll-filament fixed top-0 left-0 right-0 z-[var(--kf-z-header)] h-[2px] pointer-events-none bg-gradient-to-r from-orange-500 via-amber-400 to-teal-400"
      />

      <nav className="sticky top-0 z-[var(--kf-z-header)] border-b border-white/[0.06] bg-black/75 backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 flex items-center justify-between h-16">
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <KeyHologramEntity size={32} state="idle" mood="amber" interactive={false} className="group-hover:scale-105 transition-transform" />
            <span className="text-base sm:text-lg font-bold tracking-[0.12em] text-[#faf8f5]">KEYFLOWOS</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-6 shrink-0">
            <Link
              href="/directory"
              className="hidden sm:inline-block text-sm text-neutral-300 hover:text-orange-400 transition-colors font-medium"
            >
              Directory
            </Link>
            <Link
              href="/pricing"
              className="hidden sm:inline-block text-sm text-neutral-400 hover:text-white transition-colors"
            >
              Pricing
            </Link>
            <Link
              href="/auth/login"
              className="text-sm text-neutral-300 hover:text-white transition-colors px-2 py-1.5"
            >
              Log in
            </Link>
            <Link
              href="/auth/signup"
              className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#f97316] to-[#ea580c] hover:brightness-110 transition-all shadow-[0_0_24px_-6px_rgba(249,115,22,0.55)]"
            >
              Start Free
            </Link>
          </div>
        </div>
      </nav>

      <KeyHomepageExperience pages={sections} />

      <footer className="relative z-10 border-t border-white/[0.06] bg-black/60 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-gradient-to-br from-orange-500 to-teal-500">
              <Layers className="w-3.5 h-3.5 text-white" aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold tracking-[0.1em] text-neutral-300">KEYFLOWOS</span>
          </div>
          <p className="text-xs text-neutral-500">Your business, in one place.</p>
          <div className="flex items-center gap-4 text-xs text-neutral-400">
            <Link href="/directory" className="text-orange-400 hover:text-orange-300 transition-colors">
              Directory
            </Link>
            <Link href="/pricing" className="hover:text-white transition-colors">
              Pricing
            </Link>
            <Link href="/auth/login" className="hover:text-white transition-colors">
              Log in
            </Link>
            <Link href="/auth/signup" className="hover:text-white transition-colors">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
