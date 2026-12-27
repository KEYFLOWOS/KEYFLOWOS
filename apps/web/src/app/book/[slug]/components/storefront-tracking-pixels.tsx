"use client";

import Script from "next/script";

interface StorefrontTrackingPixelsProps {
  metaPixelId?: string | null;
  ga4MeasurementId?: string | null;
  tiktokPixelId?: string | null;
}

const META_PIXEL_RE = /^\d{8,20}$/;
const GA4_ID_RE = /^G-[A-Z0-9]{6,16}$/i;
const TIKTOK_PIXEL_RE = /^[A-Z0-9]{8,32}$/i;

/**
 * Strictly validated storefront marketing & analytics pixels (Meta Pixel, GA4, TikTok Pixel).
 * Rejects any non-matching ID before rendering a script tag to guarantee zero XSS injection.
 */
export function StorefrontTrackingPixels({
  metaPixelId,
  ga4MeasurementId,
  tiktokPixelId,
}: StorefrontTrackingPixelsProps) {
  const safeMeta = metaPixelId && META_PIXEL_RE.test(metaPixelId.trim()) ? metaPixelId.trim() : null;
  const safeGa4 = ga4MeasurementId && GA4_ID_RE.test(ga4MeasurementId.trim()) ? ga4MeasurementId.trim().toUpperCase() : null;
  const safeTiktok = tiktokPixelId && TIKTOK_PIXEL_RE.test(tiktokPixelId.trim()) ? tiktokPixelId.trim().toUpperCase() : null;

  if (!safeMeta && !safeGa4 && !safeTiktok) return null;

  return (
    <>
      {safeGa4 && (
        <>
          <Script
            id="kf-ga4-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(safeGa4)}`}
            strategy="afterInteractive"
          />
          <Script id="kf-ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${safeGa4}');`}
          </Script>
        </>
      )}

      {safeMeta && (
        <Script id="kf-meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${safeMeta}');fbq('track','PageView');`}
        </Script>
      )}

      {safeTiktok && (
        <Script id="kf-tiktok-pixel" strategy="afterInteractive">
          {`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${safeTiktok}');ttq.page();}(window,document,'ttq');`}
        </Script>
      )}
    </>
  );
}
