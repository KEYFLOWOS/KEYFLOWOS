import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class SnoozeRecommendationDto {
  @IsOptional()
  @IsNumber()
  days?: number;
}

export class GenerateMomentumDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsNumber()
  momentumScore?: number;
}
