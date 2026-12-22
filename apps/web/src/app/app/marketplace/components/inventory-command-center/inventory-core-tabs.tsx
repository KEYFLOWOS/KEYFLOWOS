"use client";

import { type Dispatch, type SetStateAction } from "react";
import { motion } from "framer-motion";
import { Layers, ArrowLeftRight, Building2, ShoppingBag, AlertTriangle, DollarSign, Plus, Pencil, Trash2, CheckCircle2, TrendingDown, Archive, ArrowUp, ArrowDown, ArrowRight, Search, ChevronDown, ChevronUp, Activity, Loader2, Warehouse, Clock } from "lucide-react";
import { EmptyState, PaginationBar, formatCurrency, formatDate } from "../marketplace-utils";
import type { ProductDto, WarehouseDto, InventoryStockDto, InventoryMovementDto, InventoryAlertDto, InventorySummaryDto, PurchaseOrderDto, PurchaseOrderItemDto } from "@/lib/types/marketplace";
import { KPICard, StockBadge, MovementTypeBadge } from "./inventory-shared";

export interface OverviewTabProps {
  summary: InventorySummaryDto | null;
  loading: boolean;
  inventory: InventoryStockDto[];
  warehouses: WarehouseDto[];
  onAddInventory: () => void;
  onCreateWarehouse: () => void;
}

export function OverviewTab({ summary, loading, inventory, warehouses, onAddInventory, onCreateWarehouse }: OverviewTabProps) {
  if (loading && !summary) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  if (!summary && inventory.length === 0) return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button onClick={onCreateWarehouse} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-muted-foreground hover:text-white transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Warehouse
        </button>
        <button onClick={onAddInventory} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Stock
        </button>
      </div>
      <EmptyState icon={Warehouse} title="No Inventory Yet" description="Set up warehouses and add stock records to start tracking inventory." />
    </div>
  );

  const totalSKUs = summary?.totalSKUs ?? inventory.length;
  const totalStockValue = summary?.totalStockValue ?? 0;
  const belowReorderCount = summary?.belowReorderCount ?? inventory.filter((i) => i.reorderAt && i.quantity <= i.reorderAt).length;
  const outOfStockCount = summary?.outOfStockCount ?? inventory.filter((i) => i.quantity <= 0).length;
  const healthScore = summary?.healthScore ?? 100;
  const warehouseBreakdown = summary?.warehouseBreakdown ?? warehouses.map((wh) => {
    const whInv = inventory.filter((i) => i.warehouseId === wh.id);
    return {
      id: wh.id,
      name: wh.name,
      skuCount: whInv.length,
      totalUnits: whInv.reduce((s, i) => s + i.quantity, 0),
      capacity: wh.capacity ?? null,
      capacityUtilization: wh.capacityUtilization ?? null,
    };
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KPICard label="Total SKUs" value={totalSKUs} sub="Tracked inventory items" color="#f97316" icon={Layers} />
        <KPICard label="Stock Value" value={formatCurrency(totalStockValue)} sub="Based on landed cost" color="#8b5cf6" icon={DollarSign} />
        <KPICard label="Below Reorder" value={belowReorderCount} sub="Need restocking" color="#f59e0b" icon={TrendingDown} />
        <KPICard label="Out of Stock" value={outOfStockCount} sub="Zero inventory" color="#ef4444" icon={Archive} />
      </div>

      <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Stock Health Score</h3>
          <span className={`text-2xl font-bold ${healthScore >= 80 ? "text-emerald-400" : healthScore >= 50 ? "text-amber-400" : "text-red-400"}`}>{healthScore}%</span>
        </div>
        <div className="w-full bg-white/10 rounded-full h-2">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${healthScore}%` }}
            transition={{ duration: 0.8 }}
            className={`h-2 rounded-full ${healthScore >= 80 ? "bg-emerald-400" : healthScore >= 50 ? "bg-amber-400" : "bg-red-400"}`}
          />
        </div>
        <p className="text-[10px] text-muted-foreground mt-2">Percentage of SKUs currently in healthy stock levels</p>
      </div>

      {warehouseBreakdown.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-orange-400" />
            Warehouse Distribution
          </h3>
          <div className="space-y-3">
            {warehouseBreakdown.map((wh) => (
              <div key={wh.id}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium">{wh.name}</span>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <span>{wh.skuCount} SKUs</span>
                    <span>{wh.totalUnits.toLocaleString()} units</span>
                    {wh.capacity && <span>{wh.capacityUtilization}% capacity</span>}
                  </div>
                </div>
                {wh.capacity && (
                  <div className="w-full bg-white/10 rounded-full h-1.5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(wh.capacityUtilization ?? 0, 100)}%` }}
                      transition={{ duration: 0.6 }}
                      className={`h-1.5 rounded-full ${(wh.capacityUtilization ?? 0) > 90 ? "bg-red-400" : (wh.capacityUtilization ?? 0) > 70 ? "bg-amber-400" : "bg-orange-400"}`}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <button onClick={onAddInventory} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Stock Record
        </button>
        <button onClick={onCreateWarehouse} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-muted-foreground hover:text-white transition-colors">
          <Building2 className="w-3.5 h-3.5" /> Add Warehouse
        </button>
      </div>
    </div>
  );
}

