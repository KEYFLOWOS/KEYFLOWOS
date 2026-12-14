import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CONTENT_FORMATS,
  CONTENT_PILLARS,
  CTA_MECHANISMS,
  DURATION_BUCKETS,
  HOOK_ARCHETYPES,
  type ContentFormat,
  type ContentPillar,
  type CreativeDna,
  type CtaMechanism,
  type DurationBucket,
  type HealthcareConsentProof,
  type HookArchetype,
  type TrendSignalInput,
} from '@keyflow/shared';

export class AttachCreativeDnaDto {
  @IsIn([...HOOK_ARCHETYPES])
  hookArchetype!: HookArchetype;

  @IsIn([...CONTENT_FORMATS])
  format!: ContentFormat;

  @IsIn([...DURATION_BUCKETS])
  durationBucket!: DurationBucket;

  @IsIn([...CTA_MECHANISMS])
  ctaMechanism!: CtaMechanism;

  @IsIn([...CONTENT_PILLARS])
  pillar!: ContentPillar;

  @IsString()
  @MaxLength(120)
  topicCluster!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  offerType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  triggerKeyword?: string;
}

export class SelectBanditArmDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  seed?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(0.5)
  explorationRate?: number;
}

export class EvaluateExternalTrendsDto {
  @IsOptional()
  @IsArray()
  externalSignals?: TrendSignalInput[];
}

export class VerifyMarketingEnvelopeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  content!: string;

  @IsOptional()
  @IsArray()
  mentionedPricesTtd?: number[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  requestedSpendTtd?: number;

  @IsOptional()
  @IsObject()
  healthcareMarketingConsent?: HealthcareConsentProof | null;
}

export class UpsertTriggerRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  ruleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  postId?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  keyword!: string;

  @IsOptional()
  @IsArray()
  publicReplies?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  dmMessageTemplate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  whatsappNumber?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  checkoutOrBookingUrl!: string;

  @IsOptional()
  @IsObject()
  dna?: CreativeDna | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
