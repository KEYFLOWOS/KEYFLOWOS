import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const DRIVE_SHARE_TYPES = ['user', 'group', 'domain', 'anyone'] as const;
export const DRIVE_SHARE_ROLES = ['reader', 'commenter', 'writer', 'owner'] as const;
export const DRIVE_GENERATED_FORMATS = ['binary', 'html'] as const;

export class RenameDriveFileDto {
  @IsString()
  @MaxLength(500)
  name!: string;
}

export class MoveDriveFileDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  addParents?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  removeParents?: string[];
}

export class ShareDriveFileDto {
  @IsIn(DRIVE_SHARE_TYPES)
  type!: (typeof DRIVE_SHARE_TYPES)[number];

  @IsIn(DRIVE_SHARE_ROLES)
  role!: (typeof DRIVE_SHARE_ROLES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(320)
  emailAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;

  @IsOptional()
  @IsBoolean()
  sendNotification?: boolean;
}

export class CreateGoogleDocOrSheetDto {
  @IsString()
  @MaxLength(500)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  parentId?: string;
}

export class CreateDriveFolderDto {
  @IsString()
  @MaxLength(500)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  parentId?: string;
}

export class UpdateDriveHtmlDto {
  @IsString()
  html!: string;
}

export class ExportStructuredDocumentDto {
  @IsString()
  @MaxLength(500)
  title!: string;

  @IsArray()
  sections!: Array<{ sectionName: string; content: string; contentFormat?: string }>;

  @IsString()
  @MaxLength(128)
  documentType!: string;

  @IsString()
  @MaxLength(128)
  category!: string;

  @IsNumber()
  version!: number;
}

export class OptionalDriveTitleDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;
}

export class ImportGoogleSheetDto {
  @IsString()
  @MaxLength(256)
  sheetId!: string;

  @IsString()
  @MaxLength(256)
  sheetName!: string;
}

export class ExportSheetRowsDto {
  @IsArray()
  rows!: Record<string, string>[];
}

export class SaveGeneratedDriveDocumentDto {
  @IsString()
  @MaxLength(128)
  entityType!: string;

  @IsString()
  @MaxLength(128)
  entityId!: string;

  @IsString()
  @MaxLength(500)
  fileName!: string;

  @IsString()
  @MaxLength(128)
  mimeType!: string;

  @IsString()
  contentBase64!: string;

  @IsIn(DRIVE_GENERATED_FORMATS)
  contentFormat!: (typeof DRIVE_GENERATED_FORMATS)[number];
}

export class ExportPdfDocumentDto {
  @IsString()
  @MaxLength(500)
  title!: string;

  @IsArray()
  sections!: Array<{ sectionName: string; content: string }>;

  @IsString()
  @MaxLength(128)
  documentType!: string;

  @IsString()
  @MaxLength(128)
  category!: string;

  @IsNumber()
  version!: number;
}
