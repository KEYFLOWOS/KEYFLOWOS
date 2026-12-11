import { IsArray, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCrmSequenceDto {
  @IsString()
  @MaxLength(300)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  steps?: unknown;

  @IsOptional()
  graph?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;
}

export class UpdateCrmSequenceDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  steps?: unknown;

  @IsOptional()
  graph?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  status?: string;
}

export class EnrollSequenceContactsDto {
  @IsArray()
  @IsString({ each: true })
  contactIds!: string[];
}

export class PromoteSequenceVariantDto {
  @IsString()
  @MaxLength(128)
  variantId!: string;
}

export class UpdateSequenceAttributionSettingsDto {
  @IsOptional()
  @IsNumber()
  attributionWindowDays?: number | null;
}
