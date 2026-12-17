import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * ATLAS-E6: body of POST businesses/:businessId/reusable-capabilities/archetypes/activate.
 * expectedPackVersion is the packVersion the owner was shown (409 PACK_VERSION_CHANGED
 * otherwise); confirmText is the business name when the pack leaves non-PHI mode (E1 Q3=A).
 */
export class ActivateCapabilityPackDto {
  @IsString()
  @MaxLength(64)
  packId!: string;

  @IsInt()
  @Min(1)
  expectedPackVersion!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmText?: string;
}

/** One proposed owner adjustment inside a preview (OQ3=B). Values are checked by capabilityAdjustmentProblems. */
export class CapabilityAdjustmentInputDto {
  @IsString()
  @MaxLength(64)
  capabilityId!: string;

  @IsBoolean()
  on!: boolean;

  @IsOptional()
  @IsObject()
  parts?: Record<string, boolean>;

  @IsOptional()
  @IsObject()
  options?: Record<string, boolean | number>;
}

/** Body of POST businesses/:businessId/capability-profile/preview. */
export class PreviewCapabilityPackDto {
  @IsString()
  @MaxLength(64)
  packId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CapabilityAdjustmentInputDto)
  adjustments?: CapabilityAdjustmentInputDto[];
}

/** Body of PUT businesses/:businessId/capability-profile/:capabilityId (OQ3=B). */
export class AdjustCapabilityDto {
  @IsBoolean()
  on!: boolean;

  @IsOptional()
  @IsObject()
  parts?: Record<string, boolean>;

  @IsOptional()
  @IsObject()
  options?: Record<string, boolean | number>;
}

/** Query of GET businesses/:businessId/capability-profile/history (50 rows per page). */
export class CapabilityHistoryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
}
