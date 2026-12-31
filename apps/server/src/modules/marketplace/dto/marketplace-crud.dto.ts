import {
  Allow,
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateMarketplaceListingDto {
  @IsString()
  @MaxLength(128)
  productId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  marketReach?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  fulfillmentStrategy?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositPercent?: number;

  @IsOptional()
  @Allow()
  pricingOverrides?: unknown;

  @IsOptional()
  @IsBoolean()
  shippingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  digitalDelivery?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hsCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  originCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  weightUnit?: string;

  @IsOptional()
  @Allow()
  dimensions?: unknown;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minOrderQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxOrderQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  leadTimeDays?: number;
}

export class UpdateMarketplaceListingDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  marketReach?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  fulfillmentStrategy?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositPercent?: number;

  @IsOptional()
  @Allow()
  pricingOverrides?: unknown;

  @IsOptional()
  @IsBoolean()
  shippingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  digitalDelivery?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hsCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  originCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  weightUnit?: string;

  @IsOptional()
  @Allow()
  dimensions?: unknown;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minOrderQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxOrderQty?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  leadTimeDays?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateShippingZoneDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  baseFee?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  perKgRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  freeAbove?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @Allow()
  estimatedDays?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  carrier?: string;
}

export class UpdateShippingZoneDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  baseFee?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  perKgRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  freeAbove?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @Allow()
  estimatedDays?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  carrier?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateWarehouseDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  type?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  capacity?: number;
}

export class UpdateWarehouseDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  type?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  capacity?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Whitelists only accepted Marketplace order creation fields under the global
 * `ValidationPipe({ whitelist: true })` so callers cannot mass-assign server-owned
 * fields (`businessId`, `status`, `paymentStatus`, `subtotal`, `total`, `orderNumber`),
 * while preserving `MarketplaceService.createOrder`'s exact domain validation messages.
 */
export class CreateMarketplaceOrderDto {
  @IsOptional()
  @Allow()
  items?: unknown[];

  @IsOptional()
  @Allow()
  paymentOnCreation?: unknown;

  @IsOptional()
  @Allow()
  paymentMethod?: unknown;

  @IsOptional()
  @Allow()
  type?: unknown;

  @IsOptional()
  @Allow()
  customerName?: unknown;

  @IsOptional()
  @Allow()
  customerEmail?: unknown;

  @IsOptional()
  @Allow()
  customerPhone?: unknown;

  @IsOptional()
  @Allow()
  customerCountry?: unknown;

  @IsOptional()
  @Allow()
  shippingAddress?: unknown;

  @IsOptional()
  @Allow()
  billingAddress?: unknown;

  @IsOptional()
  @Allow()
  shippingFee?: unknown;

  @IsOptional()
  @Allow()
  taxAmount?: unknown;

  @IsOptional()
  @Allow()
  dutyAmount?: unknown;

  @IsOptional()
  @Allow()
  discountAmount?: unknown;

  @IsOptional()
  @Allow()
  currency?: unknown;

  @IsOptional()
  @Allow()
  notes?: unknown;
}

/**
 * Whitelists only accepted order-status update fields under `ValidationPipe({ whitelist: true })`
 * while preserving `W11-ORDER-PAID-VALUES` and `G6PUB-R3-STORE-ORDER-DOORS` error messages.
 */
export class UpdateMarketplaceOrderStatusDto {
  @IsOptional()
  @Allow()
  status?: unknown;

  @IsOptional()
  @Allow()
  paymentStatus?: unknown;

  @IsOptional()
  @Allow()
  paymentMethod?: unknown;

  @IsOptional()
  @Allow()
  paymentRef?: unknown;

  @IsOptional()
  @Allow()
  customerName?: unknown;

  @IsOptional()
  @Allow()
  customerEmail?: unknown;

  @IsOptional()
  @Allow()
  customerPhone?: unknown;

  @IsOptional()
  @Allow()
  trackingNumber?: unknown;

  @IsOptional()
  @Allow()
  carrier?: unknown;

  @IsOptional()
  @Allow()
  notes?: unknown;
}

export class CreateShipmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  orderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  carrier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  originCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  destinationCountry?: string;

  @IsOptional()
  @Allow()
  destinationAddress?: unknown;

  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  weightUnit?: string;

  @IsOptional()
  @Allow()
  dimensions?: unknown;

  @IsOptional()
  @IsNumber()
  @Min(0)
  shippingCost?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  estimatedDelivery?: string;
}

export class UpdateShipmentDto extends CreateShipmentDto {}

export class CreateCustomsDeclarationDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  declarationType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  hsCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  goodsDescription?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  originCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  destinationCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declaredValue?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  dutyRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  dutyAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  vatAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalCharges?: number;

  @IsOptional()
  @Allow()
  documents?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateCustomsDeclarationDto extends CreateCustomsDeclarationDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;
}

export class CreatePreOrderDto {
  @IsString()
  @MaxLength(128)
  productId!: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  customerPhone?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdatePreOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  customerPhone?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedDate?: string;
}

export class CreatePurchaseOrderDto {
  @IsOptional()
  @IsArray()
  items?: unknown[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  shippingCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierCountry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedDelivery?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdatePurchaseOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supplierEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  supplierCountry?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  shippingCost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expectedDelivery?: string;
}

export class UpdateFulfillmentRouteDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  shipmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class AdjustInventoryDto {
  @IsOptional()
  @Allow()
  stockId?: unknown;

  @IsOptional()
  @Allow()
  quantityChange?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  reasonCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class TransferInventoryDto {
  @IsOptional()
  @Allow()
  productId?: unknown;

  @IsOptional()
  @Allow()
  fromWarehouseId?: unknown;

  @IsOptional()
  @Allow()
  toWarehouseId?: unknown;

  @IsOptional()
  @Allow()
  quantity?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
