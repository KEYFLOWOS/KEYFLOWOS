import { IsBoolean, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class AddSeoKeywordDto {
  @IsString()
  @MaxLength(300)
  keyword!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  pageId?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateSeoBriefStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  approvedBy?: string;
}

export class GenerateSeoBriefDto {
  @IsString()
  @MaxLength(300)
  targetKeyword!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  targetPath?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  contentType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export class AutoGenerateSeoBriefsDto {
  @IsOptional()
  @IsNumber()
  limit?: number;
}

export class SaveGscConnectionDto {
  @IsString()
  @MaxLength(1000)
  siteUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  accessToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string;
}

export class SyncSeoDaysDto {
  @IsOptional()
  @IsNumber()
  days?: number;
}

export class SaveGa4ConnectionDto {
  @IsString()
  @MaxLength(256)
  propertyId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  accessToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string;
}
