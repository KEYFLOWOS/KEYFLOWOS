import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const GROWTH_INSIGHT_STATUSES = ['acknowledged', 'dismissed', 'applied'] as const;
export type GrowthInsightStatus = (typeof GROWTH_INSIGHT_STATUSES)[number];

export class RecomputeAttributionDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodStart?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  periodEnd?: string;
}

export class UpdateGrowthInsightStatusDto {
  @IsOptional()
  @IsIn(GROWTH_INSIGHT_STATUSES)
  status?: GrowthInsightStatus;
}
