/**
 * FU-STORE-ORDERS-MONEY-SCOPE (owner rulings D-100, D-234): what a store order screen shows where an
 * amount would be, for a member the server serves order rows without money (no revenue read). It
 * names no figure and no partial sum.
 */
export const MONEY_WITHHELD_TEXT = "Amounts need revenue read access.";

export function MoneyWithheldNote({ className = "" }: { className?: string }) {
  return <p className={`text-xs text-muted-foreground ${className}`.trim()}>{MONEY_WITHHELD_TEXT}</p>;
}
