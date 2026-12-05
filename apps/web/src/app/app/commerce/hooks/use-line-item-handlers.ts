"use client";

import { useCallback } from "react";
import { InvoiceLineItem } from "../components/commerce-types";
import { Product, type Service } from "@/lib/client";

/**
 * CATALOG-GAPS (FU-L-064, journey B3): a service in a line picker. Its option value is the prefix and the service id,
 * so it is never taken for a product id. A picked service fills the line's description and unit price and keeps
 * productId empty: a document line's productId names a Product (stock, COGS), and a service line is a plain line.
 */
export const SERVICE_OPTION_PREFIX = "service:";

/**
 * The services a line picker lists: the bookable ones. A service that lists a product on the store ('Add to store',
 * sourceProductId) is that product again, so it is not listed a second time.
 */
export function pickerServices(services: readonly Service[] | null | undefined): Service[] {
  return (services ?? []).filter((s) => !s.sourceProductId);
}

/** The picker's value for a line: its product, else its service, else none. */
export function linePickerValue(item: { productId?: string | null; serviceId?: string | null }): string {
  if (item.productId) return item.productId;
  if (item.serviceId) return `${SERVICE_OPTION_PREFIX}${item.serviceId}`;
  return "";
}

let itemIdCounter = 0;
function generateItemId() {
  return `item-${Date.now()}-${++itemIdCounter}`;
}

export function useLineItemHandlers(
  updateItems: (updater: (prev: InvoiceLineItem[]) => InvoiceLineItem[]) => void,
  products: Product[] = [],
  services: Service[] = [],
) {
  const addItem = useCallback(() => {
    updateItems((prev) => [
      ...prev,
      { id: generateItemId(), productId: "", description: "", quantity: "1", unitPrice: "" },
    ]);
  }, [updateItems]);

  const removeItem = useCallback(
    (itemId: string) => {
      updateItems((prev) => prev.filter((item) => item.id !== itemId));
    },
    [updateItems],
  );

  const updateItem = useCallback(
    (itemId: string, field: keyof InvoiceLineItem, value: string | boolean) => {
      updateItems((prev) =>
        prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)),
      );
    },
    [updateItems],
  );

  const selectProduct = useCallback(
    (itemId: string, productId: string) => {
      if (productId === "__NEW__") {
        updateItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  productId: "__NEW__",
                  serviceId: undefined,
                  isNewItem: true,
                  newItemName: "",
                  newItemCategory: "SERVICE",
                  description: "",
                  unitPrice: "",
                  addToCatalog: false,
                }
              : item,
          ),
        );
        return;
      }

      if (productId.startsWith(SERVICE_OPTION_PREFIX)) {
        const serviceId = productId.slice(SERVICE_OPTION_PREFIX.length);
        const service = services.find((s) => s.id === serviceId);
        if (!service) return;
        updateItems((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  productId: "",
                  serviceId: service.id,
                  description: service.name,
                  unitPrice: String(service.price),
                  isNewItem: false,
                }
              : item,
          ),
        );
        return;
      }

      // FU-QUOTE-EDIT-SAVE: "Select product..." takes the line's item away and keeps what the line says and costs.
      // It was ignored, so a line could not be unlinked from an item the server refuses.
      if (productId === "") {
        updateItems((prev) =>
          prev.map((item) =>
            item.id === itemId ? { ...item, productId: "", serviceId: undefined, isNewItem: false } : item,
          ),
        );
        return;
      }

      const product = products.find((p) => p.id === productId);
      if (!product) return;

      updateItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                productId: product.id,
                serviceId: undefined,
                description: product.name,
                unitPrice: String(product.price),
                isNewItem: false,
              }
            : item,
        ),
      );
    },
    [updateItems, products, services],
  );

  return { addItem, removeItem, updateItem, selectProduct };
}
