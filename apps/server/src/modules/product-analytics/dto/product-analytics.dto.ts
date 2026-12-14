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

export class CaptureFrictionPacketDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category!: 'bug' | 'ux_friction' | 'ai_wrong' | 'perf' | 'missing_workflow';

  @IsOptional()
  @IsString()
  @MaxLength(20)
  severity?: 'low' | 'medium' | 'high' | 'critical';

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  note!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  route?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  module?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gitSha?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  correlationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  errorSignature?: string;

  @IsOptional()
  @IsArray()
  breadcrumbs?: Array<{
    kind: 'route' | 'api' | 'click' | 'error' | 'ai' | 'friction';
    timestamp: string;
    label: string;
    route?: string;
    status?: number;
    durationMs?: number;
    correlationId?: string;
    meta?: Record<string, unknown>;
  }>;

  @IsOptional()
  @IsObject()
  aiContext?: {
    sessionId?: string;
    messageId?: string;
    query?: string;
    actualResponse?: string;
    variantKey?: string;
  };

  @IsOptional()
  @IsObject()
  viewport?: { width: number; height: number };

  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: 'founder_hud' | 'auto_detector' | 'user_feedback';
}

export class TransitionFrictionStatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  status!: 'NEW' | 'TRIAGED' | 'PLANNED' | 'SHIPPED' | 'VERIFIED_RESOLVED' | 'REOPENED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  resolvedCommitSha?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class DecideCompoundingProposalDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  editedRule?: string;
}

