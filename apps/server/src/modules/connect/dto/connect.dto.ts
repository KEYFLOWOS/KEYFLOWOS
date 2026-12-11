import {
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type {
  FieldMappingEntry,
  OpportunityDefaults,
} from '../google-forms-mapping.service';

export class CreateGoogleFormDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}

export class SaveGoogleFormMappingDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  formTitle?: string;

  @IsArray()
  fieldMappings!: FieldMappingEntry[];

  @IsOptional()
  @IsObject()
  opportunityDefaults?: OpportunityDefaults | null;

  @IsOptional()
  @IsBoolean()
  autoCreate?: boolean;
}

export class SaveConnectorFormMappingDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  formTitle?: string;

  @IsArray()
  fieldMappings!: FieldMappingEntry[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  defaultTags?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultStatus?: string | null;

  @IsOptional()
  @IsBoolean()
  autoCreate?: boolean;
}

export class SetSignatureParsingEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

export class ParseEmailSignatureDto {
  @IsString()
  @MaxLength(100000)
  emailBody!: string;
}

export class SetActiveBusinessProfileLocationDto {
  @IsString()
  @MaxLength(256)
  accountId!: string;

  @IsString()
  @MaxLength(256)
  locationId!: string;
}

export class CreateBusinessProfilePostDto {
  @IsString()
  @MaxLength(500)
  location!: string;

  @IsString()
  @MaxLength(5000)
  summary!: string;

  @IsOptional()
  @IsObject()
  callToAction?: { actionType: string; url: string };
}

export class ReplyBusinessProfileReviewDto {
  @IsString()
  @MaxLength(500)
  reviewName!: string;

  @IsString()
  @MaxLength(5000)
  comment!: string;
}

export class ScheduleBusinessProfilePostDto {
  @IsString()
  @MaxLength(500)
  location!: string;

  @IsString()
  @MaxLength(5000)
  summary!: string;

  @IsOptional()
  @IsObject()
  callToAction?: { actionType: string; url: string };

  @IsString()
  @MaxLength(64)
  scheduledFor!: string;
}
