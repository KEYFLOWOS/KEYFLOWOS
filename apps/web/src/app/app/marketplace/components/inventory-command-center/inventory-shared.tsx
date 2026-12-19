"use client";

import { LayoutDashboard, Layers, ShoppingBag, AlertTriangle, DollarSign, TableProperties, CheckCircle2, TrendingDown, Archive, ArrowUp, ArrowDown, Package, Activity, Warehouse, Tag } from "lucide-react";

export type ICCTab = "overview" | "stock" | "movements" | "warehouses" | "orders" | "alerts" | "valuation" | "spreadsheets";

export interface AdjustFormState {
  quantityChange: number;
  reasonCode: string;
  note: string;
}

export interface TransferFormState {
  productId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  quantity: number;
  note: string;
}

export const ICC_TABS: { key: ICCTab; label: string; icon: React.ElementType }[] = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "stock", label: "Stock Grid", icon: Layers },
  { key: "movements", label: "Movements", icon: Activity },
  { key: "warehouses", label: "Warehouses", icon: Warehouse },
  { key: "orders", label: "Purchase Orders", icon: ShoppingBag },
  { key: "alerts", label: "Alerts", icon: AlertTriangle },
  { key: "valuation", label: "Valuation", icon: DollarSign },
  { key: "spreadsheets", label: "Spreadsheets", icon: TableProperties },
];

export function StockBadge({ quantity, reorderLevel }: { quantity: number; reorderLevel?: number | null }) {
  if (quantity <= 0) return (
    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20">
      <Archive className="w-3 h-3" /> Out of Stock
    </span>
  );
  if (reorderLevel && quantity <= reorderLevel) return (
    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
      <TrendingDown className="w-3 h-3" /> Low Stock
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
      <CheckCircle2 className="w-3 h-3" /> In Stock
    </span>
  );
}

export function KPICard({ label, value, sub, color, icon: Icon }: { label: string; value: string | number; sub?: string; color: string; icon: React.ElementType }) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${color}20` }}>
        <Icon className="w-4.5 h-4.5" style={{ color }} />
      </div>
      <div>
        <p className="text-xl font-bold">{value}</p>
        <p className="text-xs font-medium text-white/80">{label}</p>
        {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export function cellValueToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {

    const obj = value as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) return cellValueToString(obj.result);
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((rt) => rt.text ?? "").join("");
    }
    if ("text" in obj && obj.text !== undefined) {
      const t = obj.text;
      return typeof t === "string" ? t : String(t);
    }
    if ("hyperlink" in obj && typeof obj.hyperlink === "string") return obj.hyperlink;
    if ("error" in obj) return "";
    return String(value);
  }
  return String(value);
}

export async function readXlsxAsRows(file: File): Promise<string[][]> {
  const ExcelJS = (await import("exceljs")).default;
  const arrayBuffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const lastRow = sheet.actualRowCount > 0 ? sheet.rowCount : 0;
  const lastCol = sheet.columnCount;
  const rows: string[][] = [];
  for (let r = 1; r <= lastRow; r++) {
    const row = sheet.getRow(r);
    const arr: string[] = [];
    let hasValue = false;
    for (let c = 1; c <= lastCol; c++) {
      const v = cellValueToString(row.getCell(c).value);
      arr.push(v);
      if (v !== "") hasValue = true;
    }
    if (hasValue || r === 1) rows.push(arr);
  }
  return rows;
}

export function MovementTypeBadge({ type }: { type: string }) {
  const config: Record<string, { label: string; color: string; icon: React.ElementType }> = {
    ADJUSTMENT: { label: "Adjustment", color: "text-blue-400 bg-blue-500/10 border-blue-500/20", icon: Activity },
    TRANSFER_IN: { label: "Transfer In", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20", icon: ArrowDown },
    TRANSFER_OUT: { label: "Transfer Out", color: "text-orange-400 bg-orange-500/10 border-orange-500/20", icon: ArrowUp },
    RECEIPT: { label: "Receipt", color: "text-purple-400 bg-purple-500/10 border-purple-500/20", icon: Package },
    SALE: { label: "Sale", color: "text-red-400 bg-red-500/10 border-red-500/20", icon: Tag },
  };
  const cfg = config[type] || { label: type, color: "text-white/60 bg-white/5 border-white/10", icon: Activity };
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}
