import { IsArray, IsNumber, IsObject, IsOptional, IsString, Min } from 'class-validator';
import type {
  ForgeBlueprint,
  ForgeGateStepResult,
  ForgeRepairSpendState,
} from '@keyflow/shared';

export class ForgeBlueprintPayloadDto {
  @IsObject()
  blueprint!: ForgeBlueprint;
}

export class EvaluateForgeGatesDto {
  @IsObject()
  blueprint!: ForgeBlueprint;

  @IsArray()
  gateResults!: ForgeGateStepResult[];

  @IsNumber()
  @Min(0)
  negativeControlsExecuted!: number;

  @IsObject()
  spend!: ForgeRepairSpendState;

  @IsOptional()
  @IsString()
  commitSha?: string;
}
