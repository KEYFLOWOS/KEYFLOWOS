import { Type } from 'class-transformer';
import { Allow, ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, ValidateNested } from 'class-validator';

/**
 * ATLAS-E5 (CAP-LOT-EXPIRY-UOM) bodies. The global ValidationPipe (whitelist) keeps only the
 * properties named here, and array elements are typed (ValidateNested + @Type) so unknown keys
 * inside them are stripped too. Values are marked @Allow and checked by InventoryLotsService,
 * which answers each refusal with a code and a server field name and never the value sent
 * (AC-11).
 */

export class UpdateInventoryLotStatusDto {
  /** QUARANTINED | AVAILABLE | RECALLED */
  @Allow()
  status!: unknown;

  @IsOptional()
  @Allow()
  note?: unknown;
}

export class WriteOffInventoryLotDto {
  @Allow()
  quantity!: unknown;

  @Allow()
  unitCode!: unknown;

  /** EXPIRED_WRITE_OFF | DAMAGE | RECALL_RETURN */
  @Allow()
  reasonCode!: unknown;

  @IsOptional()
  @Allow()
  note?: unknown;
}

export class PreviewLotAllocationDto {
  @Allow()
  productId!: unknown;

  @IsOptional()
  @Allow()
  warehouseId?: unknown;

  @Allow()
  quantity!: unknown;

  @Allow()
  unitCode!: unknown;
}

export class ProductUnitInputDto {
  @Allow()
  code!: unknown;

  @Allow()
  label!: unknown;

  @Allow()
  baseMultiple!: unknown;

  @IsOptional()
  @Allow()
  isPurchaseUnit?: unknown;

  @IsOptional()
  @Allow()
  isSaleUnit?: unknown;
}

export class SetProductUnitsDto {
  @Allow()
  baseUnitCode!: unknown;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ProductUnitInputDto)
  units!: ProductUnitInputDto[];

  @IsOptional()
  @Allow()
  lotTracked?: unknown;

  @IsOptional()
  @Allow()
  expiryTracked?: unknown;

  @IsOptional()
  @Allow()
  expiryWarningDays?: unknown;

  @IsOptional()
  @Allow()
  expiryCriticalDays?: unknown;
}
