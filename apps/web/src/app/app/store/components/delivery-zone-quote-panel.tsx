"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, MapPin, ShieldCheck } from "lucide-react";
import { quoteDeliveryByZone, type ServiceZonePolygon } from "@keyflow/shared";

function makeBoxPolygon(
  centerLat: number,
  centerLng: number,
  halfDeltaDeg: number,
): ServiceZonePolygon["vertices"] {
  return [
    { lat: centerLat - halfDeltaDeg, lng: centerLng - halfDeltaDeg },
    { lat: centerLat - halfDeltaDeg, lng: centerLng + halfDeltaDeg },
    { lat: centerLat + halfDeltaDeg, lng: centerLng + halfDeltaDeg },
    { lat: centerLat + halfDeltaDeg, lng: centerLng - halfDeltaDeg },
  ];
}

export interface DeliveryZoneQuotePanelProps {
  currency?: string;
}

export function DeliveryZoneQuotePanel({ currency = "TTD" }: DeliveryZoneQuotePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [originLat, setOriginLat] = useState("10.6596");
  const [originLng, setOriginLng] = useState("-61.5086");
  const [destLat, setDestLat] = useState("10.6720");
  const [destLng, setDestLng] = useState("-61.5200");
  const [baseFee, setBaseFee] = useState("35");
  const [perKmFee, setPerKmFee] = useState("6");
  const [zoneRadiusDeg, setZoneRadiusDeg] = useState("0.15");
  const [prepMinutes, setPrepMinutes] = useState("15");

  const quote = useMemo(() => {
    const oLat = Number(originLat);
    const oLng = Number(originLng);
    const dLat = Number(destLat);
    const dLng = Number(destLng);
    const base = Number(baseFee);
    const perKm = Number(perKmFee);
    const delta = Number(zoneRadiusDeg);
    const prep = Number(prepMinutes);

    if (
      !Number.isFinite(oLat) ||
      !Number.isFinite(oLng) ||
      !Number.isFinite(dLat) ||
      !Number.isFinite(dLng)
    ) {
      return { error: "Origin and destination coordinates must be valid numbers.", result: null };
    }
    if (!Number.isFinite(base) || base < 0 || !Number.isFinite(perKm) || perKm < 0) {
      return { error: "Base fee and per-km fee must be 0 or greater.", result: null };
    }
    if (!Number.isFinite(delta) || delta <= 0 || delta > 10) {
      return { error: "Zone coverage span (degrees) must be between 0.01 and 10.", result: null };
    }
    if (!Number.isFinite(prep) || prep < 0) {
      return { error: "Prep time must be 0 or more minutes.", result: null };
    }

    try {
      const zones: ServiceZonePolygon[] = [
        {
          id: "zone_metro_core",
          name: "Primary Service Zone",
          vertices: makeBoxPolygon(oLat, oLng, delta),
          baseFeeCents: Math.round(base * 100),
          perKmCents: Math.round(perKm * 100),
        },
      ];

      const result = quoteDeliveryByZone({
        origin: { lat: oLat, lng: oLng },
        destination: { lat: dLat, lng: dLng },
        zones,
        prepMinutes: Math.round(prep),
      });
      return { error: null, result };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Unable to calculate delivery quote.",
        result: null,
      };
    }
  }, [originLat, originLng, destLat, destLng, baseFee, perKmFee, zoneRadiusDeg, prepMinutes]);

  const safeCurrency = (currency || "TTD").trim().toUpperCase();

  return (
    <section
      aria-label="Deterministic delivery zone quote calculator"
      className="rounded-xl border border-border bg-background/60"
    >
      <button
        type="button"
        data-testid="delivery-zone-quote-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/30 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold">Spatial Delivery-Zone Quote Tester</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Haversine + Polygon · 0 LLM calls
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              Test polygon coverage, exact Haversine distance, integer-cent fee, and delivery ETA.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-3" data-testid="delivery-zone-quote-body">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Store origin lat</span>
              <input
                type="number"
                step="0.0001"
                aria-label="Store origin latitude"
                value={originLat}
                onChange={(e) => setOriginLat(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Store origin lng</span>
              <input
                type="number"
                step="0.0001"
                aria-label="Store origin longitude"
                value={originLng}
                onChange={(e) => setOriginLng(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Destination lat</span>
              <input
                type="number"
                step="0.0001"
                aria-label="Destination latitude"
                value={destLat}
                onChange={(e) => setDestLat(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Destination lng</span>
              <input
                type="number"
                step="0.0001"
                aria-label="Destination longitude"
                value={destLng}
                onChange={(e) => setDestLng(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>

            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Base fee ({safeCurrency})</span>
              <input
                type="number"
                min={0}
                step="0.5"
                aria-label="Base delivery fee"
                value={baseFee}
                onChange={(e) => setBaseFee(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Per-km fee ({safeCurrency})</span>
              <input
                type="number"
                min={0}
                step="0.5"
                aria-label="Per kilometer fee"
                value={perKmFee}
                onChange={(e) => setPerKmFee(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Zone span (± deg)</span>
              <input
                type="number"
                min={0.01}
                max={10}
                step="0.01"
                aria-label="Zone span degrees"
                value={zoneRadiusDeg}
                onChange={(e) => setZoneRadiusDeg(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px]">
              <span className="text-muted-foreground">Prep time (min)</span>
              <input
                type="number"
                min={0}
                aria-label="Preparation minutes"
                value={prepMinutes}
                onChange={(e) => setPrepMinutes(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs"
              />
            </label>
          </div>

          {quote.error ? (
            <div
              role="alert"
              data-testid="delivery-quote-error"
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              {quote.error}
            </div>
          ) : (
            quote.result && (
              <div
                className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs"
                data-testid="delivery-quote-output"
              >
                <div className="rounded-lg border border-border bg-card p-2.5">
                  <div className="text-[11px] text-muted-foreground">Coverage</div>
                  <div
                    className={`mt-0.5 font-semibold ${
                      quote.result.serviceable
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-red-700 dark:text-red-300"
                    }`}
                  >
                    {quote.result.serviceable
                      ? quote.result.zoneName ?? "Serviceable"
                      : "Outside Service Zone"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-2.5">
                  <div className="text-[11px] text-muted-foreground">Distance</div>
                  <div className="mt-0.5 font-semibold tabular-nums">
                    {quote.result.distanceKm} km
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-2.5">
                  <div className="text-[11px] text-muted-foreground">Quoted Fee</div>
                  <div className="mt-0.5 font-semibold tabular-nums">
                    {quote.result.serviceable
                      ? `${safeCurrency} ${(quote.result.feeCents / 100).toFixed(2)}`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-2.5">
                  <div className="text-[11px] text-muted-foreground">Est. ETA</div>
                  <div className="mt-0.5 font-semibold tabular-nums">
                    {quote.result.serviceable ? `${quote.result.etaMinutes} min` : "—"}
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
