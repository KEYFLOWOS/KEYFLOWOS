import { IsArray, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class IngestAnalyticsEventDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  eventName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sessionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  entityId?: string;

  @IsOptional()
  @IsObject()
  properties?: Record<string, unknown>;
}

export class IngestAnalyticsEventsBatchDto {
  @IsArray()
  events!: Array<{
    eventName: string;
    userId?: string;
    sessionId?: string;
    module?: string;
    entityType?: string;
    entityId?: string;
    properties?: Record<string, unknown>;
  }>;
}

export class SubmitProductFeedbackDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  page?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  feedbackType!: string;

  @IsOptional()
  @IsNumber()
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  message?: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}

export class RecordQualitySignalDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  commandId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  signalType!: string;

  @IsOptional()
  @IsNumber()
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}
