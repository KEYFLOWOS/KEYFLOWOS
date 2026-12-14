import { IsObject } from 'class-validator';
import type { ForgeBlueprint } from '@keyflow/shared';

export class ForgeBlueprintPayloadDto {
  @IsObject()
  blueprint!: ForgeBlueprint;
}
