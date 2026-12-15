import { Injectable, Logger } from '@nestjs/common';
import { calculateEoqReorder, forecastHoltLinear } from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ownStockRows } from '../../core/inventory/inventory-mode';

export type InventoryRiskType = 'out_of_stock' | 'low_stock' | 'unverified_supplier_inventory' | 'no_inventory_tracked';

export interface InventoryRiskSignal {
  type: InventoryRiskType;
  severity: 'critical' | 'high' | 'medium' | 'low';
  message: string;
  detail?: string;
  warehouseId?: string;
  warehouseName?: string;
  currentQty?: number;
  reorderAt?: number;
}

export interface ProductInventoryRisk {
  productId: string;
  productName: string;
  inventoryMode: string | null;
  fulfillmentModel: string | null;
  totalQty: number;
  reservedQty: number;
  availableQty: number;
  hasReorderThreshold: boolean;
  signals: InventoryRiskSignal[];
  riskLevel: 'critical' | 'high' | 'medium' | 'low' | 'none';
}

export interface InventoryRiskReport {
  businessId: string;
  totalProducts: number;
  outOfStockCount: number;
  lowStockCount: number;
  unverifiedCount: number;
  products: ProductInventoryRisk[];
}

const UNVERIFIED_DAYS_THRESHOLD = 7;

@Injectable()
export class InventoryRiskService {
  private readonly logger = new Logger(InventoryRiskService.name);

  constructor(private readonly prisma: PrismaService) {}

  private get db() {
    return this.prisma.client;
  }

  private classifyOverallRisk(signals: InventoryRiskSignal[]): 'critical' | 'high' | 'medium' | 'low' | 'none' {
    if (signals.some(s => s.severity === 'critical')) return 'critical';
    if (signals.some(s => s.severity === 'high')) return 'high';
    if (signals.some(s => s.severity === 'medium')) return 'medium';
    if (signals.some(s => s.severity === 'low')) return 'low';
    return 'none';
  }

  /**
   * W11-CHECKOUT-PAIR-SCOPE review (CPS-SEC-3, CPS-COR-1; D-137): the business's own stock rows only (ownStockRows). A
   * planted row of another business on this business's product was read as its stock: that business's quantity in
   * this business's report, and a product with no inventoryMode taken as tracked from it.
   */
  async evaluateProduct(productId: string, businessId: string): Promise<ProductInventoryRisk | null> {
    const product = await this.db.product.findFirst({
      where: { id: productId, businessId, deletedAt: null },
      include: {
        inventoryStocks: {
          where: ownStockRows(businessId),
          include: { warehouse: { select: { id: true, name: true } } },
        },
        sourceLinks: {
          where: { isActive: true },
          include: {
            supplierProduct: { select: { availability: true, updatedAt: true } },
          },
        },
      },
    });
    if (!product) return null;

    const signals: InventoryRiskSignal[] = [];
    const inventoryMode = product.inventoryMode;
    const fulfillmentModel = product.fulfillmentModel;

    const stocks = product.inventoryStocks;
    const totalQty = stocks.reduce((s, st) => s + st.quantity, 0);
    const reservedQty = stocks.reduce((s, st) => s + st.reserved, 0);
    const availableQty = totalQty - reservedQty;

    const reorderStocks = stocks.filter(st => st.reorderAt !== null && st.reorderAt !== undefined);
    const hasReorderThreshold = reorderStocks.length > 0;

    if (inventoryMode === 'tracked' || (stocks.length > 0)) {
      for (const stock of stocks) {
        const available = stock.quantity - stock.reserved;
        if (available <= 0) {
          signals.push({
            type: 'out_of_stock',
            severity: 'critical',
            message: `Out of stock at ${stock.warehouse.name}`,
            detail: `Quantity: ${stock.quantity}, Reserved: ${stock.reserved}. Restock immediately.`,
            warehouseId: stock.warehouse.id,
            warehouseName: stock.warehouse.name,
            currentQty: stock.quantity,
          });
        } else if (stock.reorderAt !== null && stock.reorderAt !== undefined && available <= stock.reorderAt) {
          signals.push({
            type: 'low_stock',
            severity: 'high',
            message: `Low stock at ${stock.warehouse.name}: ${available} units (reorder at ${stock.reorderAt})`,
            detail: 'Stock has reached or passed the reorder threshold.',
            warehouseId: stock.warehouse.id,
            warehouseName: stock.warehouse.name,
            currentQty: available,
            reorderAt: stock.reorderAt,
          });
        }
      }
    }

    if (fulfillmentModel === 'dropship' || fulfillmentModel === 'preorder') {
      const now = new Date();
      const staleThreshold = new Date(now.getTime() - UNVERIFIED_DAYS_THRESHOLD * 86400000);
      const staleLinks = product.sourceLinks.filter(l => {
        const updatedAt = l.supplierProduct?.updatedAt;
        return updatedAt && new Date(updatedAt) < staleThreshold;
      });
      if (staleLinks.length > 0) {
        signals.push({
          type: 'unverified_supplier_inventory',
          severity: 'medium',
          message: `${staleLinks.length} supplier(s) not verified in ${UNVERIFIED_DAYS_THRESHOLD}+ days`,
          detail: 'Supplier inventory data may be outdated. Verify availability before accepting orders.',
        });
      }

      const unavailableLinks = product.sourceLinks.filter(l => l.supplierProduct?.availability === 'out_of_stock');
      if (unavailableLinks.length > 0 && unavailableLinks.length === product.sourceLinks.length) {
        signals.push({
          type: 'out_of_stock',
          severity: 'critical',
          message: 'All supplier sources report out of stock',
          detail: 'No supplier can fulfill this product. Disable the listing or find alternatives.',
        });
      }
    }

    if (inventoryMode === 'tracked' && stocks.length === 0) {
      signals.push({
        type: 'no_inventory_tracked',
        severity: 'medium',
        message: 'Inventory mode is tracked but no stock records exist',
        detail: 'Add inventory records for this product or change the inventory mode.',
      });
    }

    return {
      productId: product.id,
      productName: product.name,
      inventoryMode,
      fulfillmentModel,
      totalQty,
      reservedQty,
      availableQty,
      hasReorderThreshold,
      signals,
      riskLevel: this.classifyOverallRisk(signals),
    };
  }

