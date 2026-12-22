"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Mic,
  Camera,
  ShoppingBag,
  CalendarPlus,
  UserPlus,
  FileText,
  X,
} from "lucide-react";

export interface CaptureAction {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly href: string;
  readonly icon: "sale" | "booking" | "contact" | "invoice";
}

/**
 * 1-thumb quick actions routed strictly to live V1 routes (never V1_HIDDEN_MODULES).
 */
export const UNIVERSAL_CAPTURE_ACTIONS: readonly CaptureAction[] = [
  {
    id: "quick-sale",
    label: "Quick Sale",
    description: "Ring up a cash, card, or link payment",
    href: "/app/commerce/quick-sale",
    icon: "sale",
  },
  {
    id: "new-booking",
    label: "New Booking",
    description: "Book an appointment or service slot",
    href: "/app/bookings",
    icon: "booking",
  },
  {
    id: "add-contact",
    label: "Quick Contact",
    description: "Save a name, WhatsApp & email in 3 fields",
    href: "/app/crm/contacts?action=new",
    icon: "contact",
  },
  {
    id: "new-invoice",
    label: "Invoice",
    description: "Create & send an invoice",
    href: "/app/commerce/invoices",
    icon: "invoice",
  },
];

function ActionIcon({ icon }: { icon: CaptureAction["icon"] }) {
  switch (icon) {
    case "sale":
      return <ShoppingBag className="w-4 h-4 text-primary" aria-hidden="true" />;
    case "booking":
      return <CalendarPlus className="w-4 h-4 text-primary" aria-hidden="true" />;
    case "contact":
      return <UserPlus className="w-4 h-4 text-primary" aria-hidden="true" />;
    case "invoice":
      return <FileText className="w-4 h-4 text-primary" aria-hidden="true" />;
  }
}

export interface UniversalCaptureBarProps {
  /** Under KEY_DISABLED (SEC-T4B-1 / FU-KEY-DISABLED-NAV-TODAY), omit the KEY voice/chat door. */
  keyDisabled?: boolean;
  /** Optional custom label for the primary quick-capture button. */
  quickLabel?: string;
}

/**
 * Universal 1-Thumb Capture Bar for Today (/app/command-center).
 * Keeps the highest-frequency business capture loops (+ Quick Action, Scan Expense, Voice / KEY)
 * one tap away on phones and compact screens without colliding with MobileBottomNavV2.
 */
export function UniversalCaptureBar({
  keyDisabled = false,
  quickLabel = "Quick Capture",
}: UniversalCaptureBarProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const navigate = (href: string, closeMenu = false) => {
    if (closeMenu) setMenuOpen(false);
    router.push(href);
  };

  return (
    <div
      data-testid="universal-capture-bar"
      className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 mt-4 flex flex-col items-center pointer-events-none"
    >
      {menuOpen && (
        <div
          role="region"
          aria-label="Quick capture actions"
          data-testid="universal-capture-menu"
          className="pointer-events-auto mb-2 w-full max-w-md rounded-2xl border border-border bg-card/95 backdrop-blur-md shadow-xl p-2 grid grid-cols-2 gap-1.5"
        >
          {UNIVERSAL_CAPTURE_ACTIONS.map((action) => (
            <button
              key={action.id}
              type="button"
              data-href={action.href}
              onClick={() => navigate(action.href, true)}
              className="text-left flex items-start gap-2.5 rounded-xl border border-border/50 bg-background/60 hover:bg-muted/60 px-3 py-2.5 min-h-[48px] transition-colors"
            >
              <span className="mt-0.5 shrink-0">
                <ActionIcon icon={action.icon} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-foreground leading-tight">
                  {action.label}
                </span>
                <span className="block text-xs text-muted-foreground leading-snug line-clamp-1">
                  {action.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card/95 backdrop-blur-md shadow-lg px-2 py-1.5">
        <button
          type="button"
          data-testid="capture-bar-quick-toggle"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground px-3.5 min-h-[44px] text-xs font-semibold shadow-sm hover:opacity-95 active:scale-95 transition-transform"
        >
          {menuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
          <span>{menuOpen ? "Close" : quickLabel}</span>
        </button>

        <button
          type="button"
          data-href="/app/expenses"
          onClick={() => navigate("/app/expenses")}
          data-testid="capture-bar-scan-receipt"
          className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 hover:bg-muted px-3 min-h-[44px] text-xs font-medium text-foreground transition-colors"
        >
          <Camera className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>Expense</span>
        </button>

        {!keyDisabled && (
          <button
            type="button"
            data-href="/app/key/chat"
            onClick={() => navigate("/app/key/chat")}
            data-testid="capture-bar-voice-key"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 hover:bg-muted px-3 min-h-[44px] text-xs font-medium text-foreground transition-colors"
          >
            <Mic className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>Voice</span>
          </button>
        )}
      </div>
    </div>
  );
}
