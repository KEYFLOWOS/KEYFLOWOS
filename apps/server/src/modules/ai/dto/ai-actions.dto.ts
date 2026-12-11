import {
  Allow,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { RiskTier } from '../ai-oversight.service';
import type { MemoryCategory } from '../ai-memory.service';
import type { AiMode, AiProvider, BudgetCaps } from '../model-gateway.service';

export const APPROVAL_RESOLUTIONS = ['approved', 'rejected', 'deferred'] as const;
export const BULK_APPROVAL_RESOLUTIONS = ['approved', 'rejected'] as const;
export const GOVERNANCE_MODES = ['advisory', 'assisted', 'pro_auto', 'restricted'] as const;
export const KEY_INPUT_MODES = ['TEXT', 'VOICE'] as const;
export const KEY_COMMAND_MODES = ['ask', 'do', 'plan', 'draft', 'auto'] as const;

export class AiChatMessageDto {
  @IsString()
  message!: string;

  @IsOptional()
  @IsArray()
  history?: Array<{ role: string; content: string }>;
}

export class AiSimulateScenarioDto {
  @IsString()
  @MaxLength(5000)
  scenario!: string;

  @IsOptional()
  @IsObject()
  variables?: Record<string, any>;
}

export class AiBusinessModelDraftDto {
  @IsString()
  @MaxLength(5000)
  businessIdea!: string;

  @IsOptional() @IsString() @MaxLength(2000) targetMarket?: string;
  @IsOptional() @IsString() @MaxLength(2000) valueProposition?: string;
  @IsOptional() @IsString() @MaxLength(2000) revenueModel?: string;
  @IsOptional() @IsString() @MaxLength(2000) goals?: string;
  @IsOptional() @IsString() @MaxLength(256) stage?: string;
  @IsOptional() @IsString() @MaxLength(2000) challenges?: string;
  @IsOptional() @IsString() @MaxLength(256) budget?: string;
  @IsOptional() @IsString() @MaxLength(256) timeline?: string;
  @IsOptional() @IsString() @MaxLength(256) teamSize?: string;
  @IsOptional() @IsString() @MaxLength(256) location?: string;
  @IsOptional() @IsString() @MaxLength(256) legalStructure?: string;
  @IsOptional() @IsString() @MaxLength(256) industry?: string;
  @IsOptional() @IsString() @MaxLength(2000) problemSolved?: string;
  @IsOptional() @IsString() @MaxLength(2000) assets?: string;
  @IsOptional() @IsString() @MaxLength(2000) competitiveContext?: string;
  @IsOptional() @IsString() @MaxLength(128) interactionMode?: string;
}

export class AiSaveBusinessModelDto {
  @IsOptional()
  @IsObject()
  model?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  name?: string;
}

export class AiKnowledgeArtifactDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() @MaxLength(2000) url?: string;
}

export class AiTextInputDto {
  @IsString()
  input!: string;
}

export class AiUndoActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  undoId?: string;
}

export class AiActionContextDto {
  @IsOptional() @IsString() @MaxLength(128) contactId?: string;
  @IsOptional() @IsString() @MaxLength(128) projectId?: string;
  @IsOptional() @IsNumber() amount?: number;
}

export class AiResolveApprovalDto {
  @IsIn(APPROVAL_RESOLUTIONS)
  resolution!: (typeof APPROVAL_RESOLUTIONS)[number];
}

export class AiBulkResolveApprovalsDto {
  @IsArray()
  @IsString({ each: true })
  approvalIds!: string[];

  @IsIn(BULK_APPROVAL_RESOLUTIONS)
  resolution!: (typeof BULK_APPROVAL_RESOLUTIONS)[number];
}

export class AiGovernanceConfigDto {
  @IsOptional()
  @IsIn(GOVERNANCE_MODES)
  mode?: (typeof GOVERNANCE_MODES)[number];

  @IsOptional()
  @Allow()
  maxAutoTier?: RiskTier;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  blockedTools?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  blockedModules?: string[];
}

export class AiUpsertMemoryEntryDto {
  @Allow()
  category!: MemoryCategory;

  @IsString()
  @MaxLength(256)
  key!: string;

  @IsString()
  value!: string;

  @IsOptional()
  @IsNumber()
  confidence?: number;
}

export class AiBulkUpsertMemoryDto {
  @IsArray()
  entries!: Array<{ category: MemoryCategory; key: string; value: string; confidence?: number }>;
}

export class AiSimpleMessageDto {
  @IsString()
  message!: string;
}

export class AiConfirmMemoryKeysDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  confirmedKeys?: string[];
}

export class AiProviderSettingsDto {
  @IsOptional() @Allow() mode?: AiMode;
  @IsOptional() @Allow() preferredProvider?: AiProvider | null;
  @IsOptional() @IsString() @MaxLength(200) writingStyle?: string;
  @IsOptional() @IsString() @MaxLength(512) byokOpenai?: string | null;
  @IsOptional() @IsString() @MaxLength(512) byokAnthropic?: string | null;
  @IsOptional() @IsString() @MaxLength(512) byokXai?: string | null;
  @IsOptional() @Allow() budgetCaps?: BudgetCaps | null;
}

export class AiKeyCommandInputDto {
  @IsOptional()
  @IsString()
  rawInput!: string;

  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @IsIn(KEY_INPUT_MODES)
  inputMode?: (typeof KEY_INPUT_MODES)[number];

  @IsOptional()
  @IsIn(KEY_COMMAND_MODES)
  mode?: (typeof KEY_COMMAND_MODES)[number];
}

export class AiToggleEnabledDto {
  @IsBoolean()
  enabled!: boolean;
}

export class AiOptionalPayloadDto {
  @IsOptional()
  @IsObject()
  payload?: Record<string, any>;
}

export class AiCoachMessageDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  role?: string;
}

export class AiSetRoleDto {
  @IsString()
  @MaxLength(64)
  role!: string;
}

export class CreateBusinessGoalDto {
  @IsString() @MaxLength(300) title!: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @MaxLength(128) category!: string;
  @IsOptional() @IsNumber() targetValue?: number;
  @IsOptional() @IsString() @MaxLength(64) unit?: string;
  @IsOptional() @IsString() @MaxLength(64) deadline?: string;
  @IsOptional() @IsString() @MaxLength(64) role?: string;
  @IsOptional() @IsBoolean() autoActions?: boolean;
}

export class UpdateBusinessGoalDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsNumber() targetValue?: number;
  @IsOptional() @IsString() @MaxLength(64) unit?: string;
  @IsOptional() @IsString() @MaxLength(64) deadline?: string;
  @IsOptional() @IsString() @MaxLength(64) status?: string;
  @IsOptional() @IsNumber() priority?: number;
  @IsOptional() @IsString() @MaxLength(64) role?: string;
  @IsOptional() @IsBoolean() autoActions?: boolean;
}
