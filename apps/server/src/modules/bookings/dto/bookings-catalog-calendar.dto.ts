import {
  Allow,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const CALENDAR_CONFLICT_RESOLUTIONS = [
  'keep_keyflow',
  'keep_external',
  'dismissed',
] as const;

export type CalendarConflictResolution = (typeof CALENDAR_CONFLICT_RESOLUTIONS)[number];

export class CreateBookingServiceDto {
  @IsString()
  @MaxLength(300)
  name!: string;

  @IsNumber()
  duration!: number;

  @IsNumber()
  price!: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @Allow()
  sourceProductId?: string | null;

  @IsOptional()
  @IsBoolean()
  depositRequired?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  depositType?: string | null;

  @IsOptional()
  @IsNumber()
  depositValue?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  staffIds?: string[];
}

export class UpdateBookingServiceDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;

  @IsOptional()
  @IsNumber()
  duration?: number;

  @IsOptional()
  @IsNumber()
  price?: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsNumber()
  bufferMins?: number;

  @IsOptional()
  @IsNumber()
  leadTimeMins?: number;

  @IsOptional()
  @Allow()
  sourceProductId?: string | null;

  @IsOptional()
  @IsBoolean()
  depositRequired?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  depositType?: string | null;

  @IsOptional()
  @IsNumber()
  depositValue?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  staffIds?: string[];
}

export class SyncBookingServicesDto {
  @IsOptional()
  @IsArray()
  add?: { name: string; duration: number; price: number; description?: string }[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  remove?: string[];
}

export class CreateBookingStaffDto {
  @IsString()
  @MaxLength(200)
  name!: string;
}

export class SetStaffAvailabilityDto {
  @IsArray()
  slots!: { dayOfWeek: number; startTime: string; endTime: string }[];
}

export class CreateExternalCalendarEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  location?: string;

  @IsString()
  @MaxLength(64)
  start!: string;

  @IsString()
  @MaxLength(64)
  end!: string;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  @IsOptional()
  @IsArray()
  attendees?: Array<string | { email: string; displayName?: string }>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;
}

export class UpdateExternalCalendarEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  start?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  end?: string;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  @IsOptional()
  @IsArray()
  attendees?: Array<string | { email: string; displayName?: string }>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timeZone?: string;
}

export class UpdateCalendarSyncSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  calendarId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  syncDirection?: string;

  @IsOptional()
  @IsBoolean()
  syncEnabled?: boolean;
}

export class ResolveCalendarConflictDto {
  @IsIn(CALENDAR_CONFLICT_RESOLUTIONS)
  resolution!: CalendarConflictResolution;
}

export class UpdateBookingReminderSettingsDto {
  @IsNumber()
  bookingReminderMins!: number;
}
