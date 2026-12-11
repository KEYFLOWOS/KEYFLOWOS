import { IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export const DRIVE_IMPORT_CONTENT_FORMATS = ['HTML', 'PLAIN'] as const;

export class GenerateDocumentDto {
  @IsString()
  @MaxLength(128)
  documentTypeSlug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsObject()
  contextInputs?: Record<string, string>;

  @IsOptional()
  @IsObject()
  toneSettings?: { style?: string; riskAppetite?: string; length?: string; formality?: string };
}

export class RefineDocumentSectionDto {
  @IsString()
  @MaxLength(5000)
  instruction!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sectionKey?: string;
}

export class UpdateDocumentContentDto {
  @IsString()
  content!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  changedBy?: string;
}

export class LinkDocumentDriveFileDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  driveFileId!: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  driveFileName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  driveFileMimeType?: string | null;
}

export class ImportDocumentFromDriveDto {
  @IsString()
  @MaxLength(256)
  driveFileId!: string;

  @IsString()
  @MaxLength(500)
  driveFileName!: string;

  @IsString()
  @MaxLength(128)
  driveFileMimeType!: string;

  @IsString()
  content!: string;

  @IsOptional()
  @IsIn(DRIVE_IMPORT_CONTENT_FORMATS)
  contentFormat?: (typeof DRIVE_IMPORT_CONTENT_FORMATS)[number];
}

export class UpdateDocumentStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;
}

export class DetectDocumentImpactDto {
  @IsArray()
  @IsString({ each: true })
  changedFields!: string[];
}

export class UpdateDocumentReviewResolutionDto {
  @IsString()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  resolvedBy?: string;
}

export class UpsertDocumentPolicyRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  id?: string;

  @IsString()
  @MaxLength(128)
  category!: string;

  @IsString()
  @MaxLength(5000)
  rule!: string;
}
