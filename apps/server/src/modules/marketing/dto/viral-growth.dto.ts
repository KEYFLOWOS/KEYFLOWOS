import {
  IsIn,
  IsNumber,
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
  type CtaMechanism,
  type DurationBucket,
  type HookArchetype,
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
