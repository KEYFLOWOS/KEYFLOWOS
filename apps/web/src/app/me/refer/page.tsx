"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Gift, Loader2, Share2 } from "lucide-react";
import { apiPost } from "@/lib/api";
import { DormantFeatureGate } from "@/components/dormant-feature-gate";

/**
 * S5 — Customer referral surface (`/me/refer`).
 *
 * A customer who has a confirmed booking or paid order on a storefront
 * lands here from a transactional email or order-confirmation deep
 * link and asks for their personal referral link.
 *
 * V1-AR-ACCESS-2 (C-8): the server answers one uniform acknowledgement for
 * any email (it states nothing about who is a customer and carries no code
 * or link), so this page shows that acknowledgement.
 */
type ReferralResponse = { received: boolean; message: string };

function ReferContent() {
  const params = useSearchParams();
  const initialSlug = params.get("slug") ?? "";
  const initialEmail = params.get("email") ?? "";

  const [slug, setSlug] = useState(initialSlug);
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReferralResponse | null>(null);

  // Auto-submit when the user lands with both `?slug=` and `?email=`
  // pre-filled (e.g. from a transactional email's deep-link).
  useEffect(() => {
    if (initialSlug && initialEmail && !result && !submitting) {
      void request();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function request() {
    if (!slug.trim() || !email.trim()) {
      setError("Both the storefront name and your email are required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data, error: err } = await apiPost<ReferralResponse>({
      path: `/site/storefront/public/${encodeURIComponent(slug.trim())}/customer-referral`,
      body: { email: email.trim() },
    });
    setSubmitting(false);
    if (err) {
      setError(err);
      return;
    }
    if (data) setResult(data);
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-orange-50 via-white to-teal-50 px-4 py-10 sm:py-16">
      <div className="max-w-md mx-auto">
        <div className="rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-8 text-center bg-gradient-to-br from-orange-500 to-amber-500 text-white">
            <Gift className="w-10 h-10 mx-auto mb-2 opacity-90" />
            <h1 className="text-xl font-bold tracking-tight">Refer a friend</h1>
            <p className="text-sm opacity-90 mt-1">
              Verified customers can share a personal link.
            </p>
          </div>

          <div className="p-6 space-y-4">
            {!result ? (
              <>
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-600 mb-1">Storefront name (slug)</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="e.g. trinidad-catering"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-orange-500 focus:outline-none text-sm"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-600 mb-1">Your email (the one used to book/order)</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-orange-500 focus:outline-none text-sm"
                  />
                </label>
                {error ? (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
                ) : null}
                <button
                  onClick={request}
                  disabled={submitting}
                  className="w-full py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                  Request my link
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Only customers with a confirmed booking or paid order can refer.
                </p>
              </>
            ) : (
              <>
                <div className="text-center pb-2">
                  <Check className="w-8 h-8 mx-auto mb-2 text-emerald-600" />
                  <p className="text-sm text-slate-700">{result.message}</p>
                </div>
                <button
                  onClick={() => { setResult(null); setError(null); }}
                  className="w-full text-[11px] text-slate-500 hover:text-slate-700 underline pt-1"
                >
                  Use a different email
                </button>
              </>
            )}
          </div>
        </div>
        <p className="text-center text-[11px] text-slate-400 mt-4">
          Powered by KeyFlow
        </p>
      </div>
    </main>
  );
}

export default function MeReferPage() {
  return (
    <DormantFeatureGate flag="growthPack" moduleKey="referrals" label="Referrals">
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500"><Loader2 className="w-5 h-5 animate-spin" /></div>}>
        <ReferContent />
      </Suspense>
    </DormantFeatureGate>
  );
}
