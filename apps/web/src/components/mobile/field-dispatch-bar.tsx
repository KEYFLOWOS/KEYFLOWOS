"use client";

import { useState } from "react";
import { MapPin, MessageCircle, Navigation } from "lucide-react";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";

export interface FieldDispatchBarProps {
  /** Destination address or coordinates for Google Maps / Waze navigation. */
  location?: string | null;
  locationLatLng?: { lat: number; lng: number } | null;
  customerName?: string | null;
  customerPhone?: string | null;
  businessName?: string | null;
  serviceName?: string | null;
}

function buildMapsLink(
  location?: string | null,
  coords?: { lat: number; lng: number } | null,
  provider: "google" | "waze" = "google",
): string | null {
  if (coords) {
    return provider === "waze"
      ? `https://waze.com/ul?ll=${coords.lat},${coords.lng}&navigate=yes`
      : `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`;
  }
  const trimmed = location?.trim();
  if (!trimmed) return null;
  const q = encodeURIComponent(trimmed);
  return provider === "waze"
    ? `https://waze.com/ul?q=${q}&navigate=yes`
    : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
}

/**
 * 1-tap Field Dispatch Bar for mobile service jobs & deliveries:
 * launches Google Maps or Waze turn-by-turn navigation and builds an "On My Way" WhatsApp ETA message.
 */
export function FieldDispatchBar({
  location,
  locationLatLng,
  customerName,
  customerPhone,
  businessName,
  serviceName,
}: FieldDispatchBarProps) {
  const [etaMinutes, setEtaMinutes] = useState<number>(15);

  const googleUrl = buildMapsLink(location, locationLatLng, "google");
  const wazeUrl = buildMapsLink(location, locationLatLng, "waze");

  const greeting = customerName?.trim() ? `Hi ${customerName.trim()}, ` : "Hi! ";
  const from = businessName?.trim() ? `this is ${businessName.trim()}. ` : "";
  const svc = serviceName?.trim() ? `for your ${serviceName.trim()} ` : "";
  const etaText = `${greeting}${from}I am on my way ${svc}and should arrive in about ${etaMinutes} minutes.`;

  const whatsappUrl = customerPhone?.trim()
    ? buildWhatsAppLink({
        to: customerPhone,
        text: etaText,
        country: ownBusinessCountry(),
      })
    : null;

  if (!googleUrl && !whatsappUrl) return null;

  return (
    <div
      data-testid="field-dispatch-bar"
      className="rounded-2xl border border-border/70 bg-card/80 p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-primary" />
          Field Dispatch
        </span>
        {whatsappUrl && (
          <div className="inline-flex items-center gap-1 text-[11px]">
            <span className="text-muted-foreground">ETA:</span>
            {[10, 15, 30].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setEtaMinutes(mins)}
                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors ${
                  etaMinutes === mins
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {mins}m
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {googleUrl && (
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="dispatch-google-maps"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3 min-h-[40px] text-xs font-medium"
          >
            <MapPin className="w-3.5 h-3.5 text-primary" />
            Google Maps
          </a>
        )}
        {wazeUrl && (
          <a
            href={wazeUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="dispatch-waze"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3 min-h-[40px] text-xs font-medium"
          >
            <Navigation className="w-3.5 h-3.5 text-primary" />
            Waze
          </a>
        )}
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="dispatch-on-my-way"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 px-3 min-h-[40px] text-xs font-semibold"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            On My Way ({etaMinutes}m)
          </a>
        )}
      </div>
    </div>
  );
}
