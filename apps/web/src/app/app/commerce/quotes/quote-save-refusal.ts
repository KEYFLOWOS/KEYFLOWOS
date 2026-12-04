import { isModuleScopeRefusal } from "@/lib/module-scope-refusal";

/**
 * FU-QUOTE-EDIT-SAVE (RND-QUOTE-EDIT-SAVE section 4): why a quote save was not kept, in the words the editor shows.
 *
 * The api client answers a refusal as { data: null, error, status } and does not throw. The editor stays open with
 * what was typed and says this sentence; it used to close, reset the form and say only "Failed to update quote".
 * The server stays the judge: this only words its answer.
 */
type SaveAnswer = { error?: string | null; status?: number } | null | undefined;

const NOT_SAVED = "Quote not saved";

/** "items.0.quantity must be a positive number" as "Line 1: quantity must be a positive number". */
function fieldMessage(message: string): string {
  return message
    .split("; ")
    .map((part) => part.replace(/^items\.(\d+)\.(\w+)\b/, (_all, index: string, field: string) => `Line ${Number(index) + 1}: ${field === "unitPrice" ? "price" : field}`))
    .join("; ");
}

export function quoteSaveRefusal(res: SaveAnswer): string {
  const message = res?.error?.trim() ?? "";
  const status = res?.status;
  // ModuleScopeGuard's refusal of revenue write (a member with read-only Sales). Any other 403 says nothing about
  // the member's level (module-scope-refusal.ts), so it is said in the server's words below.
  if (isModuleScopeRefusal(res, "revenue")) return `${NOT_SAVED}: you don't have permission to change quotes. Ask the business owner for Sales write access.`;
  if (status === 404 && message === "Product not found") {
    return `${NOT_SAVED}: an item you picked is no longer in your catalog. Choose another item for that line, then save again.`;
  }
  if (status === 404 && message === "Contact not found") {
    return `${NOT_SAVED}: that customer can't be found (they may have been deleted). Choose another customer, then save again.`;
  }
  if (status === 404 && message === "Quote not found") return `${NOT_SAVED}: this quote no longer exists. It may have been deleted.`;
  if (status !== undefined && status >= 500) return `${NOT_SAVED}: something went wrong on our side. Your changes are still here; try again in a moment.`;
  if (status === undefined && (!message || /fetch|network/i.test(message))) {
    return `${NOT_SAVED}: we couldn't reach the server. Your changes are still here; check your connection and try again.`;
  }
  if (!message) return `${NOT_SAVED}. Your changes are still here; try again.`;
  return `${NOT_SAVED}: ${status === 400 ? fieldMessage(message) : message}`;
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
