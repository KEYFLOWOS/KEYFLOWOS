"use client";

import { useState, useEffect, useRef, useId, type Dispatch, type SetStateAction } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { apiGet, apiPost, apiDelete, getAuthHeaders, API_BASE } from "@/lib/api";
import { toast } from "sonner";
import { moduleWriteRefusal } from "@/lib/module-access";
import { showRefusal } from "@/lib/failure-kit";
import { useModuleVisible } from "@/lib/module-visibility";
import { saveAs } from "@/lib/download";
import { usePagination } from "./marketplace-utils";
import type { ProductDto, WarehouseDto, InventoryStockDto, InventoryMovementDto, InventoryAlertDto, InventorySummaryDto, PurchaseOrderDto, InventorySheetStatusDto, InventorySheetDiffDto, InventorySheetPullPreviewDto, InventoryImportResultDto, XlsxImportWizardState } from "@/lib/types/marketplace";
import { ICC_TABS, readXlsxAsRows, type ICCTab, type AdjustFormState, type TransferFormState } from "./inventory-command-center/inventory-shared";
import { OverviewTab, StockGridTab, MovementsTab, WarehousesTab, PurchaseOrdersTab, AlertsTab, ValuationTab } from "./inventory-command-center/inventory-core-tabs";
import { SpreadsheetsTab } from "./inventory-command-center/inventory-spreadsheets-tab";

