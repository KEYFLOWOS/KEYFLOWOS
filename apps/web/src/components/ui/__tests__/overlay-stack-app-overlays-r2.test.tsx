/**
 * P308b R2 runtime regression specs (D-331 RED -> FIX).
 *
 * Covers the concrete runtime/a11y bugs caught in R1 Dual Review:
 *  1. DatabaseBulkBar unmounting barRef when selectedCount drops to 0 while
 *     activeBulkAction stays truthy must NOT leave a detached ghost layer eating Escape.
 *  2. PaymentRecordModal over-payment alertdialog traps Tab focus inside the
 *     alertdialog (SideSheet yields its trap to nested modal layers) and closes on Escape.
 *  3. ProductFormModal guards `saving === true` on Escape so an in-flight save cannot
 *     be dismissed via Escape.
 */
import React, { useRef, useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const stableMotionValue = { set: vi.fn(), get: () => 0, on: () => () => {} };
const stableDragControls = { start: vi.fn() };
const motionCache = new Map<string, React.ForwardRefExoticComponent<Record<string, unknown>>>();

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useMotionValue: () => stableMotionValue,
  useTransform: () => stableMotionValue,
  useDragControls: () => stableDragControls,
  motion: new Proxy(
    {},
    {
      get: (_t, tag: string) => {
        if (!motionCache.has(tag)) {
          const Comp = React.forwardRef<HTMLElement, Record<string, unknown>>(function MockMotion(
            {
              children,
              initial: _i,
              animate: _a,
              exit: _e,
              transition: _tr,
              drag: _d,
              dragListener: _dl,
              dragControls: _dc,
              dragConstraints: _dco,
              dragElastic: _de,
              onDragEnd: _ode,
              layoutId: _lid,
              whileHover: _wh,
              whileTap: _wt,
              ...rest
            },
            ref,
          ) {
            return React.createElement(tag, { ...rest, ref }, children as React.ReactNode);
          });
          motionCache.set(tag, Comp);
        }
        return motionCache.get(tag);
      },
    },
  ),
}));

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => React.createElement("img", { alt: "", ...props }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/client", () => ({
  getInvoice: vi.fn().mockResolvedValue({ data: { paidAmount: 0, remaining: 100 } }),
  scanReceiptForPayment: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock("@/hooks/use-upload", () => ({
  useUpload: () => ({ uploadFile: vi.fn(), isUploading: false }),
}));

import { hasOpenLayers, useOverlayLayer } from "../overlay-stack";
import { DatabaseBulkBar } from "@/app/app/crm/pipeline/database-bulk-bar";
import { PaymentRecordModal } from "@/app/app/finance/components/payment-record-modal";
import { ProductFormModal } from "@/app/app/commerce/products/product-form-modal";

function pressEscape(target: Document | Element | Window = document.body) {
  fireEvent.keyDown(target, { key: "Escape", code: "Escape" });
}

describe("P308b R2: overlay lifecycle, modal focus trap, and in-flight save guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("DatabaseBulkBar does not leave a ghost overlay layer when selectedCount drops to 0 while activeBulkAction is set", () => {
    const onUnderlyingClose = vi.fn();

    function Harness() {
      const [selectedCount, setSelectedCount] = useState(2);
      const [activeBulkAction, setActiveBulkAction] = useState<"status" | null>(null);
      const underlyingRef = useRef<HTMLDivElement>(null);
      useOverlayLayer(true, underlyingRef, onUnderlyingClose);

      return (
        <>
          <div ref={underlyingRef} role="dialog" aria-label="Underlying sheet">
            Underlying
          </div>
          <DatabaseBulkBar
            selectedCount={selectedCount}
            bulkActing={false}
            activeBulkAction={activeBulkAction}
            onSetBulkAction={(a) => setActiveBulkAction(a as "status" | null)}
            bulkTagInput=""
            onBulkTagInputChange={vi.fn()}
            onBulkStatusChange={vi.fn()}
            onBulkAddTags={vi.fn()}
            onBulkAddToList={vi.fn()}
            onBulkRelationshipTypeChange={vi.fn()}
            onBulkPriorityChange={vi.fn()}
            onBulkToggleFavorite={vi.fn()}
            onBulkArchive={vi.fn()}
            onBulkDelete={vi.fn()}
            onClearSelection={vi.fn()}
            availableLists={[]}
          />
          <button type="button" onClick={() => setActiveBulkAction("status")}>
            Open bulk action
          </button>
          <button type="button" onClick={() => setSelectedCount(0)}>
            Uncheck all
          </button>
        </>
      );
    }

    render(<Harness />);
    // Open bulk action AFTER underlying layer so barRef sits above underlyingRef in the stack
    fireEvent.click(screen.getByRole("button", { name: "Open bulk action" }));
    // Drop selectedCount to 0 without clearing activeBulkAction (as use-database-state.toggleSelect does)
    fireEvent.click(screen.getByRole("button", { name: "Uncheck all" }));

    // Next Escape MUST reach the underlying layer — not be swallowed by a detached barRef ghost!
    pressEscape();
    expect(onUnderlyingClose).toHaveBeenCalledTimes(1);
  });

  it("PaymentRecordModal traps Tab inside the over-payment alertdialog so focus never escapes the SideSheet", async () => {
    const onClose = vi.fn();
    const invoice = {
      id: "inv-overpay-1",
      invoiceNumber: "INV-001",
      total: 100,
      currency: "TTD",
      status: "SENT",
      payments: [],
    } as unknown as Parameters<typeof PaymentRecordModal>[0]["invoice"];

    render(
      <PaymentRecordModal
        invoice={invoice}
        businessId={null}
        loading={false}
        onClose={onClose}
        onSubmit={vi.fn()}
      />,
    );

    const amountInput = screen.getByRole("spinbutton") as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "250" } });

    const submitBtn = screen.getByRole("button", { name: /record payment/i });
    fireEvent.click(submitBtn);

    const alertDialog = await screen.findByRole("alertdialog");
    const buttons = Array.from(alertDialog.querySelectorAll("button"));
    expect(buttons.length).toBeGreaterThanOrEqual(2);

    const firstBtn = buttons[0];
    const lastBtn = buttons[buttons.length - 1];
    lastBtn.focus();
    expect(document.activeElement).toBe(lastBtn);

    // Tabbing forward from the last button in the overpay alertdialog MUST wrap to the first button
    const tabEvent = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstBtn);

    // Escape closes overpay alertdialog first, keeping SideSheet open
    pressEscape();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ProductFormModal does NOT close on Escape while saving is in progress", () => {
    const onClose = vi.fn();
    const form = {
      name: "Widget",
      description: "",
      price: "50",
      category: "PRODUCT" as "SERVICE" | "PRODUCT" | "PACKAGE",
      duration: "",
      imageUrl: "",
      sku: "",
      isActive: true,
    };

    render(
      <ProductFormModal
        open={true}
        editingProductId="prod-1"
        productForm={form}
        setProductForm={vi.fn()}
        formError={null}
        saving={true}
        imagePreview={null}
        setImagePreview={vi.fn()}
        onClose={onClose}
        onSave={vi.fn()}
        onRemoveImage={vi.fn()}
      />,
    );

    expect(hasOpenLayers()).toBe(true);
    pressEscape();
    expect(onClose).not.toHaveBeenCalled();
  });
});
