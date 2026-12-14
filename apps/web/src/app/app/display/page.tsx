"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Maximize2, Minimize2, Monitor, Tv } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { getCachedBusiness } from "@/lib/workspace";
import {
  createDualScreenChannel,
  playPosTone,
  requestScreenWakeLock,
  type DualScreenMessage,
} from "@/lib/phone-bridge/device-runtime";
import { toggleElementFullscreen } from "@/lib/phone-bridge/screen-modes";

type DisplayMode = "customer" | "kitchen";

interface BasketState {
  readonly items: ReadonlyArray<{ name: string; quantity: number; lineTotal: number }>;
  readonly currency: string;
  readonly total: number;
}

interface PaymentQrState {
  readonly paymentUrl: string;
  readonly amount: number;
  readonly currency: string;
  readonly qrDataUrl: string | null;
}

interface KitchenTicket {
  readonly id: string;
  readonly orderNumber: string;
  readonly items: ReadonlyArray<{ name: string; quantity: number }>;
  readonly receivedAt: string;
}

/**
 * Secondary Screen (/app/display) for Laptop Dual-Screen POS, Tablet Counter Display,
 * and Fullscreen Smart Wall TV Kitchen Display Screen (KDS).
 *
 * Receives live BASKET_UPDATE, PAYMENT_QR, KITCHEN_ORDER, and CLEAR_DISPLAY events over
 * BroadcastChannel from /app/commerce/quick-sale with zero extra API polling, while
 * keeping the display awake via Screen Wake Lock.
 */