export function InventoryCommandCenter({
  businessId,
  basePath,
  warehouses: initialWarehouses,
  inventory: initialInventory,
  products,
  purchaseOrders: initialPOs,
  onCreateWarehouse,
  onEditWarehouse,
  onDeleteWarehouse,
  onAddInventory,
  onCreatePO,
  onEditPO,
  onRefresh,
}: {
  businessId: string;
  basePath: string;
  warehouses: WarehouseDto[];
  inventory: InventoryStockDto[];
  products: ProductDto[];
  purchaseOrders: PurchaseOrderDto[];
  onCreateWarehouse: () => void;
  onEditWarehouse: (wh: WarehouseDto) => void;
  onDeleteWarehouse: (id: string) => void;
  onAddInventory: () => void;
  /** BUG-057: the create-PO door; it renders only while procurement is visible, and the container passes it only then. */
  onCreatePO?: () => void;
  onEditPO: (po: PurchaseOrderDto) => void;
  onRefresh: () => void;
}) {
  // W11-WEB-INVENTORY-REFUSALS (BUG-057 by removal): purchase orders are V1.5 with procurement. While the module is
  // hidden (production flags), the Purchase Orders tab and every create-PO door are not rendered.
  const procurementVisible = useModuleVisible("procurement");
  const createPO = procurementVisible ? onCreatePO : undefined;
  const tabs = procurementVisible ? ICC_TABS : ICC_TABS.filter((tab) => tab.key !== "orders");
  const [activeTab, setActiveTab] = useState<ICCTab>("overview");
  const [warehouses, setWarehouses] = useState<WarehouseDto[]>(initialWarehouses);
  const [inventory, setInventory] = useState<InventoryStockDto[]>(initialInventory);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderDto[]>(initialPOs);

  const [summary, setSummary] = useState<InventorySummaryDto | null>(null);
  const [movements, setMovements] = useState<InventoryMovementDto[]>([]);
  const [alerts, setAlerts] = useState<InventoryAlertDto[]>([]);
  const [loadedTabKey, setLoadedTabKey] = useState<string | null>(null);
  const tabNeedsFetch =
    Boolean(businessId) &&
    (activeTab === "overview" ||
      activeTab === "valuation" ||
      activeTab === "movements" ||
      activeTab === "alerts" ||
      activeTab === "orders" ||
      activeTab === "spreadsheets");
  const tabLoadKey = `${businessId}:${activeTab}`;
  const loadingData = tabNeedsFetch && loadedTabKey !== tabLoadKey;

  const [stockSearch, setStockSearch] = useState("");
  const [stockWarehouseFilter, setStockWarehouseFilter] = useState("all");
  const [stockStatusFilter, setStockStatusFilter] = useState("all");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());

  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<InventoryStockDto | null>(null);
  const [adjustData, setAdjustData] = useState<AdjustFormState>({ quantityChange: 0, reasonCode: "COUNT_CORRECTION", note: "" });
  const [adjustSaving, setAdjustSaving] = useState(false);

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferData, setTransferData] = useState<TransferFormState>({ productId: "", fromWarehouseId: "", toWarehouseId: "", quantity: 1, note: "" });
  const [transferSaving, setTransferSaving] = useState(false);

  const [sheetStatus, setSheetStatus] = useState<InventorySheetStatusDto | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetAction, setSheetAction] = useState<string | null>(null);
  const [pullPreview, setPullPreview] = useState<InventorySheetPullPreviewDto | null>(null);
  const [sheetDiff, setSheetDiff] = useState<InventorySheetDiffDto | null>(null);
  const [conflictResolutions, setConflictResolutions] = useState<Record<number, "system" | "sheet">>({});
  const [importResult, setImportResult] = useState<InventoryImportResultDto | null>(null);
  const [xlsxImporting, setXlsxImporting] = useState(false);
  const [xlsxWizard, setXlsxWizard] = useState<XlsxImportWizardState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const EXPECTED_COLUMNS = ["SKU", "Product Name", "Warehouse", "Quantity On Hand", "Reserved", "Reorder Level", "Cost Per Unit", "Currency"];

  const productsById: Record<string, ProductDto> = Object.fromEntries(products.map((p) => [p.id, p]));
  const warehousesById: Record<string, WarehouseDto> = Object.fromEntries(warehouses.map((w) => [w.id, w]));

  const [prevInitialWarehouses, setPrevInitialWarehouses] = useState(initialWarehouses);
  if (initialWarehouses !== prevInitialWarehouses) {
    setPrevInitialWarehouses(initialWarehouses);
    setWarehouses(initialWarehouses);
  }
  const [prevInitialInventory, setPrevInitialInventory] = useState(initialInventory);
  if (initialInventory !== prevInitialInventory) {
    setPrevInitialInventory(initialInventory);
    setInventory(initialInventory);
  }
  const [prevInitialPOs, setPrevInitialPOs] = useState(initialPOs);
  if (initialPOs !== prevInitialPOs) {
    setPrevInitialPOs(initialPOs);
    setPurchaseOrders(initialPOs);
  }

  useEffect(() => {
    if (!tabNeedsFetch) return;
    let cancelled = false;
    void (async () => {
      try {
        if (activeTab === "overview" || activeTab === "valuation") {
          const res = await apiGet<InventorySummaryDto>(`${basePath}/inventory/summary`);
          if (!cancelled && res.data) setSummary(res.data);
        }
        if (activeTab === "movements") {
          const res = await apiGet<InventoryMovementDto[]>(`${basePath}/inventory/movements`);
          if (!cancelled && res.data) setMovements(res.data);
        }
        if (activeTab === "alerts") {
          const res = await apiGet<InventoryAlertDto[]>(`${basePath}/inventory/alerts`);
          if (!cancelled && res.data) setAlerts(Array.isArray(res.data) ? res.data : []);
        }
        if (activeTab === "orders") {
          const res = await apiGet<PurchaseOrderDto[] | { data: PurchaseOrderDto[] }>(`${basePath}/purchase-orders`);
          if (!cancelled && res.data) setPurchaseOrders(Array.isArray(res.data) ? res.data : (res.data.data ?? []));
        }
        if (activeTab === "spreadsheets") {
          const res = await apiGet<InventorySheetStatusDto>(`/drive/businesses/${businessId}/inventory-sheet/status`);
          if (!cancelled && res.data) setSheetStatus(res.data);
        }
      } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
      if (!cancelled) setLoadedTabKey(tabLoadKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, basePath, businessId, tabLoadKey, tabNeedsFetch]);

  const filteredInventory = inventory.filter(inv => {
    const product = productsById[inv.productId] || inv.product;
    const matchesSearch = !stockSearch || product?.name?.toLowerCase().includes(stockSearch.toLowerCase()) || product?.sku?.toLowerCase().includes(stockSearch.toLowerCase());
    const matchesWarehouse = stockWarehouseFilter === "all" || inv.warehouseId === stockWarehouseFilter;
    const matchesStatus = stockStatusFilter === "all" ||
      (stockStatusFilter === "out" && inv.quantity <= 0) ||
      (stockStatusFilter === "low" && inv.reorderAt && inv.quantity > 0 && inv.quantity <= inv.reorderAt) ||
      (stockStatusFilter === "ok" && inv.quantity > 0 && (!inv.reorderAt || inv.quantity > inv.reorderAt));
    return matchesSearch && matchesWarehouse && matchesStatus;
  });

  const { page, pageSize, setPage, setPageSize, totalPages, paginated } = usePagination(filteredInventory, 20);

  const handleAdjust = async () => {
    if (!adjustTarget) return;
    // W11-WEB-INVENTORY-REFUSALS (BUG-032): a Manual adjustment needs a note; the modal says so and sends nothing
    // without one.
    if (adjustNoteMissing(adjustData)) return;
    setAdjustSaving(true);
    try {
      // SWEEP-P0-SCOPES (BUG-015): adjusting stock needs storefront write; a refused adjustment
      // says why and keeps the modal open (it closed as if applied).
      // FU-L-046 (W11 review IWR-D4): said with the FAILURE-KIT refusal toast, as a transfer is (the server's words;
      // for a missing storefront scope, what the adjustment needs and to ask the owner).
      const answer = await apiPost({ path: `${basePath}/inventory/adjust`, body: { stockId: adjustTarget.id, ...adjustData } });
      if (showRefusal(answer, { what: "adjust stock" })) {
        setAdjustSaving(false);
        return;
      }
      setShowAdjustModal(false);
      setAdjustTarget(null);
      toast.success("Stock adjusted");
      const res = await apiGet<InventoryStockDto[]>(`${basePath}/inventory`);
      if (res.data) setInventory(res.data);
      const movRes = await apiGet<InventoryMovementDto[]>(`${basePath}/inventory/movements`);
      if (movRes.data) setMovements(movRes.data);
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setAdjustSaving(false);
  };

  const handleTransfer = async () => {
    setTransferSaving(true);
    try {
      // SWEEP-P0-SCOPES (BUG-015): as an adjustment, a refused transfer says why and stays open.
      // W11-WEB-INVENTORY-REFUSALS (BUG-032): said with the FAILURE-KIT refusal toast (the server's words; for a
      // missing storefront scope, what the transfer needs and to ask the owner). The form keeps what was entered.
      const answer = await apiPost({ path: `${basePath}/inventory/transfer`, body: transferData });
      if (showRefusal(answer, { what: "transfer stock" })) {
        setTransferSaving(false);
        return;
      }
      setShowTransferModal(false);
      toast.success("Stock transferred");
      const res = await apiGet<InventoryStockDto[]>(`${basePath}/inventory`);
      if (res.data) setInventory(res.data);
      const movRes = await apiGet<InventoryMovementDto[]>(`${basePath}/inventory/movements`);
      if (movRes.data) setMovements(movRes.data);
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setTransferSaving(false);
  };

  const handleExportExcel = async () => {
    try {
      const res = await fetch(`${API_BASE}${basePath}/inventory/export-excel`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const blob = await res.blob();
      saveAs(blob, `inventory-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await fetch(`${API_BASE}${basePath}/inventory/template-excel`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const blob = await res.blob();
      saveAs(blob, "inventory-template.xlsx");
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
  };

  const handleXlsxImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = "";
    try {
      const data = await readXlsxAsRows(file);
      if (!data.length) return;
      const headers = (data[0] || []).map((h) => String(h ?? "").trim());
      const previewRows = data.slice(1, 6);
      const autoMap: Record<string, string> = {};
      for (const expected of EXPECTED_COLUMNS) {
        const match = headers.find((h: string) => h.toLowerCase() === expected.toLowerCase());
        autoMap[expected] = match || "";
      }
      setXlsxWizard({ file, headers, previewRows, columnMap: autoMap });
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
      setImportResult({ imported: 0, skipped: 0, errors: ["Failed to parse Excel file"] });
    }
  };

  const handleApplyXlsxMapping = async () => {
    if (!xlsxWizard) return;
    setXlsxImporting(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const rawRows = await readXlsxAsRows(xlsxWizard.file);
      const headers = rawRows[0] || [];
      const headerIdx: Record<string, number> = {};
      headers.forEach((h, i) => { headerIdx[String(h ?? "").trim()] = i; });

      const mappedRows = rawRows.slice(1).map((row) => {
        const obj: Record<string, string> = {};
        for (const [expected, sourceCol] of Object.entries(xlsxWizard.columnMap)) {
          if (sourceCol) obj[expected] = String(row[headerIdx[sourceCol]] ?? "");
        }
        return obj;
      }).filter(r => r["Product Name"] || r["SKU"]);

      const newWorkbook = new ExcelJS.Workbook();
      const newSheet = newWorkbook.addWorksheet("Sheet1");
      newSheet.addRow(EXPECTED_COLUMNS);
      for (const r of mappedRows) {
        newSheet.addRow(EXPECTED_COLUMNS.map(c => r[c] ?? ""));
      }
      const buffer = await newWorkbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const form = new FormData();
      form.append("file", blob, "inventory.xlsx");
      const res = await fetch(`${API_BASE}${basePath}/inventory/import-excel`, { method: "POST", body: form, headers: getAuthHeaders() });
      const data = await res.json() as InventoryImportResultDto & { message?: string | string[] };
      if (!res.ok) {
        // SWEEP-P0-SCOPES review repair (CR-4): a refused import (storefront write) is the server's
        // reason, not an import result rendered from the refusal body.
        const reason = Array.isArray(data?.message) ? data.message.join(", ") : data?.message || `Import failed (${res.status})`;
        toast.error(reason);
        setXlsxImporting(false);
        return;
      }
      setImportResult(data);
      setXlsxWizard(null);
      const invRes = await apiGet<InventoryStockDto[]>(`${basePath}/inventory`);
      if (invRes.data) setInventory(invRes.data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Import failed";
      setImportResult({ imported: 0, skipped: 0, errors: [message] });
    }
    setXlsxImporting(false);
  };

  const handlePushToSheet = async () => {
    setSheetLoading(true);
    setSheetAction("push");
    try {
      // SWEEP-P0-SCOPES review repair (CR-4): a refused push (storefront write) says why.
      const pushed = await apiPost({ path: `/drive/businesses/${businessId}/inventory-sheet/push`, body: {} });
      if (pushed.error) toast.error(pushed.error);
      const res = await apiGet<InventorySheetStatusDto>(`/drive/businesses/${businessId}/inventory-sheet/status`);
      if (res.data) setSheetStatus(res.data);
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
    setSheetAction(null);
  };

  const handlePullFromSheet = async () => {
    setSheetLoading(true);
    setSheetAction("pull");
    try {
      const res = await apiGet<InventorySheetPullPreviewDto>(`/drive/businesses/${businessId}/inventory-sheet/pull`);
      if (res.data) setPullPreview(res.data);
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
    setSheetAction(null);
  };

  const handleApplyPulledInventory = async (rows: Record<string, string>[]) => {
    setSheetLoading(true);
    setSheetAction("apply");
    try {
      const res = await apiPost({ path: `/drive/businesses/${businessId}/inventory-sheet/apply`, body: { rows } });
      if (res.data) setImportResult(res.data as InventoryImportResultDto);
      else if (res.error) toast.error(res.error);
      const invRes = await apiGet<InventoryStockDto[]>(`${basePath}/inventory`);
      if (invRes.data) setInventory(invRes.data);
      setPullPreview(null);
      setSheetDiff(null);
      setConflictResolutions({});
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
    setSheetAction(null);
  };

  const handleGenerateDiff = async () => {
    setSheetLoading(true);
    setSheetAction("diff");
    try {
      const res = await apiGet<InventorySheetDiffDto>(`/drive/businesses/${businessId}/inventory-sheet/diff`);
      if (res.data) {
        setSheetDiff(res.data);
        const defaultResolutions: Record<number, "system" | "sheet"> = {};
        (res.data.conflicts || []).forEach((_, i) => { defaultResolutions[i] = "sheet"; });
        setConflictResolutions(defaultResolutions);
      }
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
    setSheetAction(null);
  };

  const handleApplyResolved = async () => {
    if (!sheetDiff?.conflicts) return;
    const rowsToApply = sheetDiff.conflicts
      .filter((_, i) => conflictResolutions[i] === "sheet")
      .map((c) => ({
        'SKU': c.sku ?? '',
        'Product Name': c.productName ?? '',
        'Warehouse': c.warehouseName ?? '',
        'Quantity On Hand': String(c.sheetQty ?? ''),
        'Reorder Level': c.sheetReorderAt !== null && c.sheetReorderAt !== undefined ? String(c.sheetReorderAt) : '',
      }));
    await handleApplyPulledInventory(rowsToApply);
  };

  const handleCreateSheet = async () => {
    setSheetLoading(true);
    try {
      const res = await apiPost({ path: `/drive/businesses/${businessId}/inventory-sheet/create`, body: { title: "Inventory Sync" } });
      if (res.error) toast.error(res.error);
      const sheetData = res.data as { fileId?: string; name?: string } | undefined;
      if (sheetData) setSheetStatus({ ...sheetStatus, linkedSheetId: sheetData.fileId ?? null, linkedSheetName: sheetData.name ?? null });
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
  };

  const handleUnlinkSheet = async () => {
    setSheetLoading(true);
    try {
      // SWEEP-P0-SCOPES review repair (CR-4): a refused unlink (storefront write) keeps the sheet
      // shown as linked, as it still is on the server, and says why.
      const res = await apiDelete(`/drive/businesses/${businessId}/inventory-sheet/unlink`);
      if (res.error) {
        toast.error(res.error);
      } else {
        setSheetStatus({ ...sheetStatus, linkedSheetId: null, linkedSheetName: null, lastSyncAt: null });
      }
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
    setSheetLoading(false);
  };

  const handleAdvancePO = async (poId: string, status: string) => {
    try {
      // PR195-KEY-GATES (review finding CRR-P195BD-1): moving a purchase order needs expenses write on the server
      // (its receipt posts the purchase; PR195-BOOKS-DOORS). The api client answers a refusal as { error, status }
      // and does not throw, so the answer is read: a refusal is said, and nothing is reloaded as though it moved.
      const advanced = await apiPost({ path: `${basePath}/purchase-orders/${poId}/advance`, body: { status } });
      const refused = moduleWriteRefusal(advanced, "expenses", "move purchase orders");
      if (refused) {
        toast.error(refused);
        return;
      }
      const res = await apiGet<PurchaseOrderDto[] | { data: PurchaseOrderDto[] }>(`${basePath}/purchase-orders`);
      if (res.data) setPurchaseOrders(Array.isArray(res.data) ? res.data : (res.data.data ?? []));
      onRefresh();
    } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hide">
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl whitespace-nowrap transition-all ${isActive ? "text-white" : "text-muted-foreground hover:text-white hover:bg-white/5"}`}
            >
              {isActive && (
                <motion.div
                  layoutId="icc-tab"
                  className="absolute inset-0 bg-orange-500/20 border border-orange-500/30 rounded-xl"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              )}
              <span className="relative flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.15 }}
        >
          {activeTab === "overview" && (
            <OverviewTab
              summary={summary}
              loading={loadingData}
              inventory={inventory}
              warehouses={warehouses}
              onAddInventory={onAddInventory}
              onCreateWarehouse={onCreateWarehouse}
            />
          )}

          {activeTab === "stock" && (
            <StockGridTab
              inventory={filteredInventory}
              paginated={paginated}
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              setPage={setPage}
              setPageSize={setPageSize}
              warehouses={warehouses}
              productsById={productsById}
              warehousesById={warehousesById}
              stockSearch={stockSearch}
              setStockSearch={setStockSearch}
              stockWarehouseFilter={stockWarehouseFilter}
              setStockWarehouseFilter={setStockWarehouseFilter}
              stockStatusFilter={stockStatusFilter}
              setStockStatusFilter={setStockStatusFilter}
              expandedRows={expandedRows}
              setExpandedRows={setExpandedRows}
              onAdjust={(inv) => { setAdjustTarget(inv); setAdjustData({ quantityChange: 0, reasonCode: "COUNT_CORRECTION", note: "" }); setShowAdjustModal(true); }}
              onAddInventory={onAddInventory}
            />
          )}

          {activeTab === "movements" && (
            <MovementsTab
              movements={movements}
              loading={loadingData}
              inventory={inventory}
              productsById={productsById}
              warehousesById={warehousesById}
              onAdjust={(inv) => { setAdjustTarget(inv); setAdjustData({ quantityChange: 0, reasonCode: "COUNT_CORRECTION", note: "" }); setShowAdjustModal(true); }}
              onShowTransfer={() => setShowTransferModal(true)}
            />
          )}

          {activeTab === "warehouses" && (
            <WarehousesTab
              warehouses={warehouses}
              inventory={inventory}
              productsById={productsById}
              onCreateWarehouse={onCreateWarehouse}
              onEditWarehouse={onEditWarehouse}
              onDeleteWarehouse={onDeleteWarehouse}
              onShowTransfer={() => setShowTransferModal(true)}
            />
          )}

          {activeTab === "orders" && procurementVisible && (
            <PurchaseOrdersTab
              purchaseOrders={purchaseOrders}
              onCreatePO={createPO}
              onEditPO={onEditPO}
              onAdvancePO={handleAdvancePO}
            />
          )}

          {activeTab === "alerts" && (
            <AlertsTab
              alertItems={alerts}
              loading={loadingData}
              onCreatePO={createPO}
            />
          )}

          {activeTab === "valuation" && (
            <ValuationTab
              summary={summary}
              inventory={inventory}
              productsById={productsById}
              loading={loadingData}
            />
          )}

          {activeTab === "spreadsheets" && (
            <SpreadsheetsTab
              sheetStatus={sheetStatus}
              sheetLoading={sheetLoading}
              sheetAction={sheetAction}
              pullPreview={pullPreview}
              sheetDiff={sheetDiff}
              conflictResolutions={conflictResolutions}
              setConflictResolutions={setConflictResolutions}
              importResult={importResult}
              xlsxImporting={xlsxImporting}
              xlsxWizard={xlsxWizard}
              setXlsxWizard={setXlsxWizard}
              expectedColumns={EXPECTED_COLUMNS}
              onApplyXlsxMapping={handleApplyXlsxMapping}
              fileInputRef={fileInputRef}
              onPush={handlePushToSheet}
              onPull={handlePullFromSheet}
              onApply={handleApplyPulledInventory}
              onGenerateDiff={handleGenerateDiff}
              onApplyResolved={handleApplyResolved}
              onCreateSheet={handleCreateSheet}
              onUnlink={handleUnlinkSheet}
              onExportExcel={handleExportExcel}
              onDownloadTemplate={handleDownloadTemplate}
              onXlsxImport={handleXlsxImport}
              onConnectDrive={async () => {
                // W9-GOOGLE-WEB-403 (owner ruling D-99, [V94D-T04]): a member who
                // is not the business owner is refused the Drive consent URL (403
                // GOOGLE_CONNECT_OWNER_ONLY); show the server's refusal.
                try {
                  const res = await apiGet<{ url: string }>(`/drive/businesses/${businessId}/auth-url`);
                  if (res.data?.url) window.location.href = res.data.url;
                  else toast.error(res.error || "Could not start Google Drive sign-in");
                } catch (__nfErr) { console.warn(`[inventory-command-center] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));}
              }}
              onLinkSheet={async (sheetId: string, sheetName: string) => {
                // SWEEP-P0-SCOPES second review repair (CRV-2): a refused link (storefront write) says
                // why; the chain dropped the POST's answer and reloaded the status with no word.
                const linked = await apiPost({ path: `/drive/businesses/${businessId}/inventory-sheet/link`, body: { sheetId, sheetName } });
                if (linked.error) {
                  toast.error(linked.error);
                  return;
                }
                const r = await apiGet<InventorySheetStatusDto>(`/drive/businesses/${businessId}/inventory-sheet/status`);
                if (r.data) setSheetStatus(r.data);
              }}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {showAdjustModal && (
        <AdjustModal
          target={adjustTarget}
          data={adjustData}
          setData={setAdjustData}
          saving={adjustSaving}
          productsById={productsById}
          warehousesById={warehousesById}
          onSave={handleAdjust}
          onClose={() => setShowAdjustModal(false)}
        />
      )}

      {showTransferModal && (
        <TransferModal
          data={transferData}
          setData={setTransferData}
          saving={transferSaving}
          inventory={inventory}
          warehouses={warehouses}
          productsById={productsById}
          onSave={handleTransfer}
          onClose={() => setShowTransferModal(false)}
        />
      )}
    </div>
  );
}

interface AdjustModalProps {
  target: InventoryStockDto | null;
  data: AdjustFormState;
  setData: Dispatch<SetStateAction<AdjustFormState>>;
  saving: boolean;
  productsById: Record<string, ProductDto>;
  warehousesById: Record<string, WarehouseDto>;
  onSave: () => void;
  onClose: () => void;
}

/** BUG-032: a Manual adjustment says why in its note; without one (blank counts as none) it is not sent. */
function adjustNoteMissing(data: AdjustFormState): boolean {
  return data.reasonCode === "MANUAL" && data.note.trim() === "";
}

function AdjustModal({ target, data, setData, saving, productsById, warehousesById, onSave, onClose }: AdjustModalProps) {
  const noteRequired = data.reasonCode === "MANUAL";
  const noteMissing = adjustNoteMissing(data);
  const noteId = useId();
  const noteHintId = `${noteId}-hint`;
  const product = target ? (productsById[target.productId] || target.product) : null;
  const warehouse = target ? ((target.warehouseId ? warehousesById[target.warehouseId] : undefined) || target.warehouse) : null;

  const REASON_CODES = [
    { value: "COUNT_CORRECTION", label: "Physical Count Correction" },
    { value: "DAMAGE", label: "Damaged/Expired" },
    { value: "RETURN", label: "Customer Return" },
    { value: "THEFT_LOSS", label: "Theft / Loss" },
    { value: "MANUAL", label: "Manual Adjustment" },
    { value: "INITIAL_COUNT", label: "Initial Stock Count" },
  ];

  return (
    <div className="fixed inset-0 z-[var(--kf-z-modal)] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="relative bg-card border border-border rounded-2xl p-5 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Stock Adjustment</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 text-muted-foreground"><X className="w-4 h-4" /></button>
        </div>

        <div className="space-y-3">
          <div className="bg-white/5 rounded-xl p-3 text-xs">
            <p className="font-medium">{product?.name || "Product"}</p>
            <p className="text-muted-foreground">{warehouse?.name || "Warehouse"} • Current: {target?.quantity ?? 0} units</p>
          </div>

          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Quantity Change</label>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setData((d) => ({ ...d, quantityChange: Math.min(d.quantityChange - 1, -1) }))}
                className="w-8 h-8 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors flex items-center justify-center text-lg font-bold"
              >−</button>
              <input
                type="number"
                value={data.quantityChange}
                onChange={e => setData((d) => ({ ...d, quantityChange: parseInt(e.target.value) || 0 }))}
                className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-center text-white focus:outline-none focus:border-orange-500/40"
              />
              <button
                onClick={() => setData((d) => ({ ...d, quantityChange: Math.max(d.quantityChange + 1, 1) }))}
                className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 transition-colors flex items-center justify-center text-lg font-bold"
              >+</button>
            </div>
            {data.quantityChange !== 0 && (
              <p className="text-[10px] text-muted-foreground mt-1">
                New quantity: {(target?.quantity ?? 0) + data.quantityChange}
                {data.quantityChange > 0 ? ` (+${data.quantityChange})` : ` (${data.quantityChange})`}
              </p>
            )}
          </div>

          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Reason</label>
            <select
              value={data.reasonCode}
              onChange={e => setData((d) => ({ ...d, reasonCode: e.target.value }))}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40"
            >
              {REASON_CODES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor={noteId} className="text-[11px] text-muted-foreground block mb-1">{noteRequired ? "Note (required)" : "Note (optional)"}</label>
            <textarea
              id={noteId}
              value={data.note}
              onChange={e => setData((d) => ({ ...d, note: e.target.value }))}
              placeholder="Additional context for this adjustment..."
              rows={2}
              required={noteRequired}
              aria-required={noteRequired}
              aria-describedby={noteMissing ? noteHintId : undefined}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-orange-500/40 resize-none"
            />
            {noteMissing && (
              <p id={noteHintId} className="text-[10px] text-amber-400 mt-1">A note is required for a manual adjustment: say why the stock changed.</p>
            )}
          </div>
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="flex-1 py-2 rounded-xl text-xs font-medium border border-white/10 text-muted-foreground hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
          <button
            onClick={onSave}
            disabled={saving || data.quantityChange === 0 || noteMissing}
            className="flex-1 py-2 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : "Apply Adjustment"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

interface TransferModalProps {
  data: TransferFormState;
  setData: Dispatch<SetStateAction<TransferFormState>>;
  saving: boolean;
  inventory: InventoryStockDto[];
  warehouses: WarehouseDto[];
  productsById: Record<string, ProductDto>;
  onSave: () => void;
  onClose: () => void;
}

function TransferModal({ data, setData, saving, inventory, warehouses, productsById, onSave, onClose }: TransferModalProps) {
  const products = [...new Map(inventory.map((inv) => [inv.productId, productsById[inv.productId] || inv.product])).values()].filter((p): p is ProductDto => Boolean(p));

  return (
    <div className="fixed inset-0 z-[var(--kf-z-modal)] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="relative bg-card border border-border rounded-2xl p-5 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Inter-Warehouse Transfer</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-white/10 text-muted-foreground"><X className="w-4 h-4" /></button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Product</label>
            <select value={data.productId} onChange={e => setData((d) => ({ ...d, productId: e.target.value }))} className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40">
              <option value="">Select product...</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">From Warehouse</label>
              <select value={data.fromWarehouseId} onChange={e => setData((d) => ({ ...d, fromWarehouseId: e.target.value }))} className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40">
                <option value="">Select...</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">To Warehouse</label>
              <select value={data.toWarehouseId} onChange={e => setData((d) => ({ ...d, toWarehouseId: e.target.value }))} className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40">
                <option value="">Select...</option>
                {warehouses.filter((w) => w.id !== data.fromWarehouseId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Quantity</label>
            <input
              type="number"
              min="1"
              value={data.quantity}
              onChange={e => setData((d) => ({ ...d, quantity: parseInt(e.target.value) || 1 }))}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500/40"
            />
          </div>

          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Note (optional)</label>
            <input
              value={data.note}
              onChange={e => setData((d) => ({ ...d, note: e.target.value }))}
              placeholder="Reason for transfer..."
              className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-orange-500/40"
            />
          </div>
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className="flex-1 py-2 rounded-xl text-xs font-medium border border-white/10 text-muted-foreground hover:text-white hover:bg-white/5 transition-colors">Cancel</button>
          <button
            onClick={onSave}
            disabled={saving || !data.productId || !data.fromWarehouseId || !data.toWarehouseId}
            className="flex-1 py-2 rounded-xl text-xs font-medium bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:bg-orange-500/30 transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : "Transfer Stock"}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
