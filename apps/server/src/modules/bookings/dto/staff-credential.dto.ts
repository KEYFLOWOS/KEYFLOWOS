import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * ATLAS-E3 (LC-D57d E3): staff credential and service-requirement bodies.
 * Owner answer OQ4 = A: code, label, issued and expiry dates and verification only; no
 * licence number, no document, no free-text notes (nothing that could carry clinical text).
 */

/** A credential code: a short key, stored trimmed and lower-case. */
export const CREDENTIAL_CODE_PATTERN = /^\s*[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\s*$/;
/** A calendar date, YYYY-MM-DD (the service also refuses dates that do not exist). */
export const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_REQUIRED_CREDENTIAL_CODES = 20;

export class CreateStaffCredentialDto {
  @IsString()
  @Matches(CREDENTIAL_CODE_PATTERN, { message: 'code must be a short key: letters, digits, _ . - (max 64)' })
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  label!: string;

  @IsOptional()
  @IsString()
  @Matches(CALENDAR_DATE_PATTERN, { message: 'issuedOn must be a date (YYYY-MM-DD)' })
  issuedOn?: string | null;

  /** Last valid day in the business's time zone; null or absent = no expiry. */
  @IsOptional()
  @IsString()
  @Matches(CALENDAR_DATE_PATTERN, { message: 'expiresOn must be a date (YYYY-MM-DD)' })
  expiresOn?: string | null;

  /** Owner answer OQ5 = A: the owner/admin saving it verifies it; defaults to true on create. */
  @IsOptional()
  @IsBoolean()
  verified?: boolean;
}

export class UpdateStaffCredentialDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  label?: string;

  @IsOptional()
  @IsString()
  @Matches(CALENDAR_DATE_PATTERN, { message: 'issuedOn must be a date (YYYY-MM-DD)' })
  issuedOn?: string | null;

  @IsOptional()
  @IsString()
  @Matches(CALENDAR_DATE_PATTERN, { message: 'expiresOn must be a date (YYYY-MM-DD)' })
  expiresOn?: string | null;

  @IsOptional()
  @IsBoolean()
  verified?: boolean;

  /** true revokes the credential (it stops counting); false restores it. */
  @IsOptional()
  @IsBoolean()
  revoked?: boolean;
}

export class SetServiceRequiredCredentialsDto {
  @IsArray()
  @ArrayMaxSize(MAX_REQUIRED_CREDENTIAL_CODES)
  @IsString({ each: true })
  @Matches(CREDENTIAL_CODE_PATTERN, { each: true, message: 'each code must be a short key: letters, digits, _ . - (max 64)' })
  requiredCredentialCodes!: string[];
}