export default function MultiDeviceDisplayPage() {
  const [mode, setMode] = useState<DisplayMode>("customer");
  const [fullscreen, setFullscreen] = useState(false);
  const [basket, setBasket] = useState<BasketState | null>(null);
  const [paymentQr, setPaymentQr] = useState<PaymentQrState | null>(null);
  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const businessName = getCachedBusiness()?.name ?? "KEYFLOWOS Counter";

  useEffect(() => {
    let active = true;
    let wakeHandle: { release: () => Promise<void> } | null = null;
    void requestScreenWakeLock().then((h) => {
      if (!active) void h?.release();
      else wakeHandle = h;
    });
    return () => {
      active = false;
      void wakeHandle?.release();
    };
  }, []);

  useEffect(() => {
    const channel = createDualScreenChannel();
    const unsub = channel.subscribe((msg: DualScreenMessage) => {
      if (msg.type === "BASKET_UPDATE") {
        setPaymentQr(null);
        setBasket({ items: msg.items, currency: msg.currency, total: msg.total });
      } else if (msg.type === "PAYMENT_QR") {
        setBasket(null);
        playPosTone("paid");
        setPaymentQr({
          paymentUrl: msg.paymentUrl,
          amount: msg.amount,
          currency: msg.currency,
          qrDataUrl: null,
        });
        void QRCode.toDataURL(msg.paymentUrl, { width: 280, margin: 2, errorCorrectionLevel: "M" })
          .then((url) => {
            setPaymentQr((prev) =>
              prev && prev.paymentUrl === msg.paymentUrl ? { ...prev, qrDataUrl: url } : prev,
            );
          })
          .catch(() => {});
      } else if (msg.type === "KITCHEN_ORDER") {
        playPosTone("scan");
        setTickets((prev) => [
          {
            id: `${msg.orderNumber}-${Date.now()}`,
            orderNumber: msg.orderNumber,
            items: msg.items,
            receivedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          },
          ...prev,
        ]);
      } else if (msg.type === "CLEAR_DISPLAY") {
        setBasket(null);
        setPaymentQr(null);
      }
    });
    return () => {
      unsub();
      channel.close();
    };
  }, []);

  const handleFullscreen = async () => {
    const next = await toggleElementFullscreen();
    setFullscreen(next);
  };

  const bumpTicket = (id: string) => {
    setTickets((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <div
      data-testid="multi-device-display-page"
      className="min-h-[calc(100dvh-4rem)] w-full px-4 py-5 sm:px-8 sm:py-6 flex flex-col gap-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
            {mode === "customer" ? "Customer-Facing Display" : "Kitchen / Queue Wall TV"}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{businessName}</h1>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Display mode" className="inline-flex rounded-xl border border-border bg-card p-1 text-xs">
            <button
              type="button"
              data-testid="display-mode-customer"
              aria-pressed={mode === "customer"}
              onClick={() => setMode("customer")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                mode === "customer" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Customer
            </button>
            <button
              type="button"
              data-testid="display-mode-kitchen"
              aria-pressed={mode === "kitchen"}
              onClick={() => setMode("kitchen")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors ${
                mode === "kitchen" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              Kitchen TV ({tickets.length})
            </button>
          </div>
          <button
            type="button"
            data-testid="display-fullscreen-btn"
            onClick={() => void handleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3 min-h-[38px] text-xs font-medium"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {fullscreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </header>

      {mode === "customer" ? (
        <main className="flex-1 flex flex-col justify-center max-w-2xl w-full mx-auto">
          {paymentQr ? (
            <div
              data-testid="display-payment-qr"
              className="rounded-3xl border border-border bg-card p-6 sm:p-8 text-center space-y-4 shadow-lg"
            >
              <p className="text-sm font-medium text-muted-foreground">Thank you! Scan for your digital receipt</p>
              <p className="text-3xl sm:text-4xl font-extrabold text-primary">
                {formatCurrency(paymentQr.amount, paymentQr.currency)}
              </p>
              {paymentQr.qrDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- QR data URL generated client-side
                <img
                  src={paymentQr.qrDataUrl}
                  alt="Customer receipt QR code"
                  width={260}
                  height={260}
                  className="mx-auto rounded-2xl bg-white p-3 shadow-sm"
                />
              )}
            </div>
          ) : basket && basket.items.length > 0 ? (
            <div
              data-testid="display-active-basket"
              className="rounded-3xl border border-border bg-card p-6 sm:p-8 space-y-5 shadow-lg"
            >
              <ul className="divide-y divide-border">
                {basket.items.map((item, idx) => (
                  <li key={`${item.name}-${idx}`} className="py-3 flex items-center justify-between text-base sm:text-lg">
                    <span className="font-medium">
                      {item.quantity}× {item.name}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(item.lineTotal, basket.currency)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="border-t border-border pt-4 flex items-baseline justify-between">
                <span className="text-lg font-medium text-muted-foreground">Total</span>
                <span data-testid="display-basket-total" className="text-3xl sm:text-4xl font-extrabold text-primary tabular-nums">
                  {formatCurrency(basket.total, basket.currency)}
                </span>
              </div>
            </div>
          ) : (
            <div
              data-testid="display-idle"
              className="rounded-3xl border border-dashed border-border bg-card/50 p-10 text-center space-y-2"
            >
              <Monitor className="w-10 h-10 mx-auto text-muted-foreground/60" />
              <p className="text-lg font-semibold">Ready for next customer</p>
              <p className="text-sm text-muted-foreground">
                Keep this window open on a second monitor or tablet — items rung up in Quick Sale appear here live.
              </p>
            </div>
          )}
        </main>
      ) : (
        <main className="flex-1">
          {tickets.length === 0 ? (
            <div
              data-testid="display-kds-empty"
              className="rounded-3xl border border-dashed border-border bg-card/50 p-10 text-center space-y-2 max-w-xl mx-auto"
            >
              <Tv className="w-10 h-10 mx-auto text-muted-foreground/60" />
              <p className="text-lg font-semibold">No active kitchen orders</p>
              <p className="text-sm text-muted-foreground">
                Completed Quick Sale orders stream here automatically for wall TVs and prep stations.
              </p>
            </div>
          ) : (
            <div data-testid="display-kds-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {tickets.map((ticket) => (
                <article
                  key={ticket.id}
                  className="rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <span className="text-lg font-extrabold">Order #{ticket.orderNumber}</span>
                      <span className="text-xs font-mono text-muted-foreground">{ticket.receivedAt}</span>
                    </div>
                    <ul className="space-y-1.5 text-base font-medium">
                      {ticket.items.map((item, idx) => (
                        <li key={`${ticket.id}-${idx}`}>
                          <span className="font-bold text-primary mr-2">{item.quantity}×</span>
                          {item.name}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => bumpTicket(ticket.id)}
                    className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Order Ready (Bump)
                  </button>
                </article>
              ))}
            </div>
          )}
        </main>
      )}
    </div>
  );
}
