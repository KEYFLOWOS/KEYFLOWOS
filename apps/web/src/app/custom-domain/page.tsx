import { headers } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface ResolvedDomain {
  verified: boolean;
  slug: string | null;
  domain: string | null;
}

async function resolveCustomHost(host: string): Promise<ResolvedDomain | null> {
  const upstream = (process.env.KEYFLOW_API_INTERNAL_URL || "http://localhost:3001").replace(/\/$/, "");
  try {
    const res = await fetch(
      `${upstream}/site/storefront/public/__domain__?host=${encodeURIComponent(host)}`,
      { cache: "no-store", signal: AbortSignal.timeout(3000) },
    );
    if (!res.ok) return null;
    return (await res.json()) as ResolvedDomain;
  } catch {
    return null;
  }
}

export default async function CustomDomainResolverPage() {
  const h = await headers();
  const rawHost = h.get("x-forwarded-host") || h.get("host") || "";
  const cleanHost = rawHost.split(",")[0].trim().replace(/:\d+$/, "").toLowerCase();

  if (cleanHost) {
    const resolved = await resolveCustomHost(cleanHost);
    if (resolved?.verified && resolved.slug) {
      redirect(`/book/${encodeURIComponent(resolved.slug)}`);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0c0a09] text-stone-100 px-6">
      <div className="max-w-md w-full rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center space-y-3">
        <h1 className="text-xl font-semibold">Domain Setup Pending</h1>
        <p className="text-sm text-stone-400">
          {cleanHost ? `${cleanHost} is not yet verified on KeyFlowOS.` : "This custom domain is not yet configured."}
        </p>
        <p className="text-xs text-stone-500">
          Finish DNS TXT and CNAME verification inside Store &rarr; Launch &rarr; Custom Domain &amp; SSL to publish this site live.
        </p>
      </div>
    </main>
  );
}
