import { IsObject, IsOptional } from 'class-validator';

export class InferBlueprintOnboardingDto {
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;
}

export class UpdateBlueprintDnaSectionDto {
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}
