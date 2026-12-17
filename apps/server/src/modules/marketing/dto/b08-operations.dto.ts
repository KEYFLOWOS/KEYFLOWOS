import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { WorkspaceComplianceMode } from '@keyflow/shared';
import type { ShortVideoAspect } from '../short-video-render-bridge';

export class FetchGbpReviewsDto {
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  accessToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  @Matches(/^accounts\/[A-Za-z0-9_-]{1,64}$/)
  accountResource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  @Matches(/^locations\/[A-Za-z0-9_-]{1,64}$/)
  locationResource?: string;
}

export class GbpReviewItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  reviewId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  reviewerName!: string;

  @IsNumber()
  @Min(1)
  @Max(5)
  starRating!: number;

  @IsString()
  @MaxLength(5000)
  comment!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  createTime!: string;

  @IsBoolean()
  hasReply!: boolean;
}

export class DraftGbpReplyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  businessName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  contactChannelHint!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => GbpReviewItemDto)
  review!: GbpReviewItemDto;

  @IsOptional()
  @IsIn(['STANDARD', 'NON_PHI_PRACTICE'])
  complianceMode?: WorkspaceComplianceMode;
}

export class PlanShortVideoRenderDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  assetId!: string;

  @IsIn(['9:16', '1:1', '16:9'])
  aspectRatio!: ShortVideoAspect;

  @IsNumber()
  @Min(1)
  @Max(300)
  durationSec!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  headlineOverlay!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  sourceMediaUrl!: string;

  @IsOptional()
  @IsIn(['STANDARD', 'NON_PHI_PRACTICE'])
  complianceMode?: WorkspaceComplianceMode;
}

export class MarketObservationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  observationId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  competitorName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  offeringName!: string;

  @IsNumber()
  @Min(0)
  observedPriceCents!: number;

  @IsNumber()
  @Min(0)
  ourPriceCents!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(5)
  averageRating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  observedGapTag?: string;
}

export class RunResearchSurveillanceDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MarketObservationDto)
  observations!: MarketObservationDto[];
}
