"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { bootstrapIdentity, identityLogin, identityResendVerification } from "@/lib/client";
import {
  setStoredToken,
  clearAdminSession,
  setStoredBusinessId,
  setStoredRefreshToken,
  syncHttpOnlySession,
  getStoredBusinessId,
  restoreBusinessChoice,
} from "@/lib/workspace";
import {
  generateCodeVerifier,
  generateCodeChallenge,
  storeCodeVerifier,
} from "@/lib/oauth-pkce";
import { safeFromParam } from "@/lib/safe-redirect";
import { API_BASE } from "@/lib/api";
import { AuthShell } from "../auth-shell";
import { setLastAuthMethod, useLastAuthMethod } from "../last-auth-method";
import { buildGoogleOAuthUrl, normalizeSupabaseUrl } from "../supabase-url";
import { fireSensory } from "@/lib/sensory/sensory-engine";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";

const SUPABASE_URL = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (typeof window !== "undefined" ? window.location.origin : "");
/** Validated Supabase URL + anon key required before enabling OAuth / recovery / magic-link UI. */
const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const emptySubscribe = () => () => {};

async function signInWithGoogle(onError?: (msg: string) => void) {
  if (!SUPABASE_URL) {
    onError?.("Sign-in is temporarily unavailable. Please try again shortly.");
    return;
  }
  fireSensory("tap");
  setLastAuthMethod("google");
  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  const redirectTo = `${origin.replace(/\/$/, "")}/auth/callback`;
  const codeVerifier = generateCodeVerifier();
  storeCodeVerifier(codeVerifier);
  let codeChallenge: string;
  try {
    codeChallenge = await generateCodeChallenge(codeVerifier);
  } catch {
    fireSensory("warning");
    onError?.("Google sign-in requires HTTPS — turn Tailscale on or sign in with email & password.");
    return;
  }

  const authUrl = buildGoogleOAuthUrl({
    authorizeEndpoint: `${SUPABASE_URL}/auth/v1/authorize`,
    redirectTo,
    codeChallenge,
  });
  if (!authUrl) {
    fireSensory("warning");
    onError?.("Sign-in is temporarily unavailable. Please try again shortly.");
    return;
  }
  window.location.href = authUrl;
}

