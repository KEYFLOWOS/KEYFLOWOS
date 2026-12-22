/**
 * SWP-INV-MATH (BUG-018, BUG-019): the amounts of an invoice or quote, computed in the browser exactly as the server
 * saves them.
 *
 * This is the web mirror of apps/server/src/modules/commerce/money.ts (V1-22-DM-MONEY-CENTS, owner ruling D-13):
 * a number is read as the decimal it stands for (its shortest round-trip form), carried as an exact BigInt mantissa
 * and power of ten, and rounded to cents once, half away from zero. The order is the server's (taxorder ruling
 * D-164: unchanged until the accountant answers): tax is taxRate percent of the subtotal BEFORE the discount.
 * src/lib/finance/__tests__/document-amounts.test.ts pins every function here to the server original, on fixed cases
 * and on seeded random documents, so the two cannot drift.
 *
 * Every invoice and quote preview reads its numbers from here: the new and edit invoice pages, and the quote and
 * composer builder (billing-form-modal). Only 2-decimal currencies are in scope (D-13: TTD and USD).
 */

/** A finite number as an exact decimal: value = m x 10^e. */
interface ExactDecimal {
  m: bigint;
  e: number;
}

function toExact(x: number): ExactDecimal {
  const [coefficient, exponent] = String(x).split("e");
  const negative = coefficient!.startsWith("-");
  const digits = negative ? coefficient!.slice(1) : coefficient!;
  const dot = digits.indexOf(".");
  const whole = dot < 0 ? digits : digits.slice(0, dot) + digits.slice(dot + 1);
  const e = (exponent ? Number(exponent) : 0) - (dot < 0 ? 0 : digits.length - dot - 1);
  const m = BigInt(whole);
  return { m: negative ? -m : m, e };
}

const TEN = BigInt(10);
const TWO = BigInt(2);
const ZERO = BigInt(0);
const ONE = BigInt(1);

/** m x 10^shift as an integer, rounded half away from zero. */
function scaleRounded(m: bigint, shift: number): bigint {
  if (shift >= 0) return m * TEN ** BigInt(shift);
  const d = TEN ** BigInt(-shift);
  const q = m / d;
  const r = m % d;
  const abs = r < ZERO ? -r : r;
  if (abs * TWO >= d) return m < ZERO ? q - ONE : q + ONE;
  return q;
}

/** An integer count of cents as a Number, never negative zero. */
function centsNumber(c: bigint): number {
  return c === ZERO ? 0 : Number(c);
}

/** The amount in integer cents, half away from zero on its decimal value; NaN for a non-finite amount. */
function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return Number.NaN;
  const { m, e } = toExact(amount);
  return centsNumber(scaleRounded(m, e + 2));
}

/** The canonical double of an integer cent value. */
function fromCents(cents: number): number {
  return cents === 0 ? 0 : cents / 100;
}

function percentOfCents(cents: number, rate: number): number {
  if (!Number.isFinite(cents) || !Number.isFinite(rate)) return Number.NaN;
  const r = toExact(rate);
  return centsNumber(scaleRounded(BigInt(cents) * r.m, r.e - 2));
}

/**
 * `rate` percent of an amount, exact, rounded once to cents half away from zero: the server's percentOf (money.ts),
 * which CommerceService.computeServiceDeposit bills a PERCENT deposit with. percentOf(4.1, 15) === 0.62 (the float
 * product 4.1 * 15 / 100 reads 0.61).
 */
export function percentOf(amount: number, rate: number): number {
  return fromCents(percentOfCents(toCents(amount), rate));
}

/** An amount rounded to cents half away from zero on its decimal value: the server's roundMoney (money.ts). */
export function roundMoney(amount: number): number {
  return fromCents(toCents(amount));
}

/** A document line: quantity x unitPrice as exact decimals, rounded to cents (3 x 1.115 = 3.35, 7 x 0.145 = 1.02). */
export function lineAmount(quantity: number, unitPrice: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return Number.NaN;
  const q = toExact(quantity);
  const p = toExact(unitPrice);
  return fromCents(centsNumber(scaleRounded(q.m * p.m, q.e + p.e + 2)));
}

export interface DocumentAmountsInput {
  /** Line amounts in currency units: lineAmount(quantity, unitPrice). */
  lines: number[];
  taxRate?: number | null;
  discountType?: string | null;
  discountValue?: number | null;
}

export interface DocumentAmounts {
  lineTotals: number[];
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
}

