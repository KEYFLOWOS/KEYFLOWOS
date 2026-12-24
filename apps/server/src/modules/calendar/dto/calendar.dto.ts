import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  CALENDAR_EVENT_MODULES,
  CALENDAR_EVENT_STATUSES,
  CALENDAR_EVENT_TYPES,
  type CalendarEventModule,
  type CalendarEventStatus,
  type CalendarEventType,
} from '@keyflow/shared';

export const CALENDAR_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const CALENDAR_VISIBILITIES = ['PRIVATE', 'TEAM', 'PUBLIC'] as const;

export class CreateCalendarEventDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsIn(CALENDAR_EVENT_TYPES)
  type!: CalendarEventType;

  @IsOptional()
  @IsIn(CALENDAR_EVENT_MODULES)
  module?: CalendarEventModule;

  @IsString()
  @MaxLength(64)
  startAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  endAt?: string | null;

  @IsOptional()
  @IsBoolean()
  allDay?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string | null;

  @IsOptional()
  @IsIn(CALENDAR_PRIORITIES)
  priority?: (typeof CALENDAR_PRIORITIES)[number];

  @IsOptional()
  @IsIn(CALENDAR_VISIBILITIES)
  visibility?: (typeof CALENDAR_VISIBILITIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contactId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  assigneeId?: string | null;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown> | null;
}

export class UpdateCalendarEventDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  startAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  endAt?: string | null;

  @IsOptional()
  @IsIn(CALENDAR_EVENT_STATUSES)
  status?: CalendarEventStatus;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;
}

export class KeyCalendarIntentDto {
  @IsString()
  @MaxLength(2000)
  intent!: string;
}

export interface KeyProposedCalendarEvent {
  title?: string;
  description?: string | null;
  type?: string;
  module?: string;
  startAt?: string;
  endAt?: string | null;
  allDay?: boolean;
  priority?: string;
  color?: string | null;
  meta?: Record<string, unknown> | null;
}

export class KeyBuildCalendarEventDto {
  @IsObject()
  proposedEvent!: KeyProposedCalendarEvent;
}

export class KeyExecuteCalendarEventDto {
  @IsString()
  @MaxLength(128)
  eventId!: string;
}

export class KeyCalendarOrchestrateDto {
  @IsString()
  @MaxLength(2000)
  intent!: string;

  @IsOptional()
  @IsBoolean()
  autoExecute?: boolean;
}
