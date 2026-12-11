import {
  Allow,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateAgentTriggerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  eventPattern!: string;

  @IsOptional()
  @IsObject()
  condition?: Record<string, unknown>;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  objective!: string;

  @IsOptional()
  @IsBoolean()
  autoExecute?: boolean;

  @IsOptional()
  @IsNumber()
  maxRiskTier?: number;
}

export class UpdateAgentTriggerDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  eventPattern?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsObject()
  condition?: Record<string, unknown> | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  objective?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  autoExecute?: boolean;

  @IsOptional()
  @IsNumber()
  maxRiskTier?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  schedule?: string | null;
}

export class ProcessAgentDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  filename!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  mimeType!: string;

  @IsOptional()
  @IsString()
  base64Content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  url?: string;
}

export class NaturalLanguageGraphActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  input?: string;
}

export class ExecuteGraphActionDto {
  @IsOptional()
  @Allow()
  planId?: unknown;

  @IsOptional()
  @Allow()
  planStepId?: unknown;

  @IsOptional()
  @Allow()
  toolName?: unknown;

  @IsOptional()
  @Allow()
  args?: unknown;
}