  async evaluateAllProducts(businessId: string): Promise<InventoryRiskReport> {
    const products = await this.db.product.findMany({
      where: { businessId, deletedAt: null },
      select: { id: true },
    });

    const results: ProductInventoryRisk[] = [];
    for (const p of products) {
      const risk = await this.evaluateProduct(p.id, businessId);
      if (risk) results.push(risk);
    }

    const outOfStockCount = results.filter(r => r.signals.some(s => s.type === 'out_of_stock')).length;
    const lowStockCount = results.filter(r => r.signals.some(s => s.type === 'low_stock')).length;
    const unverifiedCount = results.filter(r => r.signals.some(s => s.type === 'unverified_supplier_inventory')).length;

    return {
      businessId,
      totalProducts: products.length,
      outOfStockCount,
      lowStockCount,
      unverifiedCount,
      products: results
        .filter(r => r.riskLevel !== 'none')
        .sort((a, b) => {
          const order = { critical: 0, high: 1, medium: 2, low: 3, none: 4 };
          return order[a.riskLevel] - order[b.riskLevel];
        }),
    };
  }

  /**
   * U04 — Native Engine E05 demand forecast + Wilson EOQ replenishment proposal.
   * Connects real invoiceItem sales history and live tenant stock levels into
   * `forecastHoltLinear` + `calculateEoqReorder`, compares against a seasonal-naive
   * baseline (WAPE), and emits an advisory recommendation (never auto-orders without
   * owner authorization).
   */
  async recommendReplenishment(
    businessId: string,
    productId: string,
    options?: {
      readonly orderingCost?: number;
      readonly holdingCostPerUnit?: number;
      readonly leadTimeDays?: number;
      readonly serviceLevelZ?: number;
      readonly lookbackMonths?: number;
    },
  ): Promise<{
    readonly productId: string;
    readonly productName: string;
    readonly availableQty: number;
    readonly monthlyDemandSeries: readonly number[];
    readonly nextMonthForecast: number;
    readonly naiveBaselineForecast: number;
    readonly holtWape: number | null;
    readonly naiveWape: number | null;
    readonly economicOrderQuantity: number;
    readonly safetyStock: number;
    readonly reorderPoint: number;
    readonly shouldReorder: boolean;
    readonly suggestedOrderQty: number;
    readonly advisoryOnly: true;
    readonly requiresHumanApproval: true;
    readonly engine: 'E05';
    readonly llmCalls: 0;
  } | null> {
    const risk = await this.evaluateProduct(productId, businessId);
    if (!risk) return null;

    const lookbackMonths = Math.min(12, Math.max(3, options?.lookbackMonths ?? 6));
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (lookbackMonths - 1), 1));

    const salesItems = await this.db.invoiceItem.findMany({
      where: {
        productId,
        invoice: {
          businessId,
          deletedAt: null,
          status: { in: ['PAID', 'SENT', 'PARTIALLY_PAID', 'OVERDUE'] },
          createdAt: { gte: start },
        },
      },
      select: { quantity: true, invoice: { select: { createdAt: true } } },
    });

    const buckets = new Array<number>(lookbackMonths).fill(0);
    for (const item of salesItems) {
      const dt = new Date(item.invoice.createdAt);
      const monthOffset =
        (dt.getUTCFullYear() - start.getUTCFullYear()) * 12 + (dt.getUTCMonth() - start.getUTCMonth());
      if (monthOffset >= 0 && monthOffset < lookbackMonths) {
        buckets[monthOffset] += Math.max(0, Number(item.quantity ?? 0));
      }
    }

    const totalDemand = buckets.reduce((a, b) => a + b, 0);
    const naiveBaselineForecast = buckets[buckets.length - 1] ?? 0;

    let nextMonthForecast = 0;
    let holtWape: number | null = null;
    let naiveWape: number | null = null;

    if (totalDemand > 0) {
      const holt = forecastHoltLinear(buckets, 1);
      nextMonthForecast = Math.max(0, Number((holt.forecast[0] ?? naiveBaselineForecast).toFixed(2)));

      // Rolling-origin 1-step-ahead WAPE comparator over historical buckets [2..n-1]
      if (buckets.length >= 3) {
        let holtAbsErr = 0;
        let naiveAbsErr = 0;
        let actualSum = 0;
        for (let i = 2; i < buckets.length; i++) {
          const actual = buckets[i];
          actualSum += actual;
          const naivePred = buckets[i - 1];
          const holtStep = forecastHoltLinear(buckets.slice(0, i), 1);
          const holtPred = Math.max(0, holtStep.forecast[0] ?? naivePred);
          holtAbsErr += Math.abs(actual - holtPred);
          naiveAbsErr += Math.abs(actual - naivePred);
        }
        if (actualSum > 0) {
          holtWape = Number((holtAbsErr / actualSum).toFixed(4));
          naiveWape = Number((naiveAbsErr / actualSum).toFixed(4));
        }
      }
    }

    const avgMonthly = totalDemand / lookbackMonths;
    const annualDemand = Math.max(0, Math.round(Math.max(nextMonthForecast, avgMonthly) * 12));
    const mean = avgMonthly;
    const monthlyVariance =
      buckets.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, buckets.length);
    const dailyDemandStdDev = Math.sqrt(monthlyVariance) / Math.sqrt(30);

    const eoq = calculateEoqReorder({
      annualDemand,
      orderingCost: Math.max(1, options?.orderingCost ?? 50),
      holdingCostPerUnit: Math.max(0.01, options?.holdingCostPerUnit ?? 5),
      leadTimeDays: Math.max(0, options?.leadTimeDays ?? 7),
      dailyDemandStdDev,
      serviceLevelZ: options?.serviceLevelZ ?? 1.65,
    });

    const shouldReorder = annualDemand > 0 && risk.availableQty <= eoq.reorderPoint;
    const suggestedOrderQty = shouldReorder
      ? Math.max(eoq.economicOrderQuantity, eoq.reorderPoint - risk.availableQty)
      : 0;

    return {
      productId: risk.productId,
      productName: risk.productName,
      availableQty: risk.availableQty,
      monthlyDemandSeries: buckets,
      nextMonthForecast,
      naiveBaselineForecast,
      holtWape,
      naiveWape,
      economicOrderQuantity: eoq.economicOrderQuantity,
      safetyStock: eoq.safetyStock,
      reorderPoint: eoq.reorderPoint,
      shouldReorder,
      suggestedOrderQty,
      advisoryOnly: true,
      requiresHumanApproval: true,
      engine: 'E05',
      llmCalls: 0,
    };
  }
}
