import { Allow, IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class CreatePlaybookDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  triggerEvent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  trigger?: string;

  @IsOptional()
  @Allow()
  actions?: any;

  @IsOptional()
  @Allow()
  actionData?: any;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  condition?: string | null;
}

export class UpdatePlaybookDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  triggerEvent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  trigger?: string;

  @IsOptional()
  @Allow()
  actions?: any;

  @IsOptional()
  @Allow()
  actionData?: any;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  condition?: string | null;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class AutomationPromptDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  prompt!: string;
}

export class AutomationIntentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  intent!: string;
}

export class AutomationProposedFlowDto {
  @Allow()
  proposedFlow!: any;
}

export class TestAutomationFlowDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  flowId!: string;

  @IsOptional()
  @IsObject()
  testContext?: Record<string, any>;
}

export class ExecuteAutomationIntentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  intent!: string;

  @IsOptional()
  @IsBoolean()
  autoExecute?: boolean;
}
