import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export const PAYABLE_TYPES = ['invoice', 'storefront_order', 'event_ticket', 'mass_comm'] as const;
export type PayableTypeKind = (typeof PAYABLE_TYPES)[number];

export class CreateCheckoutByTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  gateway!: string;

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

  /**
   * Non-empty bounded gateway string (e.g. stripe, paypal, wipay, cash, manual)
   * so PaymentsService runs its legacy store gate and offline-gateway 400 checks
   * (V33-28 / SGSD-05).
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  gateway!: string;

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