export interface StockGridTabProps {
  inventory: InventoryStockDto[];
  paginated: InventoryStockDto[];
  page: number;
  pageSize: number;
  totalPages: number;
  setPage: Dispatch<SetStateAction<number>>;
  setPageSize: Dispatch<SetStateAction<number>>;
  warehouses: WarehouseDto[];
  productsById: Record<string, ProductDto>;
  warehousesById: Record<string, WarehouseDto>;
  stockSearch: string;
  setStockSearch: Dispatch<SetStateAction<string>>;
  stockWarehouseFilter: string;
  setStockWarehouseFilter: Dispatch<SetStateAction<string>>;
  stockStatusFilter: string;
  setStockStatusFilter: Dispatch<SetStateAction<string>>;
  expandedRows: Set<string>;
  setExpandedRows: Dispatch<SetStateAction<Set<string>>>;
  onAdjust: (inv: InventoryStockDto) => void;
  onAddInventory: () => void;
}

export function StockGridTab({ inventory, paginated, page, pageSize, totalPages, setPage, setPageSize, warehouses, productsById, warehousesById, stockSearch, setStockSearch, stockWarehouseFilter, setStockWarehouseFilter, stockStatusFilter, setStockStatusFilter, expandedRows, setExpandedRows, onAdjust, onAddInventory }: StockGridTabProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-40">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <input
            className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-orange-500/40"
            placeholder="Search by product or SKU..."
            value={stockSearch}
            onChange={e => setStockSearch(e.target.value)}
          />
        </div>
        <select
          value={stockWarehouseFilter}
          onChange={e => setStockWarehouseFilter(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40"
        >
          <option value="all">All Warehouses</option>
          {warehouses.map((wh) => <option key={wh.id} value={wh.id}>{wh.name}</option>)}
        </select>
        <select
          value={stockStatusFilter}
          onChange={e => setStockStatusFilter(e.target.value)}
          className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40"
        >
          <option value="all">All Status</option>
          <option value="ok">In Stock</option>
          <option value="low">Low Stock</option>
          <option value="out">Out of Stock</option>
        </select>
        <button onClick={onAddInventory} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Stock
        </button>
      </div>

      {inventory.length === 0 ? (
        <EmptyState icon={Layers} title="No Stock Records" description="Add stock records to track inventory across your warehouses." />
      ) : (
        <>
          <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
            <div className="grid grid-cols-12 px-4 py-2.5 text-[10px] uppercase tracking-wider text-muted-foreground font-medium border-b border-white/5">
              <span className="col-span-4">Product</span>
              <span className="col-span-2">Warehouse</span>
              <span className="col-span-1 text-right">On Hand</span>
              <span className="col-span-1 text-right">Reserved</span>
              <span className="col-span-1 text-right">Available</span>
              <span className="col-span-1 text-center">Reorder At</span>
              <span className="col-span-1 text-center">Status</span>
              <span className="col-span-1 text-right">Action</span>
            </div>
            <div className="divide-y divide-white/5">
              {paginated.map((inv) => {
                const product = productsById[inv.productId] || inv.product;
                const warehouse = (inv.warehouseId ? warehousesById[inv.warehouseId] : undefined) || inv.warehouse;
                const available = inv.quantity - (inv.reserved ?? 0);
                const isExpanded = expandedRows.has(inv.id);
                return (
                  <div key={inv.id}>
                    <div
                      className="grid grid-cols-12 px-4 py-3 items-center hover:bg-white/3 transition-colors cursor-pointer"
                      onClick={() => setExpandedRows((prev: Set<string>) => {
                        const n = new Set(prev);
                        if (n.has(inv.id)) { n.delete(inv.id); } else { n.add(inv.id); }
                        return n;
                      })}
                    >
                      <div className="col-span-4">
                        <div className="flex items-center gap-1.5">
                          {isExpanded ? <ChevronUp className="w-3 h-3 text-muted-foreground shrink-0" /> : <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />}
                          <div>
                            <p className="text-xs font-medium">{product?.name || "Product"}</p>
                            {product?.sku && <p className="text-[10px] text-muted-foreground">{product.sku}</p>}
                            {inv.lastMovement && (
                              <p className="text-[10px] text-muted-foreground/60 flex items-center gap-0.5">
                                <Clock className="w-2.5 h-2.5" />
                                {formatDate(inv.lastMovement.createdAt ?? "")}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      <p className="col-span-2 text-xs text-muted-foreground truncate">{warehouse?.name || "—"}</p>
                      <p className={`col-span-1 text-sm font-semibold text-right ${inv.quantity <= 0 ? "text-red-400" : ""}`}>{inv.quantity.toLocaleString()}</p>
                      <p className="col-span-1 text-xs text-muted-foreground text-right">{inv.reserved ?? 0}</p>
                      <p className={`col-span-1 text-xs font-medium text-right ${available <= 0 ? "text-red-400" : ""}`}>{available}</p>
                      <p className="col-span-1 text-xs text-muted-foreground text-center">{inv.reorderAt ?? "—"}</p>
                      <div className="col-span-1 flex justify-center">
                        <StockBadge quantity={inv.quantity} reorderLevel={inv.reorderAt} />
                      </div>
                      <div className="col-span-1 flex justify-end" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => onAdjust(inv)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] bg-white/5 text-muted-foreground hover:text-white hover:bg-white/10 transition-colors"
                        >
                          <Pencil className="w-3 h-3" /> Adjust
                        </button>
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="px-6 pb-3 bg-white/3 border-t border-white/5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 text-[11px]">
                          <div>
                            <p className="text-muted-foreground mb-0.5">Cost Per Unit</p>
                            <p className="font-medium">{inv.costPerUnit ? formatCurrency(inv.costPerUnit) : "—"}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground mb-0.5">Total Stock Value</p>
                            <p className="font-medium">{inv.costPerUnit ? formatCurrency(inv.quantity * inv.costPerUnit) : "—"}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground mb-0.5">Last Movement</p>
                            <p className="font-medium">
                              {inv.lastMovement
                                ? `${inv.lastMovement.type} (${(inv.lastMovement.quantityChange ?? 0) > 0 ? "+" : ""}${inv.lastMovement.quantityChange}) · ${formatDate(inv.lastMovement.createdAt ?? "")}`
                                : "No movements recorded"}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground mb-0.5">Currency</p>
                            <p className="font-medium">{inv.currency || "TTD"}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <PaginationBar page={page} pageSize={pageSize} totalPages={totalPages} setPage={setPage} setPageSize={setPageSize} />
        </>
      )}
    </div>
  );
}

export interface MovementsTabProps {
  movements: InventoryMovementDto[];
  loading: boolean;
  inventory: InventoryStockDto[];
  productsById: Record<string, ProductDto>;
  warehousesById: Record<string, WarehouseDto>;
  onAdjust: (inv: InventoryStockDto) => void;
  onShowTransfer: () => void;
}

export function MovementsTab({ movements, loading, inventory, productsById, warehousesById, onAdjust, onShowTransfer }: MovementsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white/80">Stock Movement Log</h3>
        <div className="flex gap-2">
          <button
            onClick={onShowTransfer}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-muted-foreground hover:text-white transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer Stock
          </button>
          <button
            onClick={() => {
              if (inventory.length > 0) onAdjust(inventory[0]);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Adjust Stock
          </button>
        </div>
      </div>

      {loading && movements.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : movements.length === 0 ? (
        <EmptyState icon={Activity} title="No Movements Yet" description="Stock adjustments, transfers, and receipts will appear here." />
      ) : (
        <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
          <div className="divide-y divide-white/5">
            {movements.map((m) => {
              const product = m.product || (m.productId ? productsById[m.productId] : null);
              const warehouse = m.warehouse || (m.warehouseId ? warehousesById[m.warehouseId] : null);
              const qChange = m.quantityChange ?? 0;
              return (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between hover:bg-white/3 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${qChange >= 0 ? "bg-emerald-500/10" : "bg-red-500/10"}`}>
                      {qChange >= 0 ? (
                        <ArrowUp className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <ArrowDown className="w-4 h-4 text-red-400" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-medium">{product?.name || "Unknown Product"}</p>
                        <MovementTypeBadge type={m.type} />
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {warehouse?.name || "—"} • {m.reasonCode || "—"} {m.note ? `• ${m.note}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-bold ${qChange >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {qChange >= 0 ? "+" : ""}{qChange}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{formatDate(m.createdAt ?? "")}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface WarehousesTabProps {
  warehouses: WarehouseDto[];
  inventory: InventoryStockDto[];
  productsById: Record<string, ProductDto>;
  onCreateWarehouse: () => void;
  onEditWarehouse: (wh: WarehouseDto) => void;
  onDeleteWarehouse: (id: string) => void;
  onShowTransfer: () => void;
}

export function WarehousesTab({ warehouses, inventory, productsById, onCreateWarehouse, onEditWarehouse, onDeleteWarehouse, onShowTransfer }: WarehousesTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white/80">Warehouse Manager</h3>
        <div className="flex gap-2">
          <button onClick={onShowTransfer} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-muted-foreground hover:text-white transition-colors">
            <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer
          </button>
          <button onClick={onCreateWarehouse} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors">
            <Plus className="w-3.5 h-3.5" /> Add Warehouse
          </button>
        </div>
      </div>

      {warehouses.length === 0 ? (
        <EmptyState icon={Building2} title="No Warehouses" description="Add warehouse locations to manage your inventory." />
      ) : (
        <div className="space-y-3">
          {warehouses.map((wh) => {
            const whInv = inventory.filter((inv) => inv.warehouseId === wh.id);
            const totalUnits = whInv.reduce((s, i) => s + i.quantity, 0);
            const capacityPct = wh.capacity ? Math.min(Math.round((totalUnits / wh.capacity) * 100), 100) : null;

            return (
              <motion.div key={wh.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                <div className="p-4 flex items-center justify-between">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5 text-orange-400" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{wh.name}</p>
                      <p className="text-xs text-muted-foreground">{[wh.type, wh.address, wh.city, wh.country].filter(Boolean).join(" • ")}</p>
                      <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground">
                        <span>{whInv.length} SKUs</span>
                        <span>{totalUnits.toLocaleString()} units</span>
                        {wh.capacity && <span>Capacity: {wh.capacity}</span>}
                        {capacityPct !== null && <span className={`font-medium ${capacityPct > 90 ? "text-red-400" : capacityPct > 70 ? "text-amber-400" : "text-emerald-400"}`}>{capacityPct}% full</span>}
                      </div>
                      {wh.capacity && (
                        <div className="mt-2 w-48 bg-white/10 rounded-full h-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-all ${capacityPct! > 90 ? "bg-red-400" : capacityPct! > 70 ? "bg-amber-400" : "bg-orange-400"}`}
                            style={{ width: `${capacityPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => onEditWarehouse(wh)} className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => onDeleteWarehouse(wh.id)} className="p-1.5 rounded-lg hover:bg-red-500/20 text-muted-foreground hover:text-red-400 transition-colors">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {whInv.length > 0 && (
                  <div className="border-t border-white/5">
                    <div className="px-4 py-2 text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Inventory</div>
                    <div className="divide-y divide-white/5">
                      {whInv.map((inv) => {
                        const product = productsById[inv.productId] || inv.product;
                        return (
                          <div key={inv.id} className="px-4 py-2.5 flex items-center justify-between">
                            <div>
                              <p className="text-xs">{product?.name || "Product"}</p>
                              {product?.sku && <p className="text-[10px] text-muted-foreground">{product.sku}</p>}
                            </div>
                            <div className="flex items-center gap-3">
                              {(inv.reserved ?? 0) > 0 && <span className="text-[10px] text-muted-foreground">{inv.reserved} reserved</span>}
                              <span className="text-sm font-semibold">{inv.quantity.toLocaleString()}</span>
                              <StockBadge quantity={inv.quantity} reorderLevel={inv.reorderAt} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export const PO_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  DRAFT: { label: "Draft", color: "bg-gray-500/10 text-gray-400 border-gray-500/20" },
  SENT: { label: "Sent", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  CONFIRMED: { label: "Confirmed", color: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20" },
  PARTIAL: { label: "Partial", color: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  RECEIVED: { label: "Received", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  CANCELLED: { label: "Cancelled", color: "bg-red-500/10 text-red-400 border-red-500/20" },
  ACKNOWLEDGED: { label: "Acknowledged", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  SUBMITTED: { label: "Submitted", color: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20" },
  SHIPPED: { label: "Shipped", color: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20" },
};

export interface PurchaseOrdersTabProps {
  purchaseOrders: PurchaseOrderDto[];
  onCreatePO?: () => void;
  onEditPO: (po: PurchaseOrderDto) => void;
  onAdvancePO: (poId: string, status: string) => void;
}

export function PurchaseOrdersTab({ purchaseOrders, onCreatePO, onEditPO, onAdvancePO }: PurchaseOrdersTabProps) {
  const NEXT_STATUS: Record<string, string> = {
    DRAFT: "SUBMITTED",
    SUBMITTED: "ACKNOWLEDGED",
    ACKNOWLEDGED: "SHIPPED",
    SHIPPED: "RECEIVED",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white/80">Purchase Orders</h3>
        {onCreatePO && (
          <button onClick={onCreatePO} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors">
            <Plus className="w-3.5 h-3.5" /> New PO
          </button>
        )}
      </div>

      {purchaseOrders.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="No Purchase Orders" description="Create purchase orders to restock your inventory from suppliers." />
      ) : (
        <div className="space-y-3">
          {purchaseOrders.map((po) => {
            const statusKey = po.status ?? "DRAFT";
            const statusCfg = PO_STATUS_CONFIG[statusKey] || { label: statusKey, color: "bg-white/5 text-white/60 border-white/10" };
            const nextStatus = NEXT_STATUS[statusKey];
            const items: PurchaseOrderItemDto[] = Array.isArray(po.items) ? po.items : [];
            return (
              <motion.div key={po.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="bg-white/5 border border-white/10 rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">{po.poNumber}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${statusCfg.color}`}>{statusCfg.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Supplier: {po.supplierName || "—"}</p>
                    {po.expectedDelivery && <p className="text-[10px] text-muted-foreground">Expected: {formatDate(po.expectedDelivery)}</p>}
                    {items.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {items.slice(0, 3).map((item, idx) => (
                          <span key={idx} className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-muted-foreground">
                            {item.productName || `Item ${idx + 1}`} × {item.quantity}
                          </span>
                        ))}
                        {items.length > 3 && <span className="text-[10px] text-muted-foreground">+{items.length - 3} more</span>}
                      </div>
                    )}
                  </div>
                  <div className="text-right flex flex-col items-end gap-2 shrink-0">
                    <p className="text-sm font-bold">{formatCurrency(Number(po.total ?? 0))}</p>
                    <div className="flex gap-1">
                      <button onClick={() => onEditPO(po)} className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {nextStatus && (
                        <button
                          onClick={() => onAdvancePO(po.id, nextStatus)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 transition-colors"
                        >
                          <ArrowRight className="w-3 h-3" />
                          {nextStatus === "RECEIVED" ? "Mark Received" : `→ ${PO_STATUS_CONFIG[nextStatus]?.label || nextStatus}`}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface AlertsTabProps {
  alertItems: InventoryAlertDto[];
  loading: boolean;
  onCreatePO?: () => void;
}

export function AlertsTab({ alertItems, loading, onCreatePO }: AlertsTabProps) {
  if (loading && alertItems.length === 0) return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  const outOfStockItems = alertItems.filter(a => a.type === "OUT_OF_STOCK");
  const lowStockItems = alertItems.filter(a => a.type === "LOW_STOCK");

  if (alertItems.length === 0) return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span className="font-medium">All inventory levels are healthy</span>
      </div>
      <EmptyState icon={AlertTriangle} title="No Alerts" description="You'll see low stock and out-of-stock alerts here when they occur. Alerts require reorder levels to be set on stock records." />
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-red-400">{outOfStockItems.length}</p>
          <p className="text-xs text-muted-foreground">Out of Stock</p>
        </div>
        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-amber-400">{lowStockItems.length}</p>
          <p className="text-xs text-muted-foreground">Low Stock</p>
        </div>
      </div>

      <div className="space-y-3">
        {alertItems.map((alert, i) => {
          const isOut = alert.type === "OUT_OF_STOCK";
          return (
            <motion.div key={`${alert.productId}-${alert.warehouseId}-${i}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="bg-white/5 border border-white/10 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isOut ? "bg-red-500/10" : "bg-amber-500/10"}`}>
                    {isOut ? <Archive className="w-4 h-4 text-red-400" /> : <TrendingDown className="w-4 h-4 text-amber-400" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold">{alert.productName}</p>
                      {alert.productSku && <span className="text-[10px] text-muted-foreground">{alert.productSku}</span>}
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border ${isOut ? "bg-red-500/10 text-red-400 border-red-500/20" : "bg-amber-500/10 text-amber-400 border-amber-500/20"}`}>
                        {isOut ? "Out of Stock" : "Low Stock"}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{alert.warehouseName}</p>
                    <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground flex-wrap">
                      <span>On Hand: <span className="font-medium text-white">{alert.quantity}</span></span>
                      <span>Reserved: {alert.reserved}</span>
                      <span>Available: <span className={`font-medium ${(alert.available ?? 0) <= 0 ? "text-red-400" : "text-amber-400"}`}>{alert.available}</span></span>
                      <span>Reorder At: {alert.reorderAt}</span>
                    </div>
                    {(alert.salesVelocity30d !== undefined || alert.suggestedReorderQty !== undefined) && (
                      <div className="flex items-center gap-3 mt-1.5 text-[11px] flex-wrap">
                        {(alert.avgDailySales ?? 0) > 0 && (
                          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400">
                            <TrendingDown className="w-2.5 h-2.5" />
                            {alert.avgDailySales} units/day avg
                          </span>
                        )}
                        {alert.daysOfStockLeft !== undefined && alert.daysOfStockLeft !== null && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${alert.daysOfStockLeft <= 7 ? "bg-red-500/10 text-red-400" : alert.daysOfStockLeft <= 14 ? "bg-amber-500/10 text-amber-400" : "bg-white/5 text-muted-foreground"}`}>
                            ~{alert.daysOfStockLeft}d stock remaining
                          </span>
                        )}
                        {alert.suggestedReorderQty && (
                          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px]">
                            Suggested PO: <strong>{alert.suggestedReorderQty} units</strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {onCreatePO && (
                  <button
                    onClick={onCreatePO}
                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 transition-colors shrink-0"
                  >
                    <ShoppingBag className="w-3 h-3" /> Create PO
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export interface ValuationTabProps {
  summary: InventorySummaryDto | null;
  inventory: InventoryStockDto[];
  productsById: Record<string, ProductDto>;
  loading: boolean;
}

export interface ValuedItem extends InventoryStockDto {
  cost: number;
  totalValue: number;
}

export function ValuationTab({ summary, inventory, productsById, loading }: ValuationTabProps) {
  if (loading && !summary) return (
    <div className="flex items-center justify-center py-12">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  const totalValue = summary?.totalStockValue ?? inventory.reduce((sum, inv) => {
    const product = productsById[inv.productId] || inv.product;
    const cost = Number(inv.costPerUnit ?? product?.costProfile?.landedCostEstimate ?? 0);
    return sum + (inv.quantity * cost);
  }, 0);

  const valuedItems: ValuedItem[] = inventory.map((inv) => {
    const product = productsById[inv.productId] || inv.product;
    const cost = Number(inv.costPerUnit ?? product?.costProfile?.landedCostEstimate ?? 0);
    return { ...inv, product, cost, totalValue: inv.quantity * cost };
  }).sort((a, b) => b.totalValue - a.totalValue);

  const withCost = valuedItems.filter((i) => i.cost > 0);
  const withoutCost = valuedItems.filter((i) => i.cost <= 0);

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-br from-purple-500/10 to-orange-500/5 border border-purple-500/20 rounded-2xl p-5 text-center">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">Total Inventory Value</p>
        <p className="text-3xl font-bold text-white">{formatCurrency(totalValue)}</p>
        <p className="text-xs text-muted-foreground mt-1">Based on landed cost profiles · {withCost.length} of {inventory.length} SKUs priced</p>
      </div>

      {withCost.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-white/5">
            <h3 className="text-sm font-semibold">Top Value Items</h3>
          </div>
          <div className="divide-y divide-white/5">
            {withCost.slice(0, 10).map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium">{item.product?.name || "Product"}</p>
                  <p className="text-[10px] text-muted-foreground">{item.quantity} units × {formatCurrency(item.cost)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-purple-400">{formatCurrency(item.totalValue)}</p>
                  {totalValue > 0 && (
                    <p className="text-[10px] text-muted-foreground">{Math.round((item.totalValue / totalValue) * 100)}% of total</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {withoutCost.length > 0 && (
        <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-3">
          <p className="text-xs text-amber-400 font-medium">{withoutCost.length} SKUs missing cost data</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Add cost profiles or landed cost data to get accurate valuations for these items.</p>
        </div>
      )}
    </div>
  );
}
