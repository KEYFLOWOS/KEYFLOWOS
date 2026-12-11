import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePaymentLinkDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  customerEmail?: string;
}

export class RefundChargeDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  chargeId?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
