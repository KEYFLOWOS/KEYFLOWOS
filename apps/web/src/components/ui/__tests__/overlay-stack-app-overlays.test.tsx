// @vitest-environment jsdom
/**
 * P308b (FU-OVERLAY-STACK-APP-WIDE): Runtime stacking tests for app/* overlays.
 *
 * Verifies that app-route dialogs/drawers/menus:
 *   1. Close on Escape when topmost via the shared `overlay-stack`.
 *   2. Do NOT close (nor capture/swallow Escape ahead of a higher layer) when
 *      another `overlay-stack` modal (e.g., ConfirmDialog) is stacked above them.
 */
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("framer-motion", () => {
  const cache = new Map<string, React.ForwardRefExoticComponent<Record<string, unknown>>>();
  const stableMotionValue = { get: () => 0, set: () => {} };
  const stableDragControls = { start: () => {} };
  return {
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) => {
          let Comp = cache.get(prop);
          if (!Comp) {
            Comp = React.forwardRef(function MotionStub(
              { children, ...rest }: Record<string, unknown> & { children?: React.ReactNode },
              ref: React.Ref<HTMLElement>,
            ) {
              const clean: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(rest)) {
                if (
                  ![
                    "initial",
                    "animate",
                    "exit",
                    "transition",
                    "whileHover",
                    "whileTap",
                    "drag",
                    "dragControls",
                    "dragListener",
                    "dragConstraints",
                    "dragElastic",
                    "onDragEnd",
                    "layout",
                    "layoutId",
                  ].includes(k)
                ) {
                  clean[k] = v;
                }
              }
              return React.createElement(prop, { ...clean, ref }, children);
            });
            cache.set(prop, Comp);
          }
          return Comp;
        },
      },
    ),
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    useMotionValue: () => stableMotionValue,
    useTransform: () => 1,
    useDragControls: () => stableDragControls,
  };
});

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InvoiceMobileActions } from "@/app/app/commerce/components/invoice-mobile-actions";
import { ProductFormModal } from "@/app/app/commerce/products/product-form-modal";
import { CartDrawer } from "@/app/book/[slug]/components/cart-drawer";
import { BulkActionBar } from "@/app/app/crm/pipeline/bulk-action-bar";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function pressEscape() {
  fireEvent.keyDown(document, { key: "Escape" });
}

