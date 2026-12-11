import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class GenomeRecommendationReasonDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class GenomeLearningWindowDto {
  @IsNumber()
  windowDays!: number;
}
