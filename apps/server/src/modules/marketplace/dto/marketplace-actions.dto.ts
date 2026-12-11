import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const PURCHASE_ORDER_ADVANCE_STATUSES = [
  'SUBMITTED',
  'ACKNOWLEDGED',
  'SHIPPED',
  'RECEIVED',
] as const;

export type PurchaseOrderAdvanceStatus = (typeof PURCHASE_ORDER_ADVANCE_STATUSES)[number];

export class FulfillMarketplaceOrderDto {
  @IsString()
  @MaxLength(64)
  action!: string;

  [key: string]: any;
}

export class AdvancePurchaseOrderStatusDto {
  @IsIn(PURCHASE_ORDER_ADVANCE_STATUSES)
  status!: PurchaseOrderAdvanceStatus;
}

export class CreateBundleOrderProjectDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;
}
