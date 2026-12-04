import { isModuleScopeRefusal } from "@/lib/module-scope-refusal";

/**
 * FU-QUOTE-EDIT-SAVE (RND-QUOTE-EDIT-SAVE section 4): why a quote save was not kept, in the words the editor shows.
 *
 * The api client answers a refusal as { data: null, error, status } and does not throw. The editor stays open with
 * what was typed and says this sentence; it used to close, reset the form and say only "Failed to update quote".
 * The server stays the judge: this only words its answer.
 */
type SaveAnswer = { error?: string | null; status?: number } | null | undefined;

/** A sent line that names a catalog item: its on-screen item number (from 1) and its description. */
export type RefusedProductLine = { item: number; description: string };

const NOT_SAVED = "Quote not saved";
const NOT_EXTENDED = "Expiry not extended";
const PERMISSION = "you don't have permission to change quotes. Ask the business owner for Sales write access.";

/** "items.0.quantity must be a positive number" as "Line 1: quantity must be a positive number". */
function fieldMessage(message: string): string {
  return message
    .split("; ")
    .map((part) => part.replace(/^items\.(\d+)\.(\w+)\b/, (_all, index: string, field: string) => `Line ${Number(index) + 1}: ${field === "unitPrice" ? "price" : field}`))
    .join("; ");
}

/**
 * An answer with no status never reached the server: the browser's own words for a failed or aborted request
 * ("Failed to fetch", "Load failed", "signal is aborted without reason") are not shown. The exception is a request
 * the client refused before sending it, which is said as it is.
 */
function neverReachedServer(message: string, status: number | undefined): boolean {
  return status === undefined && !/^(No business selected|Missing )/.test(message);
}

/** A line by what it says; by its on-screen "Item N" only when it says nothing. */
function lineName(line: RefusedProductLine): string {
  const description = line.description.trim();
  return description ? `"${description}"` : `Item ${line.item}`;
}

function productRefusal(lines: readonly RefusedProductLine[], sheetClosed: boolean): string {
  const wayOut = sheetClosed ? "" : ' Choose another item for that line, or choose "Select product..." to keep the line without one, then save again.';
  if (lines.length === 0) return `${NOT_SAVED}: an item you picked is no longer in your catalog.${wayOut}`;
  if (lines.length === 1) return `${NOT_SAVED}: the item picked for ${lineName(lines[0]!)} is no longer in your catalog.${wayOut}`;
  return `${NOT_SAVED}: an item picked for ${lines.map(lineName).join(" or ")} is no longer in your catalog.${wayOut}`;
}

/**
 * `sheetClosed`: the answer came after the sheet was closed (Cancel during the save). What was typed is gone with
 * the sheet, so the sentence is "Quote not saved." and the reason: no "Your changes are still here", no advice about
 * a sheet that is not there.
 */
export function quoteSaveRefusal(res: SaveAnswer, opts?: { productLines?: readonly RefusedProductLine[]; sheetClosed?: boolean }): string {
  const message = res?.error?.trim() ?? "";
  const status = res?.status;
  const gone = opts?.sheetClosed === true;
  // ModuleScopeGuard's refusal of revenue write (a member with read-only Sales). Any other 403 says nothing about
  // the member's level (module-scope-refusal.ts), so it is said in the server's words below.
  if (isModuleScopeRefusal(res, "revenue")) return `${NOT_SAVED}: ${PERMISSION}`;
  if (status === 401) return `${NOT_SAVED}. Your session has expired - sign in again.`;
  // The line is named by the caller: the server's answer does not say which line it refused.
  if (status === 404 && message === "Product not found") return productRefusal(opts?.productLines ?? [], gone);
  if (status === 404 && message === "Contact not found") {
    return `${NOT_SAVED}: that customer can't be found (they may have been deleted).${gone ? "" : " Choose another customer, then save again."}`;
  }
  if (status === 404 && message === "Quote not found") return `${NOT_SAVED}: this quote no longer exists. It may have been deleted.`;
  if (status !== undefined && status >= 500) return `${NOT_SAVED}. Something went wrong on our side.${gone ? "" : " Your changes are still here - try again in a moment."}`;
  if (neverReachedServer(message, status)) return `${NOT_SAVED}. Could not reach the server.${gone ? "" : " Your changes are still here - try again."}`;
  if (!message) return gone ? `${NOT_SAVED}.` : `${NOT_SAVED}. Your changes are still here - try again.`;
  return `${NOT_SAVED}: ${status === 400 ? fieldMessage(message) : message}`;
}

/** Why Extend did not move the expiry. Nothing was typed into a sheet, so it never says "Your changes are still here". */
export function quoteExtendRefusal(res: SaveAnswer): string {
  const message = res?.error?.trim() ?? "";
  const status = res?.status;
  if (isModuleScopeRefusal(res, "revenue")) return `${NOT_EXTENDED}: ${PERMISSION}`;
  if (status === 401) return `${NOT_EXTENDED}. Your session has expired - sign in again.`;
  if (status === 404 && message === "Quote not found") return `${NOT_EXTENDED}: this quote no longer exists. It may have been deleted.`;
  if (status !== undefined && status >= 500) return `${NOT_EXTENDED}. Something went wrong on our side - try again in a moment.`;
  if (neverReachedServer(message, status)) return `${NOT_EXTENDED}. Could not reach the server - try again.`;
  if (!message) return `${NOT_EXTENDED}. Try again.`;
  return `${NOT_EXTENDED}: ${status === 400 ? fieldMessage(message) : message}`;
}

/** A line the save sends: it has a description. One without is dropped (an Add item row nobody filled in). */
export function isDescribedLine(item: { description?: string | null }): boolean {
  return Boolean(item.description?.trim());
}

/** Whether a line's typed price can be sent: a number of 0 or more. 0.00 is a price (a free line). */
export function isSendablePrice(unitPrice: string | null | undefined): boolean {
  const price = parseFloat(unitPrice ?? "");
  return Number.isFinite(price) && price >= 0;
}
