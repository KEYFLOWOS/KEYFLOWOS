import {
  Allow,
  IsArray,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { ContactRelationshipHealth } from '@keyflow/shared';

export class CreateContactRelationshipDto {
  @IsString() @MaxLength(128) toContactId!: string;
  @IsString() @MaxLength(64) type!: string;
  @IsOptional() @IsString() @MaxLength(64) since?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) note?: string | null;
}

export class LogContactReferralDto {
  @IsOptional() @IsString() @MaxLength(128) contactId?: string;
  @IsOptional() @IsString() @MaxLength(128) firstName?: string;
  @IsOptional() @IsString() @MaxLength(128) lastName?: string;
  @IsOptional() @IsString() @MaxLength(320) email?: string;
  @IsOptional() @IsString() @MaxLength(64) phone?: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string | null;
}

export class BulkReassignContactsDto {
  @IsArray()
  @IsString({ each: true })
  contactIds!: string[];

  @IsString()
  @MaxLength(128)
  newOwnerId!: string;
}

export class CrmContactIdsDto {
  @IsArray()
  @IsString({ each: true })
  contactIds!: string[];
}

export class MergeContactFieldOverridesDto {
  @IsOptional()
  @IsObject()
  fieldOverrides?: Record<string, unknown>;
}

export class CrmMergeOverrideDto {
  @IsOptional()
  @IsObject()
  override?: Record<string, unknown>;
}

export class CrmDataQualityIssueIdsDto {
  @IsArray()
  issueIds!: unknown[];
}

export class CrmStaleDaysDto {
  @IsOptional()
  @IsNumber()
  staleDays?: number;
}

export class SetRelationshipHealthDto {
  @Allow()
  value!: ContactRelationshipHealth | null;
}

export class SnoozeCrmItemDto {
  @IsOptional() @IsString() @MaxLength(64) snoozeUntil?: string;
  @IsOptional() @IsNumber() days?: number;
}

export class CrmEvidenceIdsDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceIds?: string[];
}

export class UpdateCrmNoteDto {
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsString() @MaxLength(64) source?: string;
}

export class UpdateCrmTaskDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(64) dueDate?: string;
  @IsOptional() @IsString() @MaxLength(64) priority?: string;
  @IsOptional() @IsString() @MaxLength(64) remindAt?: string;
}

export class CrmScanContactInputDto {
  @IsOptional() @IsString() ocrText?: string;
  @IsOptional() @IsString() @MaxLength(2000) url?: string;
  @IsOptional() @IsString() @MaxLength(64) type?: string;
}

export class CrmCheckDuplicatesDto {
  @IsArray()
  contacts!: Array<{ email?: string; phone?: string; firstName?: string; lastName?: string }>;
}

export class CrmLogOutreachDto {
  @IsString() @MaxLength(64) channelType!: string;
  @IsString() @MaxLength(128) outcome!: string;
  @IsOptional() @IsNumber() duration?: number;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string;
}

export class CrmImportPayloadDto {
  @Allow()
  data!: unknown;

  @IsOptional() @IsString() @MaxLength(64) type?: string;
}

export class CreateCrmListDto {
  @IsString() @MaxLength(300) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(32) color?: string;
  @IsOptional() @IsString() @MaxLength(64) type?: string;
  @IsOptional() @Allow() filters?: unknown;
  @IsOptional() @Allow() rules?: unknown;
  @IsOptional() @IsArray() @IsString({ each: true }) contactIds?: string[];
}

export class UpdateCrmListDto {
  @IsOptional() @IsString() @MaxLength(300) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MaxLength(32) color?: string;
  @IsOptional() @IsString() @MaxLength(64) type?: string;
  @IsOptional() @Allow() filters?: unknown;
  @IsOptional() @Allow() rules?: unknown;
  @IsOptional() @IsArray() @IsString({ each: true }) contactIds?: string[];
}

export class CreateSavedViewDto {
  @IsString() @MaxLength(300) name!: string;
  @IsObject() filterState!: Record<string, unknown>;
  @IsOptional() @Allow() sort?: { sortBy?: string; sortOrder?: 'asc' | 'desc' } | null;
  @IsOptional() @IsArray() @IsString({ each: true }) visibleColumns?: string[];
}

export class UpdateSavedViewDto {
  @IsOptional() @IsString() @MaxLength(300) name?: string;
  @IsOptional() @IsObject() filterState?: Record<string, unknown>;
  @IsOptional() @Allow() sort?: { sortBy?: string; sortOrder?: 'asc' | 'desc' } | null;
  @IsOptional() @IsArray() @IsString({ each: true }) visibleColumns?: string[];
}

export class CrmSendQuickMessageDto {
  @IsOptional() @IsString() @MaxLength(64) channel?: string;
  @IsOptional() @IsString() body?: string;
}

export class CrmGenerateOutreachBatchDto {
  @IsOptional() @IsNumber() count?: number;
  @IsOptional() @IsString() @MaxLength(64) preferredChannel?: string;
  @IsOptional() @IsString() @MaxLength(128) tone?: string;
}
