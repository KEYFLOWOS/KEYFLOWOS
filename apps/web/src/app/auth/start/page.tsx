import Link from "next/link";
import { ArrowRight, UserPlus } from "lucide-react";
import { AuthShell } from "../auth-shell";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { MagneticSurface } from "@/components/ui/magnetic-surface";

export default function AuthStartPage() {
  return (
    <AuthShell
      headlineTop="Your business,"
      headlineAccent="in one place."
      subtitle="The AI-powered operating system built for Caribbean businesses."
    >
      <div className="text-center mb-6">
        <div className="flex justify-center mb-2">
          <KeyHologram3DLazy size={124} state="idle" mood="amber" enableZoom={false} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[hsl(30_20%_98%)]">
          Begin Flow
        </h1>
        <p className="text-sm mt-1.5 text-[hsl(30_12%_58%)]">
          Choose how you want to continue.
        </p>
      </div>

      <MagneticSurface
        maxTilt={2.5}
        className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[hsl(20_12%_7%/0.9)] backdrop-blur-2xl shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)]"
      >
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[hsl(24_95%_55%/0.5)] to-transparent"
        />
        <div className="p-6 flex flex-col gap-3.5">
          <Link
            href="/auth/login"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] px-6 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 shadow-lg shadow-orange-500/20"
          >
            <span>Sign in</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            href="/auth/signup"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.03] px-6 py-3 text-sm font-semibold text-[hsl(30_20%_96%)] transition-all hover:border-white/[0.18] hover:bg-white/[0.06]"
          >
            <UserPlus className="w-4 h-4 text-[hsl(173_60%_52%)]" aria-hidden="true" />
            <span>Set up account</span>
          </Link>
          <p className="text-center text-xs text-[hsl(30_12%_56%)] pt-1">
            New here? Create an account.
          </p>
        </div>
      </MagneticSurface>
    </AuthShell>
  );
}
