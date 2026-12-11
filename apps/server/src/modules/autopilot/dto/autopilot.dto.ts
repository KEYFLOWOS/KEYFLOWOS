import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const AUTOPILOT_ACTION_TYPES = [
  'follow_up',
  'birthday',
  'payment_reminder',
  'check_in',
  'offer',
  'review_request',
  'referral_request',
  'thank_you',
  're_engage',
] as const;

export type AutopilotActionType = (typeof AUTOPILOT_ACTION_TYPES)[number];

export class CreateAutopilotTaskDto {
  @IsString()
  @MaxLength(300)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsString()
  @MaxLength(128)
  category!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  priority?: string;

  @IsOptional()
  @IsBoolean()
  autoExecutable?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresApproval?: boolean;

  @IsOptional()
  @IsObject()
  approvalData?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduledFor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  relatedType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  relatedId?: string;
}

export class UpdateAutopilotTaskStatusDto {
  @IsString()
  @MaxLength(64)
  status!: string;
}

export class ExecuteAutopilotActionDto {
  @IsIn(AUTOPILOT_ACTION_TYPES)
  type!: AutopilotActionType;

  @IsString()
  @MaxLength(128)
  contactId!: string;

  @IsString()
  @MaxLength(200)
  contactName!: string;

  @IsString()
  @MaxLength(5000)
  description!: string;
}

export class UpdateDelegationLoopDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @IsOptional()
  @IsNumber()
  intervalMin?: number;
}

export class KeyDelegationIntentDto {
  @IsString()
  @MaxLength(2000)
  intent!: string;
}

export class KeyBuildDelegationLoopDto {
  @IsString()
  @MaxLength(128)
  recommendedLoopType!: string;

  @IsOptional()
  @IsObject()
  proposedConfig?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class KeyExecuteDelegationLoopDto {
  @IsString()
  @MaxLength(128)
  loopId!: string;
}

export class KeyOrchestrateDelegationDto {
  @IsString()
  @MaxLength(2000)
  intent!: string;

  @IsOptional()
  @IsBoolean()
  autoExecute?: boolean;
}
