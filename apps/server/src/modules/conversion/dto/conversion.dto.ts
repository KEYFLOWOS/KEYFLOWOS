import { IsArray, IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export const LEAD_MAGNET_TYPES = ['pdf', 'video', 'guide', 'checklist'] as const;
export type LeadMagnetContentType = (typeof LEAD_MAGNET_TYPES)[number];

export const BILLING_INTERVALS = ['week', 'month', 'year'] as const;
export type BillingIntervalKind = (typeof BILLING_INTERVALS)[number];

export const CANCELLATION_POLICIES = ['anytime', 'end_of_period', 'minimum_term'] as const;
export type CancellationPolicyKind = (typeof CANCELLATION_POLICIES)[number];

export class SetProductUpsellsDto {
  @IsArray()
  @IsString({ each: true })
  upsellIds!: string[];
}

export class SetCommissionRateDto {
  @IsNumber()
  rate!: number;
}

export class AssignSalesRepDto {
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(128)
  salesRepId!: string | null;
}

export class CreateLeadMagnetDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  contentUrl?: string;

  @IsIn(LEAD_MAGNET_TYPES)
  contentType!: LeadMagnetContentType;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sequenceId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  publicSlug!: string;
}

export class ClaimLeadMagnetDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string;
}

export class UpsertMerchantSubscriptionConfigDto {
  @IsBoolean()
  enabled!: boolean;

  @IsIn(BILLING_INTERVALS)
  billingInterval!: BillingIntervalKind;

  @IsNumber()
  intervalCount!: number;

  @IsNumber()
  trialDays!: number;

  @IsNumber()
  setupFee!: number;

  @IsIn(CANCELLATION_POLICIES)
  cancellationPolicy!: CancellationPolicyKind;
}