/**
 * The server's rule, in integer cents: subtotal = the sum of the lines each rounded to cents; tax = taxRate percent
 * of the subtotal (before the discount); discount = discountValue percent of the subtotal (PERCENT) or discountValue
 * as money (FIXED), none when absent or 0; total = subtotal + tax - discount.
 */
export function computeDocumentAmounts(input: DocumentAmountsInput): DocumentAmounts {
  const lineCents = input.lines.map(toCents);
  const subtotalCents = lineCents.reduce((s, c) => s + c, 0);
  const taxCents = input.taxRate ? percentOfCents(subtotalCents, input.taxRate) : 0;
  let discountCents = 0;
  if (input.discountType === "PERCENT" && input.discountValue) {
    discountCents = percentOfCents(subtotalCents, input.discountValue);
  } else if (input.discountType === "FIXED" && input.discountValue) {
    discountCents = toCents(input.discountValue);
  }
  return {
    lineTotals: lineCents.map(fromCents),
    subtotal: fromCents(subtotalCents),
    taxAmount: fromCents(taxCents),
    discountAmount: fromCents(discountCents),
    total: fromCents(subtotalCents + taxCents - discountCents),
  };
}

/** A form field as a number: blank or not a number reads 0, as the forms have always read it. */
export function formNumber(value: string | null | undefined): number {
  const n = Number.parseFloat(value ?? "");
  return Number.isFinite(n) ? n : 0;
}

/**
 * DECIMALS-WEB (BUG-008, decimals ruling D-166): the quantity a form line sends. A line with no product, or with a
 * product that is not stock-tracked (a service, an untracked product), takes up to 2 decimals (2.5 hours); a
 * stock-tracked product takes whole units. The server's rule (DocumentLineItemDto, assertValidLineQuantity,
 * STOCK_TRACKED_WHOLE_UNITS_MESSAGE): a positive number of at most 2 decimals, no larger than int4 max, whole on a
 * tracked line. A quantity the form cannot send is a field error: nothing is sent, never a silent 1.
 */
export const MAX_LINE_QUANTITY = 2_147_483_647;
export const MAX_LINE_QUANTITY_DECIMALS = 2;
export const QUANTITY_REQUIRED_MESSAGE = "Enter a quantity, like 1 or 2.5.";
export const QUANTITY_POSITIVE_MESSAGE = "Enter a quantity above 0.";
export const QUANTITY_DECIMALS_MESSAGE = "Use at most 2 decimal places for a quantity.";
export const QUANTITY_TOO_LARGE_MESSAGE = "That quantity is too large.";
export const STOCK_WHOLE_UNITS_MESSAGE = "This product is counted in stock, so it takes whole units (like 1 or 2).";

/** A product as the line forms read it; `inventoryMode` is passed through from the product list. */
export interface QuantityProduct {
  id: string;
  inventoryMode?: unknown;
}

/**
 * True when the line's product is stock-tracked, so it takes whole units. The form knows a product's explicit
 * inventoryMode only (the product list carries no stock rows); a product with no mode but stock rows is tracked on the
 * server, which refuses a part quantity for it (STOCK_TRACKED_WHOLE_UNITS_MESSAGE) when the line names the product.
 */
export function lineTakesWholeUnits(productId: string | null | undefined, products: ReadonlyArray<QuantityProduct>): boolean {
  if (!productId) return false;
  return products.find((p) => p.id === productId)?.inventoryMode === "tracked";
}

/** The decimal places of a finite number, from its shortest decimal form (the server's decimalPlacesOf). */
function decimalPlaces(value: number): number {
  const [coefficient, exponent] = String(value).toLowerCase().split("e");
  const dot = coefficient!.indexOf(".");
  const fraction = dot < 0 ? 0 : coefficient!.length - dot - 1;
  return Math.max(0, fraction - (exponent ? Number(exponent) : 0));
}

export type LineQuantity = { ok: true; quantity: number } | { ok: false; error: string };

/** A quantity field as the number the line sends, or the plain reason it cannot be sent. */
export function readLineQuantity(value: string | null | undefined, wholeUnits: boolean): LineQuantity {
  const text = (value ?? "").trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text) && !/^-/.test(text)) return { ok: false, error: QUANTITY_REQUIRED_MESSAGE };
  const quantity = Number(text);
  if (!Number.isFinite(quantity)) return { ok: false, error: QUANTITY_REQUIRED_MESSAGE };
  if (quantity <= 0) return { ok: false, error: QUANTITY_POSITIVE_MESSAGE };
  if (quantity > MAX_LINE_QUANTITY) return { ok: false, error: QUANTITY_TOO_LARGE_MESSAGE };
  if (decimalPlaces(quantity) > MAX_LINE_QUANTITY_DECIMALS) return { ok: false, error: QUANTITY_DECIMALS_MESSAGE };
  if (wholeUnits && !Number.isInteger(quantity)) return { ok: false, error: STOCK_WHOLE_UNITS_MESSAGE };
  return { ok: true, quantity };
}

