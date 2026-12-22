import { IsArray, IsBoolean, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import type { ReplaceableAppCategoryId } from '@keyflow/shared';

export class AppGraduationEntryDto {
  @IsString()
  @IsNotEmpty()
  categoryId: ReplaceableAppCategoryId;

  @IsString()
  @IsNotEmpty()
  legacyAppName: string;

  @IsInt()
  @Min(0)
  ingestedRecordCount: number;

  @IsInt()
  @Min(0)
  matchedRecordCount: number;

  @IsInt()
  @Min(0)
  openConflictCount: number;

  @IsInt()
  @Min(0)
  daysShadowing: number;

  @IsBoolean()
  archiveSnapshotVerified: boolean;

  @IsString()
  @IsOptional()
  archiveChecksumSha256?: string | null;

  @IsInt()
  @Min(0)
  @IsOptional()
  reportedMonthlyCents?: number | null;

  @IsBoolean()
  @IsOptional()
  alreadyGraduated?: boolean;
}

export class EvaluateGraduationDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AppGraduationEntryDto)
  apps: AppGraduationEntryDto[];
}

export class DecommissionAppDto extends AppGraduationEntryDto {}

export class WebhookMapPreviewDto {
  @IsObject()
  template: Record<string, unknown>;

  @IsObject()
  payload: Record<string, unknown>;
}
