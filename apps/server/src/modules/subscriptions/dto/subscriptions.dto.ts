import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpgradeSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  plan!: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  currency?: string;
}

export class ActivateSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  plan!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  currency!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  gateway!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  gatewaySubId?: string;
}

export class CheckoutSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  plan!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  currency!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  gateway!: string;
}

export class ManualPaymentSubscriptionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  plan!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  currency!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  method!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
