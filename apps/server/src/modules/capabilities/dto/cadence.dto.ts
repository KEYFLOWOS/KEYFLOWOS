/**
 * ATLAS-E2 (LC-D63d): request bodies of the cadence routes
 * (CadenceController, businesses/:businessId/cadence). Every free-text field is
 * a short label: no model has a notes or reason column (LC-D57c), and a paused
 * reason is a code, not text.
 */
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { CADENCE_INTERVAL_UNITS, CADENCE_KINDS, type CadenceIntervalUnit, type CadenceKind } from '@keyflow/shared';

export const CADENCE_ANCHORS = ['LAST_COMPLETED', 'EXPLICIT_DATE'] as const;
export type CadenceAnchorValue = (typeof CADENCE_ANCHORS)[number];

export const CADENCE_SUBJECT_TYPES = ['CONTACT', 'EQUIPMENT', 'EXTERNAL'] as const;
export type CadenceSubjectType = (typeof CADENCE_SUBJECT_TYPES)[number];

export const CADENCE_PAUSED_REASONS = ['CLIENT_REQUEST', 'INACTIVE', 'MOVED', 'OTHER'] as const;
export type CadencePausedReason = (typeof CADENCE_PAUSED_REASONS)[number];

/** Upper bounds that keep a rule meaningful (ten years of days, months or years). */
const MAX_INTERVAL_COUNT = 3650;
const MAX_LEAD_DAYS = 365;
const MAX_SERVICE_IDS = 100;

export class CreateCadenceRuleDto {
  /** Stable slug; generated from the label when absent. */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9_-]{0,63}$/)
  key?: string;

  @IsIn(CADENCE_KINDS as readonly string[])
  kind!: CadenceKind;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string;

  @IsIn(CADENCE_INTERVAL_UNITS as readonly string[])
  intervalUnit!: CadenceIntervalUnit;

  @IsInt()
  @Min(0)
  @Max(MAX_INTERVAL_COUNT)
  intervalCount!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  leadNoticeDays!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  overdueGraceDays?: number;

  @IsOptional()
  @IsIn(CADENCE_ANCHORS as readonly string[])
  anchor?: CadenceAnchorValue;

  @IsOptional()
  @IsIn(CADENCE_SUBJECT_TYPES as readonly string[])
  subjectType?: CadenceSubjectType;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_IDS)
  @IsString({ each: true })
  triggerServiceIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_IDS)
  @IsString({ each: true })
  settleOnServiceIds?: string[];
}

export class UpdateCadenceRuleDto {
  @IsOptional()
  @IsIn(CADENCE_KINDS as readonly string[])
  kind?: CadenceKind;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsIn(CADENCE_INTERVAL_UNITS as readonly string[])
  intervalUnit?: CadenceIntervalUnit;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_INTERVAL_COUNT)
  intervalCount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  leadNoticeDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  overdueGraceDays?: number;

  @IsOptional()
  @IsIn(CADENCE_ANCHORS as readonly string[])
  anchor?: CadenceAnchorValue;

  @IsOptional()
  @IsIn(CADENCE_SUBJECT_TYPES as readonly string[])
  subjectType?: CadenceSubjectType;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_IDS)
  @IsString({ each: true })
  triggerServiceIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SERVICE_IDS)
  @IsString({ each: true })
  settleOnServiceIds?: string[];

  /** Pause (false) or resume (true) the whole rule. */
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateServiceEquipmentDto {
  @IsString()
  @MinLength(1)
  contactId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  siteLabel?: string;

  @IsOptional()
  @IsISO8601()
  installedAt?: string;

  @IsOptional()
  @IsISO8601()
  warrantyExpiresAt?: string;
}

export class UpdateServiceEquipmentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(120)
  modelNumber?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(120)
  siteLabel?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsISO8601()
  installedAt?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsISO8601()
  warrantyExpiresAt?: string | null;
}

export class ListEquipmentQueryDto {
  @IsOptional()
  @IsString()
  contactId?: string;
}

export class CreateCadenceEnrollmentDto {
  @IsString()
  @MinLength(1)
  ruleId!: string;

  /** The subject: exactly one of contactId, equipmentId or externalRef, matching the rule's subjectType. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  contactId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  equipmentId?: string;

  /** '<module>:<type>:<id>', for records of other capabilities (credentials, memberships). */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9_-]+:[a-z0-9_-]+:[A-Za-z0-9_-]{1,64}$/)
  externalRef?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  subjectLabel?: string;

  @IsOptional()
  @IsISO8601()
  lastCompletedAt?: string;

  @IsOptional()
  @IsISO8601()
  explicitDueAt?: string;
}

export class UpdateCadenceEnrollmentDto {
  @IsOptional()
  @IsBoolean()
  paused?: boolean;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsIn(CADENCE_PAUSED_REASONS as readonly string[])
  pausedReason?: CadencePausedReason | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsISO8601()
  explicitDueAt?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  subjectLabel?: string;
}

export class ListEnrollmentsQueryDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  equipmentId?: string;

  @IsOptional()
  @IsString()
  ruleId?: string;
}

export class CompleteCadenceEnrollmentDto {
  /** When the work was done; defaults to now. Never in the future. */
  @IsOptional()
  @IsISO8601()
  completedAt?: string;
}

export class CadenceQueueQueryDto {
  /** Only items due within this many days (overdue items always included). */
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  windowDays?: number;

  @IsOptional()
  @IsIn(CADENCE_KINDS as readonly string[])
  kind?: CadenceKind;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeNoDate?: boolean;

  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}
