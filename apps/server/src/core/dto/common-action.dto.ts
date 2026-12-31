import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class RecomputeRelationshipHealthDto {
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class BankAutoMatchWindowDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  since?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  until?: string;
}

export class RegeneratePresenceInsightsDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}
