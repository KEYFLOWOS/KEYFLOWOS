"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  User,
  AtSign,
  Building2,
  Phone,
  CheckCircle2,
  Loader2,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { bootstrapIdentity, identitySignup, identityResendVerification } from "@/lib/client";
import { setStoredToken, setStoredRefreshToken, setStoredBusinessId, clearAdminSession } from "@/lib/workspace";
import {
  generateCodeVerifier,
  generateCodeChallenge,
  storeCodeVerifier,
} from "@/lib/oauth-pkce";
import { useUsernameAvailability } from "@/hooks/use-username-availability";
import { checkUsernameAvailability } from "@/lib/username-availability";
import { AuthShell } from "../auth-shell";
import { setLastAuthMethod } from "../last-auth-method";
import { buildGoogleOAuthUrl, normalizeSupabaseUrl } from "../supabase-url";
import { fireSensory, playRuneChime } from "@/lib/sensory/sensory-engine";
import { KeyHologram3DLazy } from "@/components/ui/key-hologram-3d-lazy";
import { MagneticSurface } from "@/components/ui/magnetic-surface";

const SUPABASE_URL = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");
/** Validated Supabase URL required before enabling OAuth UI. */
const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL);

async function signUpWithGoogle(onError?: (msg: string) => void) {
  if (!SUPABASE_CONFIGURED || !SUPABASE_URL) {
    onError?.("Sign up failed. Please try again.");
    return;
  }
  fireSensory("tap");
  setLastAuthMethod("google");
  const origin = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  const redirectTo = `${origin.replace(/\/$/, "")}/auth/callback`;
  const ref = typeof window !== "undefined"
    ? window.localStorage.getItem("kf_referral_code") || new URLSearchParams(window.location.search).get("ref") || ""
    : "";
  if (ref && typeof window !== "undefined") {
    window.localStorage.setItem("kf_referral_code", ref);
  }
  const codeVerifier = generateCodeVerifier();
  storeCodeVerifier(codeVerifier);
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  const authUrl = buildGoogleOAuthUrl({
    supabaseUrl: SUPABASE_URL,
    redirectTo,
    codeChallenge,
  });
  if (!authUrl) {
    fireSensory("warning");
    onError?.("Sign up failed. Please try again.");
    return;
  }
  window.location.href = authUrl;
}

// P319 R3: matches server PasswordPolicyService (12+ chars, a letter, and a number).
const PW_RULES = [
  { label: "12 or more characters", test: (p: string) => p.length >= 12 },
  { label: "A letter", test: (p: string) => /[A-Za-z]/.test(p) },
  { label: "A number", test: (p: string) => /[0-9]/.test(p) },
];

const SIGNUP_CHOICE_KEY = "kf_signup_choice";
const PRICING_PLANS: Record<string, string> = { FLOW: "Flow", KEYFLOW: "KEY Assistant" };
const PRICING_CURRENCIES: Record<string, string> = { USD: "USD", TTD: "TTD" };

function pricingChoiceOf(query: string): { plan: string; currency: string } | null {
  const params = new URLSearchParams(query);
  const plan = params.get("plan") ?? "";
  const currency = params.get("currency") ?? "";
  return Object.hasOwn(PRICING_PLANS, plan) && Object.hasOwn(PRICING_CURRENCIES, currency) ? { plan, currency } : null;
}

