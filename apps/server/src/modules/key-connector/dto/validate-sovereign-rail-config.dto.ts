import { IsObject, IsOptional } from 'class-validator';

/**
 * UH-08 — Validate Sovereign Rail Config DTO.
 * Validates adapter configuration payloads fail-closed before connecting.
 */
export class ValidateSovereignRailConfigDto {
  @IsObject()
  @IsOptional()
  authData?: Record<string, unknown>;

  @IsObject()
  @IsOptional()
  settings?: Record<string, unknown>;
}
