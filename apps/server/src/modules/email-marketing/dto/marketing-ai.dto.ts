import { IsArray, IsOptional, IsString, MaxLength } from 'class-validator';

export class MarketingAiQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  query?: string;
}

export class MarketingAiStrategyDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  industry?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  monthlyRevenue?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  targetAudience?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  currentChannels?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  budget?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  goals?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  competitiveLandscape?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  businessStage?: string;
}