/** The field error of each line whose quantity cannot be sent, by line id (none: an empty object). */
export function lineQuantityErrors(
  items: ReadonlyArray<{ id: string; productId?: string | null; quantity?: string | number | null }>,
  products: ReadonlyArray<QuantityProduct>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const item of items) {
    const read = readLineQuantity(item.quantity == null ? "" : String(item.quantity), lineTakesWholeUnits(item.productId, products));
    if (!read.ok) errors[item.id] = read.error;
  }
  return errors;
}

/** The first quantity error among the lines a save is about to send, or null when every quantity can be sent. */
export function firstQuantityError(
  items: ReadonlyArray<{ id: string; productId?: string | null; quantity?: string | number | null }>,
  products: ReadonlyArray<QuantityProduct>,
): string | null {
  const errors = lineQuantityErrors(items, products);
  return items.map((item) => errors[item.id]).find((e): e is string => Boolean(e)) ?? null;
}

export interface DocumentForm {
  items: ReadonlyArray<{ quantity: string; unitPrice: string }>;
  taxRate: string;
  discountType: "PERCENT" | "FIXED";
  discountValue: string;
}

/** The amounts of a form as the user has typed it: what the server will save for the same fields. */
export function documentAmountsFromForm(form: DocumentForm): DocumentAmounts {
  const discount = formNumber(form.discountValue);
  return computeDocumentAmounts({
    lines: form.items.map((item) => lineAmount(formNumber(item.quantity), formNumber(item.unitPrice))),
    taxRate: formNumber(form.taxRate),
    discountType: discount ? form.discountType : null,
    discountValue: discount || null,
  });
}

export interface DocumentLineInput {
  description?: string | null;
  quantity?: string | number | null;
  unitPrice?: string | number | null;
  productId?: string | null;
  isNewItem?: boolean;
  newItemName?: string | null;
}

export interface DocumentLinePayload {
  description: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
}

export type DocumentLineResult =
  | { ok: true; line: DocumentLinePayload }
  | { ok: false; field: "description" | "quantity" | "unitPrice"; error: string };

export const LINE_DESCRIPTION_REQUIRED_MESSAGE = "Enter a description for this line.";
export const LINE_PRICE_REQUIRED_MESSAGE = "Enter a non-negative unit price.";

const SYNTHETIC_PRODUCT_IDS = new Set(["__NEW__"]);

/**
 * INVOICE-LINE-PAYLOAD (FU-L-080, RND-E packet 4): build the wire payload `{ description, quantity, unitPrice, productId? }`
 * for a document line item or return a plain field error. Preserves stored `productId` on edit even if the product is
 * no longer in the active catalog list, and never forwards form sentinels ("", "__NEW__", "service:...").
 */
export function documentLinePayload(
  item: DocumentLineInput,
  products: ReadonlyArray<QuantityProduct>,
): DocumentLineResult {
  const description = item.isNewItem
    ? (item.newItemName?.trim() || item.description?.trim() || "")
    : (item.description?.trim() || "");
  if (!description) {
    return { ok: false, field: "description", error: LINE_DESCRIPTION_REQUIRED_MESSAGE };
  }

  const rawProductId = item.isNewItem ? "" : (item.productId ?? "").trim();
  const productId =
    rawProductId && !SYNTHETIC_PRODUCT_IDS.has(rawProductId) && !rawProductId.startsWith("service:")
      ? rawProductId
      : undefined;

  const qtyText = item.quantity == null ? "" : String(item.quantity);
  const qty = readLineQuantity(qtyText, lineTakesWholeUnits(productId, products));
  if (!qty.ok) {
    return { ok: false, field: "quantity", error: qty.error };
  }

  const priceText = item.unitPrice == null ? "" : String(item.unitPrice).trim();
  const unitPrice = priceText === "" ? Number.NaN : Number(priceText);
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { ok: false, field: "unitPrice", error: LINE_PRICE_REQUIRED_MESSAGE };
  }

  const line: DocumentLinePayload = productId
    ? { description, quantity: qty.quantity, unitPrice, productId }
    : { description, quantity: qty.quantity, unitPrice };
  return { ok: true, line };
}

