import {
  Allow,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const PROMO_CODE_TYPES = ['PERCENT', 'FIXED', 'FREE_SHIPPING'] as const;

export class SiteAnalyticsDayDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  day?: string;
}

export class SiteTrackEventDto {
  @IsString()
  @MaxLength(128)
  type!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  itemId?: string;
}

export class SiteCheckoutDto {
  @IsArray()
  items!: { productId: string; quantity: number }[];

  @IsObject()
  customer!: { name: string; email?: string; phone?: string; country?: string };

  @IsOptional()
  @IsString()
  @MaxLength(128)
  promoCode?: string;

  @IsOptional()
  @IsObject()
  shipping?: { zoneId?: string; address?: Record<string, any> };

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  returnUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  visitorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  referralCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  idempotencyKey?: string;
}

export class ValidatePromoCodeDto {
  @IsString()
  @MaxLength(128)
  code!: string;

  @IsArray()
  items!: { productId: string; quantity: number }[];
}

export class UpdateStoreOrderStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @Allow()
  paymentStatus?: unknown;

  @IsOptional()
  @Allow()
  paymentMethod?: unknown;

  @IsOptional()
  @Allow()
  paymentRef?: unknown;
}

export class CreatePromoCodeDto {
  @IsString()
  @MaxLength(128)
  code!: string;

  @IsIn(PROMO_CODE_TYPES)
  type!: (typeof PROMO_CODE_TYPES)[number];

  @IsNumber()
  value!: number;

  @IsOptional()
  @IsNumber()
  minOrderValue?: number;

  @IsOptional()
  @IsNumber()
  maxUses?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  validFrom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  validTo?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class SubmitProductReviewDto {
  @IsString()
  @MaxLength(128)
  productId!: string;

  @IsString()
  @MaxLength(200)
  customerName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  customerEmail?: string;

  @IsNumber()
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  reviewText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  orderReference?: string;
}

export class UpdateProductReviewModerationDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  sellerResponse?: string;
}

export class SubmitSiteIntakeDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsString()
  @MaxLength(320)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string;

  @IsString()
  @MaxLength(128)
  category!: string;

  @IsString()
  @MaxLength(10000)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  budget?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  urgency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  visitorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  referralCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  _hp?: string;

  @IsOptional()
  @IsNumber()
  _t?: number;
}

export class UpdateIntakeStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export class SubmitQualificationAnswersDto {
  @IsArray()
  answers!: { questionId: string; answer: string; tags?: string[] }[];
}

export class StartStorefrontCheckoutActionDto {
  @IsString()
  @MaxLength(128)
  productId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  executionModel?: string;

  @IsOptional()
  @IsObject()
  customer?: { name?: string; email?: string; visitorId?: string; referralCode?: string };
}

export class SiteCustomerEmailDto {
  @IsString()
  @MaxLength(320)
  email!: string;
}

export class SiteConsentDto {
  @IsBoolean()
  consent!: boolean;
}

export class ConnectCustomDomainDto {
  @IsOptional()
  @IsString()
  @MaxLength(253)
  domain?: string;
}

export class ImportExternalWebsiteDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @IsBoolean()
  persist?: boolean;
}
