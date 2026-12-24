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
import { MagneticSurface } from "@/components/ui/magnetic-surface";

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
  const flipPages = [
    {
      id: "cover",
      content: (
        <section className="relative z-10 py-4 sm:py-8">
          <div className="text-center max-w-3xl mx-auto mb-8">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[hsl(24_95%_53%/0.09)] border border-[hsl(24_95%_53%/0.22)] text-xs sm:text-sm font-medium text-[hsl(24_95%_66%)] mb-6 backdrop-blur-md">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              AI-Powered Business Operating System
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold leading-[1.06] mb-5 tracking-tight">
              Run your business
              <br />
              <span className="text-4xl sm:text-5xl md:text-6xl">with </span>
              <HeroTypingWord />
            </h1>

            <p className="text-base sm:text-lg text-[hsl(30_12%_64%)] max-w-xl mx-auto mb-8 leading-relaxed">
              KeyFlowOS is built to automate your daily operations. CRM, invoicing, bookings, marketing — managed by AI so you can focus on growth.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
              <Link
                href="/auth/signup"
                className="group w-full sm:w-auto px-7 py-3.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] hover:brightness-110 font-semibold text-base text-white transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-500/25"
              >
                Get Started Free
                <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing"
                className="group w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] font-semibold text-base text-[hsl(30_20%_96%)] transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 text-[hsl(24_95%_55%)]" aria-hidden="true" />
                See pricing
              </Link>
            </div>
          </div>

          {/* Interactive KEY Command Console Preview */}
          <div className="mb-8">
            <KeyCommandPreview />
          </div>

          {/* Stats strip (exact 2-column grid pinned by P238) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-6 max-w-md mx-auto">
            {STATS.map(({ value, label }) => (
              <div
                key={label}
                className="text-center py-4 px-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] backdrop-blur-md"
              >
                <p className="text-2xl sm:text-3xl font-bold font-mono tracking-tight bg-gradient-to-r from-[hsl(24_95%_58%)] to-[hsl(173_60%_52%)] bg-clip-text text-transparent">
                  {value}
                </p>
                <p className="text-xs sm:text-sm text-[hsl(30_12%_56%)] mt-1">{label}</p>
              </div>
            ))}
          </div>

          {/* Trust badges — P238 (D-303): SSL Encrypted strictly conditional on HTTPS */}
          <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
            <HttpsTrustBadge />
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/[0.08] bg-white/[0.025] text-xs sm:text-sm text-[hsl(30_12%_68%)] backdrop-blur-md">
              <Globe className="w-3.5 h-3.5 text-[hsl(173_60%_52%)]" aria-hidden="true" />
              Caribbean-Native
            </div>
          </div>
        </section>
      ),
    },
    {
      id: "engines",
      content: (
        <section className="relative z-10 py-4">
          <div className="text-center mb-8">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-[hsl(24_95%_58%)] mb-3">
              Everything You Need
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3">
              Six engines. One platform.
            </h2>
            <p className="text-[hsl(30_12%_58%)] max-w-lg mx-auto">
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
        <section className="relative z-10 py-4">
          <div className="text-center mb-10">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-[hsl(173_60%_52%)] mb-3">
              How It Works
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3">
              Live in 3 steps
            </h2>
            <p className="text-[hsl(30_12%_58%)] max-w-lg mx-auto">
              From sign-up to your first automated workflow, in three steps.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5 sm:gap-6">
            {STEPS.map(({ num, title, desc }, i) => (
              <MagneticSurface
                key={num}
                maxTilt={3}
                className="relative overflow-hidden p-6 rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.03] to-white/[0.01]"
              >
                <span className="font-mono text-4xl font-black bg-gradient-to-b from-[hsl(24_95%_53%/0.35)] to-transparent bg-clip-text text-transparent absolute top-4 right-5">
                  {num}
                </span>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[hsl(24_95%_53%/0.18)] to-[hsl(173_58%_39%/0.12)] border border-white/[0.06] flex items-center justify-center mb-4">
                  {i === 0 && <Zap className="w-5 h-5 text-[hsl(24_95%_58%)]" aria-hidden="true" />}
                  {i === 1 && <Bot className="w-5 h-5 text-[hsl(24_95%_58%)]" aria-hidden="true" />}
                  {i === 2 && <TrendingUp className="w-5 h-5 text-[hsl(173_60%_52%)]" aria-hidden="true" />}
                </div>
                <h3 className="text-lg font-semibold mb-2">{title}</h3>
                <p className="text-sm text-[hsl(30_12%_58%)] leading-relaxed">{desc}</p>
              </MagneticSurface>
            ))}
          </div>
        </section>
      ),
    },
    {
      id: "activate",
      content: (
        <section className="relative z-10 py-4">
          <div className="relative overflow-hidden text-center rounded-3xl border border-white/[0.09] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-8 sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-48 w-96 rounded-full bg-[radial-gradient(circle,hsl(24_95%_53%/0.22),transparent_70%)] blur-2xl"
            />
            <h2 className="relative text-3xl sm:text-4xl font-bold tracking-tight mb-4">
              Ready to automate your business?
            </h2>
            <p className="relative text-[hsl(30_12%_60%)] max-w-md mx-auto mb-8">
              Spend less of your day on operations and more on your customers.
            </p>
            <div className="relative flex flex-col sm:flex-row gap-3 justify-center items-center mb-8">
              <Link
                href="/auth/signup"
                className="group w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] hover:brightness-110 font-semibold text-base text-white transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-500/25"
              >
                Start Free — No Credit Card
                <ArrowRight className="w-4.5 h-4.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
              </Link>
            </div>
            <div className="relative flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-[hsl(30_12%_60%)]">
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" /> Free forever plan
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" /> No credit card
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" /> Guided setup
              </span>
            </div>
          </div>
        </section>
      ),
    },
  ] as const;

  return (
    <div className="relative min-h-dvh bg-[hsl(20_14%_4%)] text-[hsl(30_20%_98%)] overflow-x-clip selection:bg-[hsl(24_95%_53%/0.3)] selection:text-white">
      {/* Warm Obsidian atmospheric lighting + subtle architectural grid */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none">
        <div className="absolute -top-64 right-[-10%] w-[780px] h-[780px] rounded-full bg-[radial-gradient(circle,hsl(24_95%_53%/0.13),transparent_64%)]" />
        <div className="absolute top-[28%] -left-48 w-[640px] h-[640px] rounded-full bg-[radial-gradient(circle,hsl(173_58%_39%/0.09),transparent_64%)]" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.7) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.7) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
      </div>

      {/* 2026 Baseline CSS scroll-driven progress filament */}
      <div
        aria-hidden="true"
        className="kf-scroll-filament fixed top-0 left-0 right-0 z-50 h-[2px] pointer-events-none bg-gradient-to-r from-[hsl(24_95%_55%)] via-[hsl(38_92%_58%)] to-[hsl(173_60%_52%)]"
      />

      <nav className="sticky top-0 z-[var(--kf-z-header)] border-b border-white/[0.06] bg-[hsl(20_14%_4%/0.82)] backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex items-center justify-between h-16">
          <Link href="/" className="flex items-center gap-2.5 group">
            <KeyHologramEntity size={36} state="idle" mood="amber" interactive={false} className="group-hover:scale-105 transition-transform" />
            <span className="text-lg font-bold tracking-tight">KeyFlowOS</span>
          </Link>
          <div className="flex items-center gap-2.5 sm:gap-5">
            <Link
              href="/directory"
              className="hidden sm:inline-block text-sm text-[hsl(24_95%_58%)] hover:text-[hsl(24_95%_68%)] transition-colors font-medium"
            >
              Directory
            </Link>
            <Link
              href="/pricing"
              className="hidden sm:inline-block text-sm text-[hsl(30_12%_62%)] hover:text-[hsl(30_20%_92%)] transition-colors"
            >
              Pricing
            </Link>
            <Link
              href="/auth/login"
              className="text-sm text-[hsl(30_12%_68%)] hover:text-[hsl(30_20%_96%)] transition-colors px-2 py-1.5"
            >
              Log in
            </Link>
            <Link
              href="/auth/signup"
              className="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] hover:brightness-110 transition-all shadow-md shadow-orange-500/20"
            >
              Start Free
            </Link>
          </div>
        </div>
      </nav>

      {/* Keyhole Portal -> Approaching Animated KEY Dialogue -> 3D Vertical Flip-Book */}
      <KeyHomepageExperience pages={flipPages} />

      <footer className="relative z-10 border-t border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center bg-gradient-to-br from-[hsl(24_95%_53%)] to-[hsl(173_58%_39%)]">
              <Layers className="w-3.5 h-3.5 text-white" aria-hidden="true" />
            </div>
            <span className="text-sm font-semibold text-[hsl(30_12%_58%)]">KeyFlowOS</span>
          </div>
          <p className="text-xs text-[hsl(30_10%_42%)]">Your business, in one place.</p>
          <div className="flex items-center gap-4 text-xs text-[hsl(30_12%_52%)]">
            <Link href="/directory" className="text-[hsl(24_95%_58%)] hover:text-[hsl(24_95%_68%)] transition-colors">
              Directory
            </Link>
            <Link href="/pricing" className="hover:text-[hsl(30_20%_85%)] transition-colors">
              Pricing
            </Link>
            <Link href="/auth/login" className="hover:text-[hsl(30_20%_85%)] transition-colors">
              Log in
            </Link>
            <Link href="/auth/signup" className="hover:text-[hsl(30_20%_85%)] transition-colors">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