export default function AuthSignup() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams?.toString() ?? "";
  const pricingChoice = useMemo(() => pricingChoiceOf(query), [query]);
  const [storedReferralCode] = useState<string | undefined>(() =>
    searchParams?.get("ref") || (typeof window !== "undefined" ? window.localStorage.getItem("kf_referral_code") || undefined : undefined)
  );
  const referralCode = searchParams?.get("ref") || storedReferralCode;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showProfileDetails, setShowProfileDetails] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const { status: usernameStatus, error: usernameError, check: checkUsername, reset: resetUsernameStatus } = useUsernameAvailability();

  const passwordChecks = useMemo(() => PW_RULES.map((r) => r.test(password)), [password]);
  const passwordStrength = passwordChecks.filter(Boolean).length;
  const passwordValid = passwordChecks.every(Boolean);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const runeLocksUnlocked = (emailValid ? 1 : 0) + passwordStrength;
  const prevRuneLocksRef = useRef(0);

  useEffect(() => {
    if (runeLocksUnlocked > prevRuneLocksRef.current) {
      playRuneChime(runeLocksUnlocked - 1);
    }
    prevRuneLocksRef.current = runeLocksUnlocked;
  }, [runeLocksUnlocked]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const id = setTimeout(() => setResendCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (referralCode && typeof window !== "undefined") {
      window.localStorage.setItem("kf_referral_code", referralCode);
    }
  }, [referralCode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!pricingChoice) window.localStorage.removeItem(SIGNUP_CHOICE_KEY);
  }, [pricingChoice]);

  useEffect(() => {
    if (!username.trim()) {
      resetUsernameStatus();
      return;
    }
    checkUsername(username);
  }, [username, checkUsername, resetUsernameStatus]);

  const hasCustomUsername = username.trim().length > 0;
  const usernameReady = !hasCustomUsername || usernameStatus === "available";
  const canCreateAccount = Boolean(email.trim() && password.trim() && passwordValid && usernameReady);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim()) { setError("Enter your email address."); return; }
    if (!passwordValid) { setError("Please meet all password requirements."); return; }

    if (hasCustomUsername) {
      if (usernameStatus === "checking") { setError("Checking username availability…"); return; }
      if (usernameStatus === "taken") { setError("That username is taken."); return; }
      if (usernameStatus === "unknown") { setError(usernameError || "Unable to verify username. Please check your connection and try again."); return; }
      if (usernameStatus !== "available") { setError("Please wait for username verification."); return; }
    }

    setError(null);
    setLoading(true);
    try {
      const trimmedUsername = username.trim();
      if (trimmedUsername) {
        const availability = await checkUsernameAvailability(trimmedUsername);
        if (availability.status === "unknown") {
          setError("Unable to verify username. Please check your connection and try again.");
          setLoading(false);
          return;
        }
        if (availability.status === "taken") {
          setError("That username is taken. Please choose another.");
          setShowProfileDetails(true);
          setLoading(false);
          return;
        }
      }

      const profileDraft = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: trimmedUsername,
        company: company.trim(),
        phone: phone.trim(),
      };
      window.localStorage.setItem("kf_profile_draft", JSON.stringify(profileDraft));
      if (trimmedUsername) window.localStorage.setItem("kf_username", trimmedUsername);
      window.localStorage.setItem("kf_email", email.trim());

      const result = await identitySignup({
        email: email.trim(),
        password,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        username: trimmedUsername || undefined,
        company: company.trim() || undefined,
        phone: phone.trim() || undefined,
        referralCode,
      });

      if (result.status === 429 || result.rawError?.code === "rate_limited") {
        setError("Too many attempts. Wait up to an hour and try again.");
        setLoading(false);
        return;
      }
      if (result.error || !result.data) {
        setError(result.error || "Sign up failed.");
        setLoading(false);
        return;
      }

      if (pricingChoice) {
        window.localStorage.setItem(SIGNUP_CHOICE_KEY, JSON.stringify({ ...pricingChoice, email: email.trim().toLowerCase() }));
      }
      setLastAuthMethod("email");

      const data = result.data;
      if (data.status === "authenticated") {
        clearAdminSession(); // RR-ADMIN-LOGOUT
        setStoredToken(data.accessToken);
        if (data.refreshToken) setStoredRefreshToken(data.refreshToken);
        const bootstrap = await bootstrapIdentity({
          email: email.trim(),
          username: trimmedUsername || undefined,
          name: `${firstName.trim()} ${lastName.trim()}`.trim() || undefined,
          firstName: firstName.trim() || undefined,
          lastName: lastName.trim() || undefined,
          phone: phone.trim() || undefined,
          company: company.trim() || undefined,
          referralCode,
        });
        if (bootstrap.data?.business?.id) {
          setStoredBusinessId(bootstrap.data.business.id);
        } else if (bootstrap.error) {
          fireSensory("warning");
          setError(bootstrap.error);
          setLoading(false);
          return;
        }
        fireSensory("confirm");
        router.refresh();
        router.replace("/app");
        return;
      }

      fireSensory("confirm");
      setPendingVerification(true);
    } catch (err: unknown) {
      fireSensory("warning");
      setError(err instanceof Error ? err.message : "Sign up failed. Please try again.");
    } finally { setLoading(false); }
  };

  const resendVerification = async () => {
    setResendNote(null); setResending(true);
    try {
      const res = await identityResendVerification(email.trim());
      if (res.status === 429 || res.rawError?.code === "rate_limited") {
        setResendNote({ kind: "error", text: "Too many attempts. Wait up to an hour and try again." });
      } else if (res.error) {
        setResendNote({ kind: "error", text: res.error });
      } else if (res.data?.cooldownRemainingMs && res.data.cooldownRemainingMs > 0) {
        const seconds = Math.ceil(res.data.cooldownRemainingMs / 1000);
        setResendCooldownSec(seconds);
        setResendNote({
          kind: "error",
          text: `Please wait ${seconds}s before requesting another email.`,
        });
      } else {
        setResendCooldownSec(60);
        setResendNote({
          kind: "success",
          text: "Verification email sent. Check your inbox.",
        });
      }
    } catch (err: unknown) {
      setResendNote({ kind: "error", text: err instanceof Error ? err.message : "Resend failed" });
    } finally { setResending(false); }
  };

  return (
    <AuthShell
      headlineTop="Start building"
      headlineAccent="your empire."
      subtitle="Bookings, invoices, payments and customers in one place, with a guided setup."
    >
      <div className="text-center mb-6">
        <div className="flex justify-center mb-2">
          <KeyHologram3DLazy
            size={124}
            state={pendingVerification || runeLocksUnlocked === 4 ? "confirmed" : runeLocksUnlocked > 0 ? "thinking" : "idle"}
            mood={pendingVerification || runeLocksUnlocked === 4 ? "emerald" : "amber"}
            enableZoom={false}
            exploded={runeLocksUnlocked >= 3 && !pendingVerification}
          />
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[hsl(30_20%_98%)]">
          {pendingVerification ? "Check your inbox" : "Create your account"}
        </h1>
        <p className="text-sm mt-1.5 text-[hsl(30_12%_58%)]">
          {pendingVerification
            ? "Verify your email to get started"
            : "Set up your workspace — add business details during guided onboarding."}
        </p>
        {pricingChoice && !pendingVerification && (
          <p className="text-xs mt-2.5 inline-block rounded-full border border-[hsl(24_95%_53%/0.25)] bg-[hsl(24_95%_53%/0.08)] px-3 py-1 text-[hsl(30_14%_78%)]">
            {`Plan picked on the pricing page: ${PRICING_PLANS[pricingChoice.plan]}, in ${PRICING_CURRENCIES[pricingChoice.currency]}.`}
          </p>
        )}
      </div>

      <MagneticSurface
        maxTilt={2.5}
        className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-[hsl(20_12%_7%/0.9)] backdrop-blur-2xl shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)]"
      >
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-[hsl(24_95%_55%/0.5)] to-transparent"
        />

        {pendingVerification ? (
          <div className="p-6 flex flex-col items-center gap-5 animate-kf-slide-in-up-sm">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-[hsl(24_95%_53%/0.12)] border border-[hsl(24_95%_53%/0.25)]">
              <Mail className="w-7 h-7 text-[hsl(24_95%_58%)]" aria-hidden="true" />
            </div>
            <div className="text-center">
              <p className="text-sm text-[hsl(30_12%_62%)]">We sent a verification link to</p>
              <p className="text-sm font-semibold mt-1 text-[hsl(24_95%_58%)]">{email}</p>
            </div>
            <div className="flex flex-col gap-3 w-full">
              {resendNote && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm border ${
                    resendNote.kind === "success"
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                      : "bg-red-500/10 text-red-400 border-red-500/20"
                  }`}
                >
                  {resendNote.kind === "success"
                    ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    : <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                  <span className="flex-1">{resendNote.text}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => router.push("/auth/login")}
                suppressHydrationWarning
                className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] hover:brightness-110 transition-all flex items-center justify-center gap-2"
              >
                I verified — sign in <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => { setPendingVerification(false); setResendNote(null); setResendCooldownSec(0); }}
                suppressHydrationWarning
                className="text-sm text-[hsl(30_12%_58%)] hover:text-[hsl(30_14%_82%)] transition-colors"
              >
                Edit info / try again
              </button>
              <button
                type="button"
                onClick={resendVerification}
                disabled={resending || resendCooldownSec > 0}
                suppressHydrationWarning
                className="text-sm text-[hsl(24_95%_58%)] hover:text-[hsl(24_95%_68%)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-1.5"
              >
                {resending
                  ? <><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Resending...</>
                  : resendCooldownSec > 0
                    ? `Resend available in ${resendCooldownSec}s`
                    : "Resend verification email"}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="p-6 flex flex-col gap-4 animate-kf-slide-in-up-sm">
            {/* Google / Gmail 1-tap signup first */}
            {SUPABASE_CONFIGURED && (
              <>
                <button
                  type="button"
                  onClick={() => void signUpWithGoogle(setError)}
                  suppressHydrationWarning
                  className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl font-semibold text-sm bg-white text-gray-800 hover:bg-gray-100 transition-colors shadow-sm"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  Continue with Google
                </button>

                <div className="flex items-center gap-3 my-0.5">
                  <div className="flex-1 h-px bg-white/[0.08]" />
                  <span className="text-xs text-[hsl(30_10%_42%)]">or</span>
                  <div className="flex-1 h-px bg-white/[0.08]" />
                </div>
              </>
            )}

            {error && (
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm bg-red-500/10 text-red-400 border border-red-500/20 animate-kf-slide-in-up-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                <span className="flex-1">{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[hsl(30_12%_62%)]">Email</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_42%)]" aria-hidden="true" />
                <input
                  required
                  type="email"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  suppressHydrationWarning
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.09] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_38%)] focus:border-[hsl(24_95%_53%/0.6)] focus:ring-2 focus:ring-[hsl(24_95%_53%/0.2)]"
                  placeholder="you@example.com"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[hsl(30_12%_62%)]">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_42%)]" aria-hidden="true" />
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  autoComplete="new-password"
                  onChange={(e) => setPassword(e.target.value)}
                  suppressHydrationWarning
                  className="w-full pl-10 pr-12 py-2.5 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.09] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_38%)] focus:border-[hsl(24_95%_53%/0.6)] focus:ring-2 focus:ring-[hsl(24_95%_53%/0.2)]"
                  placeholder="Create a strong password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  suppressHydrationWarning
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(30_10%_52%)] hover:text-[hsl(30_10%_78%)] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
              {password.length > 0 && (
                <div className="flex flex-col gap-2 mt-1">
                  <div className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="flex-1 h-1 rounded-full transition-colors duration-300"
                        style={{
                          background: i < passwordStrength
                            ? passwordStrength === 1
                              ? "hsl(0 84% 60%)"
                              : passwordStrength === 2
                                ? "hsl(45 93% 47%)"
                                : "hsl(142 72% 45%)"
                            : "hsl(20 10% 15%)",
                        }}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PW_RULES.map((rule, i) => (
                      <span
                        key={rule.label}
                        className={`text-[10px] px-2 py-0.5 rounded-full transition-colors border ${
                          passwordChecks[i]
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : "bg-white/[0.03] text-[hsl(30_10%_48%)] border-white/[0.06]"
                        }`}
                      >
                        {passwordChecks[i] ? "\u2713" : ""} {rule.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Progressive profiling toggle — collapsed by default so signup takes 2 fields */}
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02]">
              <button
                type="button"
                onClick={() => setShowProfileDetails((prev) => !prev)}
                aria-expanded={showProfileDetails}
                suppressHydrationWarning
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-[hsl(30_12%_66%)] hover:text-[hsl(30_20%_92%)] transition-colors"
              >
                <span>Add profile details (optional)</span>
                {showProfileDetails
                  ? <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
              </button>

              {showProfileDetails && (
                <div className="px-3.5 pb-3.5 pt-1 flex flex-col gap-3 border-t border-white/[0.06]">
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-[hsl(30_12%_60%)]">First name</label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_40%)]" aria-hidden="true" />
                        <input
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          suppressHydrationWarning
                          className="w-full pl-9 pr-3 py-2 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.08] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_35%)] focus:border-[hsl(24_95%_53%/0.5)]"
                          placeholder="John"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-[hsl(30_12%_60%)]">Last name</label>
                      <input
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        suppressHydrationWarning
                        className="w-full px-3 py-2 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.08] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_35%)] focus:border-[hsl(24_95%_53%/0.5)]"
                        placeholder="Doe"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-[hsl(30_12%_60%)]">Username</label>
                    <div className="relative">
                      <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_40%)]" aria-hidden="true" />
                      <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                        suppressHydrationWarning
                        className={`w-full pl-9 pr-9 py-2 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_35%)] ${
                          usernameStatus === "taken"
                            ? "border border-red-500/50 focus:border-red-500/50"
                            : usernameStatus === "available"
                              ? "border border-emerald-500/50 focus:border-emerald-500/50"
                              : usernameStatus === "unknown"
                                ? "border border-amber-500/50 focus:border-amber-500/50"
                                : "border border-white/[0.08] focus:border-[hsl(24_95%_53%/0.5)]"
                        }`}
                        placeholder="johndoe"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {usernameStatus === "checking" && <Loader2 className="w-4 h-4 text-[hsl(24_95%_53%)] animate-spin" aria-hidden="true" />}
                        {usernameStatus === "available" && <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />}
                        {usernameStatus === "taken" && <X className="w-4 h-4 text-red-400" aria-hidden="true" />}
                        {usernameStatus === "unknown" && <AlertCircle className="w-4 h-4 text-amber-400" aria-hidden="true" />}
                      </div>
                    </div>
                    {usernameStatus === "taken" && <p className="text-xs text-red-400">Taken — try another</p>}
                    {usernameStatus === "unknown" && <p className="text-xs text-amber-400">{usernameError || "Couldn’t verify username. Check your connection and try again."}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-[hsl(30_12%_60%)]">Company / brand</label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_40%)]" aria-hidden="true" />
                        <input
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          suppressHydrationWarning
                          className="w-full pl-9 pr-3 py-2 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.08] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_35%)] focus:border-[hsl(24_95%_53%/0.5)]"
                          placeholder="Acme Inc"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-[hsl(30_12%_60%)]">Phone</label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(30_10%_40%)]" aria-hidden="true" />
                        <input
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          suppressHydrationWarning
                          className="w-full pl-9 pr-3 py-2 rounded-xl text-sm outline-none transition-colors bg-white/[0.03] border border-white/[0.08] text-[hsl(30_20%_98%)] placeholder:text-[hsl(30_10%_35%)] focus:border-[hsl(24_95%_53%/0.5)]"
                          placeholder="+1 868 555-1234"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !canCreateAccount}
              suppressHydrationWarning
              className="w-full py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-[hsl(24_95%_53%)] to-[hsl(24_95%_45%)] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20"
            >
              {loading
                ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Creating account...</>
                : <>Create account <ArrowRight className="w-4 h-4" aria-hidden="true" /></>}
            </button>

            <p className="text-center text-sm text-[hsl(30_12%_58%)] pt-1">
              Already have an account?{" "}
              <Link href="/auth/login" className="font-medium text-[hsl(24_95%_58%)] hover:text-[hsl(24_95%_68%)] transition-colors">
                Sign in
              </Link>
            </p>
          </form>
        )}
      </MagneticSurface>
    </AuthShell>
  );
}
