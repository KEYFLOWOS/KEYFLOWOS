import { NotFoundException, BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { lockStockRowPairsInOrder, STOCK_LOCK_TX_OPTIONS } from '../../../core/inventory/stock-lock-order';
import { createStockRowOrConflict, ownedProductsAndWarehouses, retryOnOwnStockRowRace, StockRowHeldConflict } from '../../../core/inventory/stock-ownership';
import { readInventoryUpsert, INVENTORY_RESERVED_NOT_EDITABLE, INVENTORY_QUANTITY_BELOW_RESERVED, type InventorySetRecord } from '../marketplace.service';

export interface MarketplaceInventoryExcelHost {
  readonly prisma: PrismaService;
  sheetToObjects(sheet: ExcelJS.Worksheet): Array<Record<string, unknown>>;
  setInventoryStock(businessId: string, data: unknown, record: InventorySetRecord): Promise<any>;
  cellValueToPrimitive(value: ExcelJS.CellValue): unknown;
}

export class MarketplaceInventoryExcelDelegate {
  constructor(private readonly host: MarketplaceInventoryExcelHost) {}

  /**
   * The stock set itself (upsertInventory's doc): POST .../inventory and each
   * row of the Excel import. `record` says what the one movement of a quantity
   * change is written as, so the import keeps its single EXCEL_IMPORT movement
   * (D-139) and no SET movement is written beside it.
   */
  async setInventoryStock(businessId: string, data: unknown, record: InventorySetRecord) {
    const fields = readInventoryUpsert(data);
    const { productId, warehouseId } = fields;
    const owned = await ownedProductsAndWarehouses(this.host.prisma.client, businessId, [productId], [warehouseId]);
    if (!owned.products.has(productId)) throw new NotFoundException('Product not found');
    if (!owned.warehouses.has(warehouseId)) throw new NotFoundException('Warehouse not found');

    // SEC-UPS-1 / W11-STOCK-ROW-RACE: a create that loses the pair to the business's own row is run again once.
    return retryOnOwnStockRowRace(this.host.prisma.client, businessId, () =>
      this.host.prisma.client.$transaction(async (tx) => {
        const locked = await lockStockRowPairsInOrder(tx, businessId, [{ productId, warehouseId }]);
        let existing = await tx.inventoryStock.findFirst({ where: { businessId, productId, warehouseId } });
        // W11-INV-SET-MOVEMENT review (SEC-R2-1): a row created and committed between the lock statement (which then
        // locked nothing) and this read was read unlocked, so a reservation or a receipt committing after the read was
        // not seen by the checks below, nor by the movement's difference. Such a row is locked now and read again
        // (one row, the pair's: no new edge in the stock lock order); a row gone meanwhile reads as none.
        if (existing && !locked.includes(existing.id)) {
          const lockedNow = await lockStockRowPairsInOrder(tx, businessId, [{ productId, warehouseId }]);
          existing = await tx.inventoryStock.findFirst({ where: { businessId, productId, warehouseId } });
          // Round-3 review (SEC-R3-1, COR-R3-4): a row read now that this second statement did not lock either
          // (the first deleted, another created meanwhile) is not acted on: the transaction rolls back (nothing is
          // written yet) and is run again once, as a lost create is (retryOnOwnStockRowRace).
          if (existing && !lockedNow.includes(existing.id)) throw new StockRowHeldConflict({ productId, warehouseId });
        }

        // D-139: checked against the row as read under its lock (a pair with no row reserves nothing).
        const storedReserved = existing?.reserved ?? 0;
        if (fields.reserved !== undefined && fields.reserved !== storedReserved) {
          throw new BadRequestException({
            code: INVENTORY_RESERVED_NOT_EDITABLE,
            message: 'Inventory reserved cannot be set directly; only order reservations change it',
          });
        }
        if (fields.quantity !== undefined && fields.quantity < storedReserved) {
          throw new BadRequestException({
            code: INVENTORY_QUANTITY_BELOW_RESERVED,
            message: `Inventory quantity cannot be less than the quantity reserved for orders (${storedReserved})`,
          });
        }
        const previousQuantity = existing ? existing.quantity : null;
        const quantityChange = fields.quantity === undefined ? 0 : fields.quantity - (previousQuantity ?? 0);
        /** The set's one movement, after the stock write, in this transaction. */
        const writeMovement = async () => {
          if (quantityChange === 0) return;
          await tx.stockMovement.create({
            data: {
              businessId,
              warehouseId,
              productId,
              type: 'ADJUSTMENT',
              quantityChange,
              reasonCode: record.reasonCode,
              referenceId: null,
              ...(record.reasonCode === 'SET'
                ? { createdBy: record.createdBy }
                : { note: `Excel import: ${record.label}${previousQuantity !== null ? ` (was ${previousQuantity})` : ' (new)'}` }),
            },
          });
        };

        if (existing) {
          const updated = await tx.inventoryStock.update({
            where: { id: existing.id },
            data: {
              quantity: fields.quantity ?? existing.quantity,
              reorderAt: fields.reorderAt ?? existing.reorderAt,
              costPerUnit: fields.costPerUnit ?? existing.costPerUnit,
              currency: fields.currency ?? existing.currency,
            },
            include: { product: true, warehouse: true },
          });
          await writeMovement();
          return updated;
        }

        const create = () =>
          tx.inventoryStock.create({
            data: {
              businessId,
              productId,
              warehouseId,
              quantity: fields.quantity ?? 0,
              reserved: 0,
              reorderAt: fields.reorderAt,
              costPerUnit: fields.costPerUnit,
              currency: fields.currency ?? 'TTD',
            },
            include: { product: true, warehouse: true },
          });
        const created = await createStockRowOrConflict({ productId, warehouseId }, create);
        await writeMovement();
        return created;
      }, STOCK_LOCK_TX_OPTIONS),
    );
  }

  async getInventory(businessId: string, warehouseId?: string) {
    const where: any = { businessId };
    if (warehouseId) where.warehouseId = warehouseId;

    const [inventory, lastMovements] = await Promise.all([
      this.host.prisma.client.inventoryStock.findMany({
        where,
        include: { product: true, warehouse: true },
        orderBy: { product: { name: 'asc' } },
      }),
      this.host.prisma.client.stockMovement.findMany({
        where: { businessId, ...(warehouseId ? { warehouseId } : {}) },
        orderBy: { createdAt: 'desc' },
        select: { productId: true, warehouseId: true, createdAt: true, type: true, quantityChange: true },
      }),
    ]);

    const lastMovementMap: Record<string, (typeof lastMovements)[0]> = {};
    for (const m of lastMovements) {
      const key = `${m.productId}|${m.warehouseId}`;
      if (!lastMovementMap[key]) lastMovementMap[key] = m;
    }

    return inventory.map(inv => ({
      ...inv,
      lastMovement: lastMovementMap[`${inv.productId}|${inv.warehouseId}`] ?? null,
    }));
  }

  async getInventorySummary(businessId: string) {
    const [inventory, warehouses, products] = await Promise.all([
      this.host.prisma.client.inventoryStock.findMany({
        // SEC-P77-1 / SEC-P77-2 (D-137): exclude planted cross-tenant stock rows,
        // soft-deleted products, and deactivated warehouses so foreign cost profiles
        // never leak and totalSKUs stays <= totalProducts.
        where: {
          businessId,
          product: { businessId, deletedAt: null },
          warehouse: { businessId, isActive: true },
        },
        include: { product: { include: { costProfile: true } }, warehouse: true },
      }),
      this.host.prisma.client.warehouse.findMany({ where: { businessId, isActive: true } }),
      this.host.prisma.client.product.findMany({ where: { businessId, deletedAt: null }, select: { id: true } }),
    ]);

    // SWP-INV-SKU-COUNT (BUG-107, V1-66, P77): Total SKUs counts distinct
    // products with stock rows, not total stock rows across warehouses.
    const totalSKUs = new Set(inventory.map((inv) => inv.productId)).size;
    const totalStockValue = inventory.reduce((sum, inv) => {
      const costPerUnit = inv.costPerUnit != null ? Number(inv.costPerUnit) : (inv.product?.costProfile?.landedCostEstimate != null ? Number(inv.product.costProfile.landedCostEstimate) : 0);
      return sum + (inv.quantity * costPerUnit);
    }, 0);
    const belowReorderCount = inventory.filter(inv => inv.reorderAt !== null && inv.quantity <= (inv.reorderAt ?? 0)).length;
    const outOfStockCount = inventory.filter(inv => inv.quantity <= 0).length;
    const inStockCount = inventory.filter(inv => inv.quantity > 0 && (inv.reorderAt === null || inv.quantity > (inv.reorderAt ?? 0))).length;
    const healthScore = inventory.length > 0 ? Math.round((inStockCount / inventory.length) * 100) : 100;

    const warehouseBreakdown = warehouses.map(wh => {
      const whInv = inventory.filter(inv => inv.warehouseId === wh.id);
      const totalUnits = whInv.reduce((s, i) => s + i.quantity, 0);
      const capacityUtil = wh.capacity ? Math.min(Math.round((totalUnits / wh.capacity) * 100), 100) : null;
      return { id: wh.id, name: wh.name, skuCount: whInv.length, totalUnits, capacity: wh.capacity, capacityUtilization: capacityUtil };
    });

    return {
      totalSKUs,
      totalStockValue,
      belowReorderCount,
      outOfStockCount,
      inStockCount,
      healthScore,
      warehouseBreakdown,
      totalProducts: products.length,
    };
  }

  async adjustInventory(businessId: string, data: { stockId: string; quantityChange: number; reasonCode: string; note?: string; userId?: string }) {
    const stock = await this.host.prisma.client.inventoryStock.findFirst({
      where: { id: data.stockId, businessId },
    });
    if (!stock) throw new NotFoundException('Inventory stock record not found');

    const newQuantity = stock.quantity + data.quantityChange;
    if (newQuantity < 0) throw new BadRequestException('Adjustment would result in negative stock quantity');

    const [updated] = await this.host.prisma.client.$transaction([
      this.host.prisma.client.inventoryStock.update({
        where: { id: stock.id },
        data: { quantity: newQuantity },
        include: { product: true, warehouse: true },
      }),
      this.host.prisma.client.stockMovement.create({
        data: {
          businessId,
          warehouseId: stock.warehouseId,
          productId: stock.productId,
          type: 'ADJUSTMENT',
          quantityChange: data.quantityChange,
          reasonCode: data.reasonCode,
          note: data.note,
          createdBy: data.userId,
          referenceId: stock.id,
        },
      }),
    ]);

    return updated;
  }

  /**
   * W10-Z4-ROUTE-FIX review (Z4RV-CR-1): one interactive transaction that
   * locks its two stock rows (the from row and the to row) first, at once, in
   * the global order (core/inventory/stock-lock-order.ts), then reads them and
   * writes them. It was a batch transaction writing the from row, then the to
   * row, out of that order: a fulfil cancel, a purchase order received or a
   * routing holding the to row and waiting for the from row deadlocked with it
   * (40P01), and the other side was rolled back. The from row is read under the
   * lock, so the quantity written counts every write committed before it (it
   * was read before the transaction and written back as read, less the
   * transfer).
   *
   * W10-Z5-TRANSFER-FIX (Z5SEC-1 / Z5-CR-1): `data` is the route's body as sent
   * (POST .../inventory/transfer, body: any, no DTO) or a KEY tool's arguments.
   * The rows are read by findFirst, which reads a missing (undefined) field as
   * no filter, and the lock skips a pair with a missing id: a body with no
   * fromWarehouseId read the to row as the from row (stock made from nothing),
   * one with no toWarehouseId took any warehouse and any row of the product,
   * one with no productId moved stock between rows of different products, none
   * of them locked, and each answered success. So the ids must be non-empty
   * strings and the quantity a positive whole number (400 otherwise), before
   * any transaction, and the from row and the to row must be two rows.
   *
   * W10-Z5-TRANSFER-FIX (Z5SEC-2): the product and both warehouses must be the
   * business's (core/inventory/stock-ownership.ts, the check the purchase
   * order receipt makes): a row whose business_id is this business's on
   * another business's product or warehouse (planted by the old cross-business
   * receipt) is not moved out of (404 'Source inventory not found'), and no row
   * of this business is made for another business's product. A to row it
   * would create where such a row holds the pair is a 409, not a 500.
   *
   * The refusals of a well-formed transfer keep their texts and their order:
   * the quantity, the same warehouse, the source (its product and warehouse,
   * then its row), the stock available, the destination warehouse.
   */
  async transferInventory(businessId: string, data: { productId: string; fromWarehouseId: string; toWarehouseId: string; quantity: number; note?: string; userId?: string }) {
    const quantity: unknown = data.quantity;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity)) {
      throw new BadRequestException('Transfer quantity must be a positive whole number');
    }
    if (quantity <= 0) throw new BadRequestException('Transfer quantity must be positive');
    const ids: Record<'productId' | 'fromWarehouseId' | 'toWarehouseId', unknown> = {
      productId: data.productId,
      fromWarehouseId: data.fromWarehouseId,
      toWarehouseId: data.toWarehouseId,
    };
    const malformed = Object.entries(ids).find(([, id]) => typeof id !== 'string' || id.length === 0);
    if (malformed) throw new BadRequestException(`Transfer ${malformed[0]} is required (a non-empty string)`);
    if (data.fromWarehouseId === data.toWarehouseId) throw new BadRequestException('Source and destination warehouses must be different');
    // W11-STOCK-ROW-RACE: the note is written into both movements as sent; one that is not text (the route's body is
    // any, and a KEY tool's arguments reach here unchecked) was a 500 (PrismaClientValidationError). Absent or null is
    // no note; a string is kept exactly as sent.
    const note: unknown = data.note;
    if (note !== undefined && note !== null && typeof note !== 'string') throw new BadRequestException('Transfer note must be text');

    const owned = await ownedProductsAndWarehouses(
      this.host.prisma.client,
      businessId,
      [data.productId],
      [data.fromWarehouseId, data.toWarehouseId],
    );
    if (!owned.products.has(data.productId) || !owned.warehouses.has(data.fromWarehouseId)) {
      throw new NotFoundException('Source inventory not found');
    }

    const refId = `TRF-${Date.now()}`;

    // W11-STOCK-ROW-RACE (D-137): a to row created meanwhile by another writer of the business (a transfer into the same
    // new pair, a purchase order received) runs the transaction once more, which then adds to that row; a to row of
    // another business_id (a planted row) keeps the 409 (retryOnOwnStockRowRace, core/inventory/stock-ownership.ts).
    const transferOnce = () => this.host.prisma.client.$transaction(async (tx) => {
      await lockStockRowPairsInOrder(tx, businessId, [
        { productId: data.productId, warehouseId: data.fromWarehouseId },
        { productId: data.productId, warehouseId: data.toWarehouseId },
      ]);

      const fromStock = await tx.inventoryStock.findFirst({
        where: { businessId, productId: data.productId, warehouseId: data.fromWarehouseId },
      });
      if (!fromStock) throw new NotFoundException('Source inventory not found');

      const available = fromStock.quantity - fromStock.reserved;
      if (available < data.quantity) throw new BadRequestException(`Insufficient available stock. Available: ${available}`);

      // Z5SEC-2: the business's own warehouse (read above, by its id: a missing one is not the business's either).
      if (!owned.warehouses.has(data.toWarehouseId)) throw new NotFoundException('Destination warehouse not found');

      const toStock = await tx.inventoryStock.findFirst({
        where: { businessId, productId: data.productId, warehouseId: data.toWarehouseId },
      });
      // Z5SEC-1: two rows, or the from row would be written twice (less, then more) and stock made from nothing.
      if (toStock && toStock.id === fromStock.id) {
        throw new BadRequestException('Source and destination warehouses must be different');
      }

      await tx.inventoryStock.update({
        where: { id: fromStock.id },
        data: { quantity: fromStock.quantity - data.quantity },
      });
      if (toStock) {
        await tx.inventoryStock.update({
          where: { id: toStock.id },
          data: { quantity: toStock.quantity + data.quantity },
        });
      } else {
        // Z5SEC-2: a row of another business_id holding this (product, warehouse) is a 409, not a 500 (P2002).
        await createStockRowOrConflict({ productId: data.productId, warehouseId: data.toWarehouseId }, () =>
          tx.inventoryStock.create({
            data: {
              businessId,
              productId: data.productId,
              warehouseId: data.toWarehouseId,
              quantity: data.quantity,
              reserved: 0,
              currency: fromStock.currency,
              costPerUnit: fromStock.costPerUnit,
              reorderAt: fromStock.reorderAt,
            },
          }),
        );
      }
      await tx.stockMovement.create({
        data: { businessId, warehouseId: data.fromWarehouseId, productId: data.productId, type: 'TRANSFER_OUT', quantityChange: -data.quantity, reasonCode: 'TRANSFER', note, createdBy: data.userId, referenceId: refId },
      });
      await tx.stockMovement.create({
        data: { businessId, warehouseId: data.toWarehouseId, productId: data.productId, type: 'TRANSFER_IN', quantityChange: data.quantity, reasonCode: 'TRANSFER', note, createdBy: data.userId, referenceId: refId },
      });
    }, STOCK_LOCK_TX_OPTIONS);
    await retryOnOwnStockRowRace(this.host.prisma.client, businessId, transferOnce);

    return { success: true, transferRef: refId };
  }

  async exportInventoryExcel(businessId: string): Promise<Buffer> {
    const inventory = await this.host.prisma.client.inventoryStock.findMany({
      where: { businessId },
      include: { product: { include: { costProfile: true } }, warehouse: true },
      orderBy: { product: { name: 'asc' } },
    });

    const rows = inventory.map(inv => ({
      SKU: inv.product?.sku || '',
      'Product Name': inv.product?.name || '',
      Warehouse: inv.warehouse?.name || '',
      'Quantity On Hand': inv.quantity,
      Reserved: inv.reserved,
      Available: inv.quantity - inv.reserved,
      'Reorder Level': inv.reorderAt ?? '',
      'Cost Per Unit': inv.costPerUnit != null ? Number(inv.costPerUnit) : (inv.product?.costProfile?.landedCostEstimate != null ? Number(inv.product.costProfile.landedCostEstimate) : ''),
      Currency: inv.currency,
      Status: inv.quantity <= 0 ? 'Out of Stock' : (inv.reorderAt && inv.quantity <= inv.reorderAt ? 'Low Stock' : 'In Stock'),
    }));

    const wb = new ExcelJS.Workbook();
    const inventoryHeaders = [
      'SKU', 'Product Name', 'Warehouse', 'Quantity On Hand', 'Reserved',
      'Available', 'Reorder Level', 'Cost Per Unit', 'Currency', 'Status',
    ];
    const ws = wb.addWorksheet('Inventory');
    ws.columns = inventoryHeaders.map(header => ({ header, key: header }));
    for (const row of rows) {
      ws.addRow(row);
    }

    const summaryRows = [
      { Metric: 'Total SKUs', Value: inventory.length },
      { Metric: 'Out of Stock', Value: inventory.filter(i => i.quantity <= 0).length },
      { Metric: 'Low Stock', Value: inventory.filter(i => i.reorderAt && i.quantity <= i.reorderAt && i.quantity > 0).length },
      { Metric: 'Report Date', Value: new Date().toISOString().split('T')[0] },
    ];
    const summaryWs = wb.addWorksheet('Summary');
    summaryWs.columns = [
      { header: 'Metric', key: 'Metric' },
      { header: 'Value', key: 'Value' },
    ];
    for (const row of summaryRows) {
      summaryWs.addRow(row);
    }

    const arrayBuffer = await wb.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer as ArrayBuffer);
  }

  async importInventoryExcel(businessId: string, buffer: Buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.worksheets[0];
    const rows: any[] = sheet ? this.host.sheetToObjects(sheet) : [];

    const warehouses = await this.host.prisma.client.warehouse.findMany({ where: { businessId, isActive: true } });
    const products = await this.host.prisma.client.product.findMany({ where: { businessId, deletedAt: null }, select: { id: true, name: true, sku: true } });

    const whByName = Object.fromEntries(warehouses.map(w => [w.name.toLowerCase(), w]));
    const prodBySku = Object.fromEntries(products.filter(p => p.sku).map(p => [p.sku!.toLowerCase(), p]));
    const prodByName = Object.fromEntries(products.map(p => [p.name.toLowerCase(), p]));

    const results = { imported: 0, skipped: 0, errors: [] as string[] };

    for (const row of rows) {
      /** The row as the sheet names it (its SKU, else its product name), for an error raised while it is set. */
      let rowLabel = '';
      try {
        const sku = String(row['SKU'] || row['sku'] || '').trim();
        const productName = String(row['Product Name'] || row['product_name'] || row['name'] || '').trim();
        rowLabel = sku || productName;
        const warehouseName = String(row['Warehouse'] || row['warehouse'] || '').trim();
        const qty = parseInt(row['Quantity On Hand'] ?? row['quantity'] ?? row['qty'] ?? 0, 10);
        const reorderLevel = row['Reorder Level'] !== null ? parseInt(row['Reorder Level'] ?? row['reorder_level'] ?? '', 10) : undefined;
        const costPerUnit = row['Cost Per Unit'] !== null ? parseFloat(row['Cost Per Unit'] ?? row['cost_per_unit'] ?? '') : undefined;

        if (isNaN(qty) || qty < 0) { results.errors.push(`Row skipped: invalid quantity (must be a non-negative integer)`); results.skipped++; continue; }

        const product = (sku && prodBySku[sku.toLowerCase()]) || (productName && prodByName[productName.toLowerCase()]);
        if (!product) { results.errors.push(`Product not found: ${sku || productName}`); results.skipped++; continue; }

        const warehouse = warehouseName ? whByName[warehouseName.toLowerCase()] : warehouses[0];
        if (!warehouse) { results.errors.push(`Warehouse not found: ${warehouseName}`); results.skipped++; continue; }

        // W11-INV-UPSERT-SCOPE: the business's own row of the pair (a row of another record holding it is not this
        // business's stock; the set then answers 409, recorded as this row's error).
        // W11-INV-SET-MOVEMENT (D-139): the row's single EXCEL_IMPORT movement is written by the set itself, in its
        // transaction, from the quantity read under the row's lock (it was written after the set, outside it, from a
        // quantity read before it); no SET movement beside it. The sheet's Reserved column is not read, and a
        // quantity below the row's reserved quantity is refused, recorded as this row's error.
        await this.host.setInventoryStock(
          businessId,
          {
            productId: product.id,
            warehouseId: warehouse.id,
            quantity: qty,
            reorderAt: isNaN(reorderLevel as number) ? undefined : reorderLevel,
            costPerUnit: isNaN(costPerUnit as number) ? undefined : costPerUnit,
          },
          { reasonCode: 'EXCEL_IMPORT', label: sku || productName },
        );

        results.imported++;
      } catch (err: any) {
        // W11-INV-SET-MOVEMENT (acceptance B-1): the error names the row, so a skipped row can be found in a long sheet.
        results.errors.push(rowLabel ? `${rowLabel}: ${err.message}` : err.message);
        results.skipped++;
      }
    }

    return results;
  }

  sheetToObjects(sheet: ExcelJS.Worksheet): Array<Record<string, unknown>> {
    const headers: string[] = [];
    const headerRow = sheet.getRow(1);
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const value = this.host.cellValueToPrimitive(cell.value);
      headers[colNumber - 1] = value === null || value === undefined ? '' : String(value);
    });

    const rows: Array<Record<string, unknown>> = [];
    const lastRow = sheet.actualRowCount > 0 ? sheet.rowCount : 0;
    for (let rowNumber = 2; rowNumber <= lastRow; rowNumber++) {
      const row = sheet.getRow(rowNumber);
      const record: Record<string, unknown> = {};
      let hasValue = false;
      for (let col = 0; col < headers.length; col++) {
        const header = headers[col];
        if (!header) continue;
        const value = this.host.cellValueToPrimitive(row.getCell(col + 1).value);
        record[header] = value;
        if (value !== null && value !== '') hasValue = true;
      }
      if (hasValue) rows.push(record);
    }
    return rows;
  }
}
