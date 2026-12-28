"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Eye, EyeOff, Loader2, AlertCircle, Mail, Lock } from "lucide-react";
import { apiPostSimple } from "@/lib/api";
import { cn } from "@/lib/utils";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { OBSIDIAN_VOID_KEYHOLE_CONFIG } from "@/lib/key-avatar/key-avatar-config";

interface LoginResponse {
  accessToken: string;
  user: {
    id: string;
    email: string;
    role: string;
  };
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await apiPostSimple<LoginResponse>("/api/admin/auth/login", {
      email,
      password,
    });

    if (res.error || !res.data) {
      setError(res.error ?? "Login failed");
      setLoading(false);
      return;
    }

    // Store admin token under a dedicated key so it never collides with Supabase auth
    localStorage.setItem("kf_admin_token", res.data.accessToken);
    localStorage.setItem("kf_admin_user_cache", JSON.stringify(res.data.user));
    localStorage.setItem("kf_auth_mode", "admin");

    // Also mirror to cookie for SSR/edge middleware. SameSite=Lax always, Secure on https (as writeTokenCookie
    // writes kf_token): a browser drops a Secure cookie set over plain http, and the edge gate would refuse every
    // admin page in local dev.
    const attrs = `; path=/; max-age=86400; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
    document.cookie = `kf_admin_token=${res.data.accessToken}${attrs}`;
    document.cookie = `kf_admin_user_cache=${encodeURIComponent(JSON.stringify(res.data.user))}${attrs}`;
    document.cookie = `kf_auth_mode=admin${attrs}`;

    router.replace("/admin");
  };

  return (
    <div className="relative min-h-dvh bg-black text-[#faf8f5] flex items-center justify-center p-5 overflow-hidden selection:bg-orange-500/30 selection:text-white">
      {/* Option A Obsidian Void × Sovereign Aurora Atmosphere */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute -top-36 right-[-10%] h-[520px] w-[660px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 48% at 55% 42%, rgba(20, 184, 166, 0.24) 0%, rgba(13, 148, 136, 0.1) 46%, transparent 74%)",
            transform: "rotate(-16deg)",
          }}
        />
        <div
          className="absolute -bottom-36 left-[-12%] h-[520px] w-[660px] rounded-full opacity-85 blur-3xl"
          style={{
            background:
              "radial-gradient(ellipse 68% 46% at 46% 52%, rgba(249, 115, 22, 0.2) 0%, rgba(234, 88, 12, 0.08) 48%, transparent 74%)",
            transform: "rotate(-12deg)",
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-[392px]">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="relative flex items-center justify-center mb-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-40 w-40 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(20,184,166,0.26),transparent_60%),radial-gradient(circle_at_68%_56%,rgba(249,115,22,0.2),transparent_64%)] blur-2xl"
            />
            <KeyHologram3DLazy
              size={156}
              state="idle"
              mood="teal"
              config={OBSIDIAN_VOID_KEYHOLE_CONFIG}
              enableZoom={false}
            />
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-500/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.16em] text-teal-300 mb-3">
            <Shield className="w-3 h-3" aria-hidden="true" />
            Super admin access
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#faf8f5]">
            Owner Console
          </h1>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-500/25 bg-red-500/10 p-3.5 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-neutral-400">Email</label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" aria-hidden="true" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                required
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] pl-10 pr-4 py-3 text-sm text-[#faf8f5] placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500/60 transition-all"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-neutral-400">Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" aria-hidden="true" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] pl-10 pr-12 py-3 text-sm text-[#faf8f5] placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500/60 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className={cn(
              "w-full rounded-xl bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white font-semibold py-3 px-4 text-sm transition-all",
              "hover:brightness-110 shadow-[0_0_32px_-8px_rgba(249,115,22,0.55)]",
              "disabled:opacity-50 disabled:cursor-not-allowed",
              "flex items-center justify-center gap-2",
            )}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="mt-7 text-center">
          <Link
            href="/auth/login"
            className="text-xs text-neutral-400 hover:text-white transition-colors"
          >
            Regular user login →
          </Link>
        </div>
      </div>
    </div>
  );
}
