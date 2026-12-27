import { getApiBase } from "@/lib/api-base";
import type { Metadata, ResolvingMetadata } from "next";
import { PresenceTracker } from "../../_lib/PresenceTracker";
import { StorefrontTrackingPixels } from "./components/storefront-tracking-pixels";

const API_BASE = getApiBase();

type Props = {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
};

async function fetchBusiness(slug: string) {
  try {
    const res = await fetch(`${API_BASE}/identity/businesses/slug/${encodeURIComponent(slug)}`, {
      next: { revalidate: 300 },
    });
    if (res.ok) return await res.json();
    const fallback = await fetch(`${API_BASE}/identity/businesses/public/${encodeURIComponent(slug)}`, {
      next: { revalidate: 300 },
    });
    if (fallback.ok) return await fallback.json();
    return null;
  } catch (__nfErr) { console.warn(`[layout] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}

async function fetchStorefrontConfig(slug: string) {
  try {
    const res = await fetch(`${API_BASE}/site/storefront/public/${encodeURIComponent(slug)}`, {
      next: { revalidate: 300 },
    });
    if (res.ok) {
      const data = await res.json();
      return data?.storefront ?? data?.storefrontConfig ?? null;
    }
    return null;
  } catch (__nfErr) { console.warn(`[layout] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return null;
  }
}

export async function generateMetadata(
  { params }: Props,
  _parent: ResolvingMetadata
): Promise<Metadata> {
  const { slug } = await params;
  const biz = await fetchBusiness(slug);

  if (!biz) {
    return {
      title: "Store Not Found | KeyFlowOS",
      description: "This store could not be found.",
    };
  }

  const sfConfig = await fetchStorefrontConfig(slug);
  const seo = sfConfig?.seo as { metaTitle?: string; metaDescription?: string; ogImage?: string; socialImage?: string } | undefined;
  const brandKit = sfConfig?.brandKit as { faviconUrl?: string } | undefined;

  const title = seo?.metaTitle || `${biz.name} | Book Online`;
  const description = seo?.metaDescription || biz.tagline || `Book an appointment with ${biz.name} online.`;
  const ogImage = seo?.ogImage || seo?.socialImage || biz.logoUrl;
  const faviconUrl = brandKit?.faviconUrl || biz.logoUrl || undefined;

  return {
    title,
    description,
    ...(faviconUrl ? { icons: { icon: faviconUrl } } : {}),
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "KeyFlowOS",
      ...(ogImage ? { images: [{ url: ogImage, width: ogImage === biz.logoUrl ? 200 : 1200, height: ogImage === biz.logoUrl ? 200 : 630, alt: biz.name }] } : {}),
    },
    twitter: {
      card: seo?.ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

export default async function BookingLayout({ params, children }: Props) {
  const { slug } = await params;
  const [biz, sfConfig] = await Promise.all([fetchBusiness(slug), fetchStorefrontConfig(slug)]);
  const tracking = (sfConfig?.tracking ?? {}) as {
    metaPixelId?: string;
    ga4MeasurementId?: string;
    tiktokPixelId?: string;
  };
  return (
    <>
      <PresenceTracker businessId={biz?.id ?? null} />
      <StorefrontTrackingPixels
        metaPixelId={tracking.metaPixelId}
        ga4MeasurementId={tracking.ga4MeasurementId}
        tiktokPixelId={tracking.tiktokPixelId}
      />
      {children}
    </>
  );
}