async function requestPasswordReset(email: string) {
  const res = await fetch(`${API_BASE}/identity/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("Too many reset requests. Please try again later.");
    throw new Error("Could not send the reset email. Please try again.");
  }
}

async function requestMagicLink(email: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  const redirectTo = origin ? `${origin.replace(/\/$/, "")}/auth/callback` : undefined;
  const res = await fetch(`${API_BASE}/identity/magic-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, ...(redirectTo ? { redirectTo } : {}) }),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("Too many sign-in link requests. Wait up to an hour and try again.");
    throw new Error("Could not send the sign-in link. Please try again.");
  }
}

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const verified = useMemo(() => searchParams?.get("verified") === "1", [searchParams]);
  const resetOk = useMemo(() => searchParams?.get("reset") === "1", [searchParams]);
  const fromPath = useMemo(() => safeFromParam(searchParams?.get("from"), SITE_URL || undefined), [searchParams]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const verifyLinkFailed = useMemo(() => {
    if (!verified || typeof window === "undefined") return false;
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return fragment.has("error") || fragment.has("error_code");
  }, [verified]);

  const [error, setError] = useState<string | null>(
    verifyLinkFailed ? "That verification link didn't work. It may have expired: sign in to get a new one." : null,
  );
  const initialBanner = verified && !verifyLinkFailed
    ? "Email verified! Sign in to continue."
    : resetOk
      ? "Password updated. Sign in with your new password."
      : null;
  const [banner, setBanner] = useState<string | null>(initialBanner);
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"login" | "magic" | "forgot">("login");
  const [resetSent, setResetSent] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resetRequired, setResetRequired] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<string | null>(null);
  const lastMethod = useLastAuthMethod();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");
    if (ref?.trim()) {
      window.localStorage.setItem("kf_referral_code", ref.trim().toUpperCase());
    }
  }, []);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setBanner(null);
    setNeedsVerification(false);
    setResetRequired(false);
    setResendNote(null);

    const submittedEmail = (email || emailInputRef.current?.value || "").trim();
    const submittedPassword = password || passwordInputRef.current?.value || "";

    if (mode === "forgot") {
      if (!submittedEmail) { setError("Enter your email address."); return; }
      setLoading(true);
      try {
        if (!SUPABASE_CONFIGURED) throw new Error("Email password reset isn't configured yet — ask your admin for a password reset.");
        await requestPasswordReset(submittedEmail);
        setResetSent(true);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to send reset email");
      } finally { setLoading(false); }
      return;
    }

    if (mode === "magic") {
      if (!submittedEmail) { setError("Enter your email address."); return; }
      setLoading(true);
      try {
        if (!SUPABASE_CONFIGURED) throw new Error("Email sign-in links aren't configured yet — sign in with your password instead.");
        await requestMagicLink(submittedEmail);
        setLastAuthMethod("magic_link");
        fireSensory("confirm");
        setMagicLinkSent(true);
      } catch (err: unknown) {
        fireSensory("warning");
        setError(err instanceof Error ? err.message : "Failed to send sign-in link");
      } finally { setLoading(false); }
      return;
    }

    setLoading(true);
    let navigating = false;
    try {
      const result = await identityLogin({ email: submittedEmail, password: submittedPassword });
      if (result.error || !result.data?.accessToken) {
        fireSensory("warning");
        applyLoginError(result.error);
        return;
      }
      // RR-ADMIN-LOGOUT: a user sign-in on a browser an admin used never inherits the admin bearer.
      clearAdminSession();
      setStoredToken(result.data.accessToken);
      if (result.data.refreshToken) {
        setStoredRefreshToken(result.data.refreshToken);
      }
      void syncHttpOnlySession({
        accessToken: result.data.accessToken,
        refreshToken: result.data.refreshToken,
      });
      setLastAuthMethod("email");
      const draft = JSON.parse(window.localStorage.getItem("kf_profile_draft") || "{}");
      const referralCode = window.localStorage.getItem("kf_referral_code") || undefined;
      const previousBusinessId = getStoredBusinessId();
      const bootstrap = await bootstrapIdentity({
        email: submittedEmail, firstName: draft.firstName, lastName: draft.lastName,
        phone: draft.phone, company: draft.company, username: draft.username,
        referralCode,
      });
      if (bootstrap.data?.business?.id) {
        setStoredBusinessId(bootstrap.data.business.id);
        if (!bootstrap.data.isNewBusiness) await restoreBusinessChoice(previousBusinessId);
      } else if (bootstrap.error) { throw new Error(bootstrap.error); }
      else { throw new Error("Could not create workspace. Please try again."); }
      fireSensory("confirm");
      navigating = true;
      const destination = fromPath === "/app" ? "/app/key/void" : fromPath;
      // Full navigation in real browsers bypasses any cached /app -> /auth/login
      // App Router redirect and keeps the button locked until the workspace loads.
      if (typeof window !== "undefined" && typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent)) {
        window.location.assign(destination);
      } else {
        router.push(destination);
      }
    } catch (err: unknown) {
      fireSensory("warning");
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      if (!navigating) setLoading(false);
    }
  };

  function applyLoginError(err: { code: string | null; message: string } | null) {
    const code = err?.code ?? "";
    const message = err?.message ?? "Sign in failed.";
    switch (code) {
      case "email_not_confirmed":
        setNeedsVerification(true);
        setError("Please verify your email before signing in.");
        return;
      case "invalid_credentials":
        setError("That email and password don't match. Try again.");
        return;
      case "rate_limited":
        setError("Too many attempts. Wait up to 15 minutes and try again.");
        return;
      case "signin_unavailable":
      case "signup_unavailable":
        setError("Sign-in is temporarily unavailable. Please try again shortly.");
        return;
      case "signin_failed":
        setError("Sign in failed. Please try again.");
        return;
      case "password_reset_required":
        setResetRequired(true);
        setError("Password reset required after a security event. Reset your password to sign in with it again, or continue with Google.");
        return;
      default:
        setError(message);
    }
  }

  const handleResendVerification = async () => {
    if (!email.trim()) { setError("Enter your email address first."); return; }
    setResendNote(null); setResending(true);
    try {
      const res = await identityResendVerification(email.trim());
      if (res.status === 429 || res.rawError?.code === "rate_limited") {
        setResendNote("Too many attempts. Wait up to an hour and try again.");
      } else if (res.error) {
        setResendNote(res.error);
      } else if (res.data?.cooldownRemainingMs && res.data.cooldownRemainingMs > 0) {
        const seconds = Math.ceil(res.data.cooldownRemainingMs / 1000);
        setResendNote(`Please wait ${seconds}s before requesting another email.`);
      } else {
        setResendNote("Verification email sent. Check your inbox.");
      }
    } catch (err: unknown) {
      setResendNote(err instanceof Error ? err.message : "Resend failed");
    } finally { setResending(false); }
  };

  const heading =
    mode === "forgot"
      ? (resetSent ? "Check your inbox" : "Reset password")
      : mode === "magic"
        ? (magicLinkSent ? "Check your inbox" : "Email sign-in link")
        : "Welcome back";

  const subheading =
    mode === "forgot"
      ? (resetSent ? "We sent you a password reset link" : "Enter your email to receive a reset link")
      : mode === "magic"
        ? (magicLinkSent ? "We sent you a sign-in link" : "Enter your email to receive a sign-in link")
        : "Sign in to your workspace";

  const showInboxConfirmation = (mode === "forgot" && resetSent) || (mode === "magic" && magicLinkSent);

  return (
    <AuthShell
      headlineTop="Your business,"
      headlineAccent="in one place."
      subtitle="The AI-powered operating system built for Caribbean businesses."
    >
      <div className="text-center mb-7">
        {/* Mobile borderless suspended Option A 3D KEY (desktop displays the 252px centerpiece on the left) */}
        <div className="lg:hidden relative flex justify-center mb-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-36 w-36 rounded-full bg-[radial-gradient(circle_at_38%_38%,rgba(249,115,22,0.24),transparent_60%),radial-gradient(circle_at_68%_56%,rgba(20,184,166,0.18),transparent_64%)] blur-2xl"
          />
          <KeyHologram3DLazy
            size={140}
            state={showInboxConfirmation ? "confirmed" : mode === "magic" ? "listening" : "idle"}
            mood={showInboxConfirmation ? "emerald" : mode === "magic" ? "teal" : "amber"}
            preset="obsidian-void-keyhole"
            enableZoom={false}
          />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#faf8f5]">
          {heading}
        </h1>
        <p className="text-sm mt-1.5 text-neutral-400">
          {subheading}
        </p>
      </div>

      <div className="relative">
        {showInboxConfirmation ? (
          <div className="flex flex-col items-center gap-5 animate-kf-slide-in-up-sm">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-orange-500/12 border border-orange-500/25">
              <Mail className="w-7 h-7 text-orange-400" aria-hidden="true" />
            </div>
            <p className="text-sm text-center text-neutral-400 leading-relaxed">
              {mode === "magic" ? (
                <>
                  If an account exists for <span className="font-semibold text-orange-400">{email}</span>, you will receive a sign-in link.
                </>
              ) : (
                <>
                  If an account exists for <span className="font-semibold text-orange-400">{email}</span>, you will receive a password reset link.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setResetSent(false);
                setMagicLinkSent(false);
                setError(null);
              }}
              suppressHydrationWarning
              className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#f97316] to-[#ea580c] hover:brightness-110 transition-all shadow-[0_0_30px_-8px_rgba(249,115,22,0.5)]"
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4 animate-kf-slide-in-up-sm">
            {/* Google / Gmail 1-tap sign-in right up front */}
            {mode === "login" && SUPABASE_CONFIGURED && (
              <>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle(setError)}
                  suppressHydrationWarning
                  className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm bg-white text-neutral-900 hover:bg-neutral-100 transition-colors shadow-sm"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span>Continue with Google</span>
                  {lastMethod === "google" && (
                    <span className="rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-700">
                      Last used
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-3 my-0.5">
                  <div className="flex-1 h-px bg-white/[0.1]" />
                  <span className="text-xs text-neutral-500">or</span>
                  <div className="flex-1 h-px bg-white/[0.1]" />
                </div>
              </>
            )}

            <div className="flex flex-col gap-3 overflow-hidden">
              {banner && (
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 animate-kf-slide-in-up-sm">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  {banner}
                </div>
              )}
              {error && (
                <div className="flex flex-col gap-2 px-3.5 py-2.5 rounded-xl text-sm bg-red-500/10 text-red-400 border border-red-500/20 animate-kf-slide-in-up-sm">
                  <div className="flex items-center gap-2.5">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    <span className="flex-1">{error}</span>
                  </div>
                  {error.toLowerCase().includes("don't match") && (
                    <div className="pl-6.5">
                      <Link
                        href="/auth/signup"
                        className="text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors"
                      >
                        Don&apos;t have an account? Create one →
                      </Link>
                    </div>
                  )}
                  {resetRequired && (
                    <div className="pl-6.5">
                      <button
                        type="button"
                        onClick={() => { setMode("forgot"); setError(null); setBanner(null); setResetRequired(false); }}
                        suppressHydrationWarning
                        className="text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors"
                      >
                        Reset your password →
                      </button>
                    </div>
                  )}
                  {needsVerification && (
                    <div className="flex flex-col gap-1 pl-6.5">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={resending}
                        suppressHydrationWarning
                        className="self-start text-xs font-medium text-orange-400 hover:text-orange-300 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                      >
                        {resending ? <><Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> Sending...</> : "Resend verification email"}
                      </button>
                      {resendNote && (
                        <span className="text-xs text-neutral-400">{resendNote}</span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-neutral-400">Email</label>
                {mode === "login" && lastMethod === "email" && (
                  <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[10px] font-medium text-orange-300">
                    Last used
                  </span>
                )}
              </div>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" aria-hidden="true" />
                <input
                  ref={emailInputRef}
                  required type="email" value={email} autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  suppressHydrationWarning
                  className="w-full pl-10 pr-3.5 py-3 rounded-xl text-sm outline-none transition-colors bg-white/[0.04] border border-white/[0.12] text-[#faf8f5] placeholder:text-neutral-500 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/20"
                  placeholder="you@example.com"
                />
              </div>
            </div>

            {mode === "login" && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-neutral-400">Password</label>
                  <button
                    type="button"
                    onClick={() => { setMode("forgot"); setError(null); setBanner(null); }}
                    suppressHydrationWarning
                    className="text-xs text-orange-400 hover:text-orange-300 transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" aria-hidden="true" />
                  <input
                    ref={passwordInputRef}
                    required type={showPassword ? "text" : "password"} value={password} autoComplete="current-password"
                    onChange={(e) => setPassword(e.target.value)}
                    suppressHydrationWarning
                    className="w-full pl-10 pr-12 py-3 rounded-xl text-sm outline-none transition-colors bg-white/[0.04] border border-white/[0.12] text-[#faf8f5] placeholder:text-neutral-500 focus:border-orange-500/60 focus:ring-2 focus:ring-orange-500/20"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    suppressHydrationWarning
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !hydrated}
              data-hydrated={hydrated ? "1" : "0"}
              suppressHydrationWarning
              className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[#f97316] to-[#ea580c] hover:brightness-110 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-[0_0_32px_-8px_rgba(249,115,22,0.55)]"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  {mode === "login" ? "Signing in..." : "Sending..."}
                </>
              ) : (
                <>
                  {mode === "forgot"
                    ? "Send reset link"
                    : mode === "magic"
                      ? "Send sign-in link"
                      : "Sign in"}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>

            {mode === "login" && SUPABASE_CONFIGURED && (
              <button
                type="button"
                onClick={() => { setMode("magic"); setError(null); setBanner(null); }}
                suppressHydrationWarning
                className="w-full py-2.5 px-4 rounded-xl text-xs font-medium text-neutral-300 border border-white/[0.09] bg-white/[0.025] hover:bg-white/[0.06] hover:border-teal-400/30 transition-colors flex items-center justify-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                <span>Email me a sign-in link</span>
                {lastMethod === "magic_link" && (
                  <span className="rounded-full border border-teal-500/35 bg-teal-500/12 px-2 py-0.5 text-[10px] text-teal-300">
                    Last used
                  </span>
                )}
              </button>
            )}

            {(mode === "forgot" || mode === "magic") && (
              <button
                type="button"
                onClick={() => { setMode("login"); setError(null); }}
                suppressHydrationWarning
                className="flex items-center justify-center gap-1.5 text-sm text-neutral-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Back to sign in
              </button>
            )}

            {mode === "login" && (
              <p className="text-center text-sm text-neutral-400 pt-2">
                New to KEYFLOWOS?{" "}
                <Link href="/auth/signup" className="font-medium text-orange-400 hover:text-orange-300 transition-colors">
                  Create your workspace
                </Link>
              </p>
            )}
          </form>
        )}
      </div>
    </AuthShell>
  );
}
