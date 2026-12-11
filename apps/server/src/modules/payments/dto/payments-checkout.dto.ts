import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export const PAYMENT_GATEWAYS = ['stripe', 'paypal', 'wipay'] as const;
export type PaymentGatewayKind = (typeof PAYMENT_GATEWAYS)[number];

export const PAYABLE_TYPES = ['invoice', 'storefront_order', 'event_ticket', 'mass_comm'] as const;
export type PayableTypeKind = (typeof PAYABLE_TYPES)[number];

export class CreateCheckoutByTokenDto {
  @IsIn(PAYMENT_GATEWAYS)
  gateway!: PaymentGatewayKind;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  returnUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  successUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cancelUrl?: string;
}

export class CreateGenericCheckoutDto {
  @IsIn(PAYABLE_TYPES)
  payableType!: PayableTypeKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  payableId!: string;

  @IsIn(PAYMENT_GATEWAYS)
  gateway!: PaymentGatewayKind;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  returnUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  successUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cancelUrl?: string;
}
