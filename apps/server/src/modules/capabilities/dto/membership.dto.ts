import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * ATLAS-E4 (LC-D57d E4 part B, packet Claude-RSCH-20261217-E4-r2 spec.dataModel.partB): bodies of
 * the membership register routes. Amounts are integers in minor units, credits integer hundredths,
 * dates YYYY-MM-DD calendar dates (the service also refuses dates that do not exist). Free text is
 * scanned by the Non-PHI guard in the service.
 */

/** A calendar date, YYYY-MM-DD. */
export const MEMBERSHIP_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** A tier code: a short key of letters, digits, _ and -. */
export const TIER_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
/** An ISO 4217 currency code. */
export const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

export const MEMBERSHIP_PERIODS = ['ANNUAL', 'QUARTERLY', 'MONTHLY'] as const;
export type MembershipPeriod = (typeof MEMBERSHIP_PERIODS)[number];

export const COMMITTEE_ROLES = ['CHAIR', 'VICE_CHAIR', 'SECRETARY', 'MEMBER'] as const;
export type CommitteeRole = (typeof COMMITTEE_ROLES)[number];

export class CreateMembershipPlanDto {
  @IsString()
  @Matches(TIER_CODE_PATTERN, { message: 'tierCode must be a short key: letters, digits, _ - (max 40)' })
  tierCode!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  duesAmountMinor!: number;

  /** Defaults to the business currency. */
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_CODE_PATTERN, { message: 'currency must be a 3-letter ISO code' })
  currency?: string;

  @IsIn(MEMBERSHIP_PERIODS)
  period!: MembershipPeriod;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  graceDays?: number;

  @IsOptional()
  @IsBoolean()
  votingEligible?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  creditsRequiredHundredths?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  cycleMonths?: number;

  /** { category: hundredths }; checked entry by entry in the service. */
  @IsOptional()
  @IsObject()
  categoryMinimums?: Record<string, number>;
}

export class UpdateMembershipPlanDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  duesAmountMinor?: number;

  @IsOptional()
  @IsIn(MEMBERSHIP_PERIODS)
  period?: MembershipPeriod;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  graceDays?: number;

  @IsOptional()
  @IsBoolean()
  votingEligible?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  creditsRequiredHundredths?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  cycleMonths?: number;

  @IsOptional()
  @IsObject()
  categoryMinimums?: Record<string, number>;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateAssociationMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  contactId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  memberNumber?: string;

  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'joinedOn must be a date (YYYY-MM-DD)' })
  joinedOn!: string;

  /** Last paid day in the business time zone; absent = not paid yet (LAPSED). */
  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'paidThrough must be a date (YYYY-MM-DD)' })
  paidThrough?: string;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'cycleStartOn must be a date (YYYY-MM-DD)' })
  cycleStartOn?: string;
}

export class UpdateAssociationMemberDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  planId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  memberNumber?: string;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'joinedOn must be a date (YYYY-MM-DD)' })
  joinedOn?: string;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'paidThrough must be a date (YYYY-MM-DD)' })
  paidThrough?: string;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'cycleStartOn must be a date (YYYY-MM-DD)' })
  cycleStartOn?: string;
}

export class SuspendAssociationMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class CreateCommitteeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class UpdateCommitteeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CreateCommitteeSeatDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  memberId!: string;

  @IsIn(COMMITTEE_ROLES)
  role!: CommitteeRole;

  @IsOptional()
  @IsBoolean()
  votingSeat?: boolean;

  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'fromOn must be a date (YYYY-MM-DD)' })
  fromOn!: string;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'toOn must be a date (YYYY-MM-DD)' })
  toOn?: string;
}

export class UpdateCommitteeSeatDto {
  @IsOptional()
  @IsIn(COMMITTEE_ROLES)
  role?: CommitteeRole;

  @IsOptional()
  @IsBoolean()
  votingSeat?: boolean;

  @IsOptional()
  @IsString()
  @Matches(MEMBERSHIP_DATE_PATTERN, { message: 'toOn must be a date (YYYY-MM-DD)' })
  toOn?: string;
}