describe("P308b: app/* overlays cooperate with shared overlay-stack", () => {
  it("InvoiceMobileActions closes on Escape when topmost, and yields to ConfirmDialog stacked above it", () => {
    const onSheetClose = vi.fn();
    const onConfirmClose = vi.fn();

    function Harness() {
      const [sheetOpen, setSheetOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(true);
      return (
        <>
          <InvoiceMobileActions
            open={sheetOpen}
            onClose={() => {
              onSheetClose();
              setSheetOpen(false);
            }}
            invoiceNumber="INV-100"
            status="SENT"
            hasGmail={true}
          />
          <ConfirmDialog
            open={confirmOpen}
            title="Confirm action"
            message="Proceed?"
            onConfirm={() => setConfirmOpen(false)}
            onCancel={() => {
              onConfirmClose();
              setConfirmOpen(false);
            }}
          />
        </>
      );
    }

    render(<Harness />);

    pressEscape();
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onSheetClose).not.toHaveBeenCalled();

    pressEscape();
    expect(onSheetClose).toHaveBeenCalledTimes(1);
  });

  it("ProductFormModal does NOT steal Escape in capture phase when ConfirmDialog is stacked above it", () => {
    const onFormClose = vi.fn();
    const onConfirmClose = vi.fn();

    function Harness() {
      const [formOpen, setFormOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(true);
      const [form, setForm] = useState({
        name: "",
        description: "",
        price: "",
        category: "PRODUCT" as "SERVICE" | "PRODUCT" | "PACKAGE",
        duration: "",
        imageUrl: "",
        sku: "",
        isActive: true,
      });
      return (
        <>
          <ProductFormModal
            open={formOpen}
            editingProductId={null}
            productForm={form}
            setProductForm={setForm}
            formError={null}
            imagePreview={null}
            setImagePreview={vi.fn()}
            onClose={() => {
              onFormClose();
              setFormOpen(false);
            }}
            onSave={vi.fn()}
            onRemoveImage={vi.fn()}
          />
          <ConfirmDialog
            open={confirmOpen}
            title="Discard draft?"
            message="Sure?"
            onConfirm={() => setConfirmOpen(false)}
            onCancel={() => {
              onConfirmClose();
              setConfirmOpen(false);
            }}
          />
        </>
      );
    }

    render(<Harness />);

    pressEscape();
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onFormClose).not.toHaveBeenCalled();

    pressEscape();
    expect(onFormClose).toHaveBeenCalledTimes(1);
  });

  it("CartDrawer closes on Escape when topmost, and yields to ConfirmDialog stacked above it", () => {
    const onCartClose = vi.fn();
    const onConfirmClose = vi.fn();

    function Harness() {
      const [cartOpen, setCartOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(true);
      return (
        <>
          <CartDrawer
            cart={[]}
            cartOpen={cartOpen}
            cartCount={0}
            cartTotal={0}
            cartCurrency="TTD"
            primaryColor="#000"
            secondaryColor="#111"
            accentColor="#222"
            promoCode={null}
            slug="demo"
            onClose={() => {
              onCartClose();
              setCartOpen(false);
            }}
            onOpen={vi.fn()}
            onUpdateQuantity={vi.fn()}
            onRemoveFromCart={vi.fn()}
            onCheckout={vi.fn()}
            onApplyPromo={async () => ({ success: false })}
            onRemovePromo={vi.fn()}
          />
          <ConfirmDialog
            open={confirmOpen}
            title="Clear cart?"
            message="Remove all items?"
            onConfirm={() => setConfirmOpen(false)}
            onCancel={() => {
              onConfirmClose();
              setConfirmOpen(false);
            }}
          />
        </>
      );
    }

    render(<Harness />);

    pressEscape();
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onCartClose).not.toHaveBeenCalled();

    pressEscape();
    expect(onCartClose).toHaveBeenCalledTimes(1);
  });

  it("BulkActionBar delete confirmation closes only after a higher ConfirmDialog closes", () => {
    const onTopCancel = vi.fn();

    function Harness() {
      const [topOpen, setTopOpen] = useState(false);
      return (
        <>
          <BulkActionBar
            selectedCount={2}
            totalCount={5}
            onSelectAll={vi.fn()}
            onStatusChange={vi.fn()}
            onAddTag={vi.fn()}
            onBulkDelete={vi.fn()}
            onBroadcast={vi.fn()}
            onCancel={vi.fn()}
          />
          <button type="button" onClick={() => setTopOpen(true)}>
            Open top confirm
          </button>
          <ConfirmDialog
            open={topOpen}
            title="Top layer"
            message="On top of delete dialog"
            onConfirm={() => setTopOpen(false)}
            onCancel={() => {
              onTopCancel();
              setTopOpen(false);
            }}
          />
        </>
      );
    }

    render(<Harness />);

    // Open BulkActionBar's delete confirmation dialog
    fireEvent.click(screen.getByRole("button", { name: /delete/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Stack ConfirmDialog above it
    fireEvent.click(screen.getByRole("button", { name: "Open top confirm" }));
    expect(screen.getByText("Top layer")).toBeTruthy();

    // First Escape closes ONLY the top ConfirmDialog, leaving BulkActionBar's delete dialog open
    pressEscape();
    expect(onTopCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: /Delete 2 contact/i })).toBeTruthy();

    // Second Escape closes BulkActionBar's delete dialog
    pressEscape();
    expect(screen.queryByRole("heading", { name: /Delete 2 contact/i })).toBeNull();
  });
});
