import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const CONNECTION_TYPES = ['FOLLOW', 'SAVE'] as const;
export const INTRO_GOALS = ['introduce', 'collaborate', 'quote', 'referral'] as const;
export const QUOTE_REQUEST_STATUSES = ['RESPONDED', 'DECLINED'] as const;
export const REFERRAL_STATUSES = ['VIEWED', 'ACCEPTED', 'COMPLETED', 'DECLINED'] as const;
export const COLLAB_STATUSES = ['ACCEPTED', 'DECLINED'] as const;
export const MATCH_FEEDBACK_VALUES = ['HELPFUL', 'DISMISSED'] as const;
export const REVIEW_TX_TYPES = ['QUOTE_REQUEST', 'COLLABORATION', 'REFERRAL'] as const;
export const REFERRAL_OUTCOMES = ['CONVERTED', 'NOT_CONVERTED'] as const;
export const OPPORTUNITY_APP_STATUSES = ['SHORTLISTED', 'AWARDED', 'DECLINED'] as const;
export const PARTNER_PROGRAM_STATUSES = ['ACTIVE', 'DECLINED'] as const;

export class UpdateCommunityPostDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() content?: string;
  @IsOptional() @IsString() @MaxLength(64) type?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class CommunityConnectionDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsOptional() @IsIn(CONNECTION_TYPES) type?: (typeof CONNECTION_TYPES)[number];
}

export class CreateEndorsementDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() @MaxLength(200) skill!: string;
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
}

export class UpdateEndorsementDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() @MaxLength(200) skill!: string;
  @IsString() @MaxLength(2000) message!: string;
}

export class RemoveEndorsementDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() @MaxLength(200) skill!: string;
}

export class DraftIntroMessageDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsOptional() @IsString() @MaxLength(2000) context?: string;
  @IsOptional() @IsIn(INTRO_GOALS) goal?: (typeof INTRO_GOALS)[number];
  @IsOptional() @IsString() @MaxLength(128) source?: string;
}

export class MatchProvidersForNeedDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsString() @MaxLength(5000) description!: string;
  @IsOptional() @IsNumber() budgetMin?: number;
  @IsOptional() @IsNumber() budgetMax?: number;
  @IsOptional() @IsString() @MaxLength(128) timeline?: string;
  @IsOptional() @IsString() @MaxLength(128) projectType?: string;
  @IsOptional() @IsString() @MaxLength(128) categoryHint?: string;
  @IsOptional() @IsNumber() limit?: number;
}

export class DismissRelationshipInsightDto {
  @IsString() @MaxLength(128) targetBusinessId!: string;
  @IsOptional() @IsNumber() snoozeDays?: number;
}

export class CreateQuoteRequestDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() @MaxLength(300) title!: string;
  @IsString() @MaxLength(5000) description!: string;
  @IsOptional() @IsNumber() budgetMin?: number;
  @IsOptional() @IsNumber() budgetMax?: number;
  @IsOptional() @IsString() @MaxLength(16) currency?: string;
  @IsOptional() @IsString() @MaxLength(128) timeline?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) attachments?: string[];
  @IsOptional() @IsString() @MaxLength(128) aiSuggestionSource?: string;
  @IsOptional() @IsNumber() aiSuggestionScore?: number;
}

export class UpdateQuoteRequestResponseDto {
  @IsIn(QUOTE_REQUEST_STATUSES)
  status!: (typeof QUOTE_REQUEST_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) responseNote?: string;
}

export class CreateReferralDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() @MaxLength(200) referredToName!: string;
  @IsOptional() @IsString() @MaxLength(320) referredToEmail?: string;
  @IsOptional() @IsString() @MaxLength(64) referredToPhone?: string;
  @IsString() @MaxLength(500) opportunity!: string;
  @IsOptional() @IsString() @MaxLength(2000) context?: string;
}

export class UpdateReferralStatusDto {
  @IsIn(REFERRAL_STATUSES)
  status!: (typeof REFERRAL_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) statusNote?: string;
}

export class CreateCollaborationDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsOptional() @IsString() @MaxLength(128) type?: string;
  @IsString() @MaxLength(300) title!: string;
  @IsString() @MaxLength(5000) scope!: string;
  @IsOptional() @IsString() @MaxLength(5000) proposedTerms?: string;
  @IsOptional() @IsString() @MaxLength(128) timeline?: string;
}

export class UpdateCollaborationResponseDto {
  @IsIn(COLLAB_STATUSES)
  status!: (typeof COLLAB_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) responseNote?: string;
}

export class SendCommunityMessageDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsString() content!: string;
  @IsOptional() @IsBoolean() aiDraftUsed?: boolean;
  @IsOptional() @IsString() @MaxLength(128) aiSuggestionSource?: string;
}

export class CreateCollabRequestDto {
  @IsString() @MaxLength(128) toBusinessId!: string;
  @IsOptional() @IsString() @MaxLength(128) type?: string;
  @IsString() @MaxLength(300) title!: string;
  @IsOptional() @IsString() @MaxLength(5000) message?: string;
  @IsOptional() @IsString() @MaxLength(128) aiSuggestionSource?: string;
}

export class UpdateCollabRequestResponseDto {
  @IsIn(COLLAB_STATUSES)
  status!: (typeof COLLAB_STATUSES)[number];
}

export class SubmitMatchFeedbackDto {
  @IsString() @MaxLength(128) targetBusinessId!: string;
  @IsIn(MATCH_FEEDBACK_VALUES) feedback!: (typeof MATCH_FEEDBACK_VALUES)[number];
  @IsOptional() @IsNumber() matchScore?: number;
  @IsOptional() @IsString() @MaxLength(128) matchType?: string;
}

export class RecordAiSuggestionEventDto {
  @IsString() @MaxLength(128) eventType!: string;
  @IsString() @MaxLength(128) source!: string;
  @IsOptional() @IsString() @MaxLength(128) targetBusinessId?: string;
  @IsOptional() @IsNumber() score?: number;
  @IsOptional() @IsString() @MaxLength(128) matchType?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class SaveCommunityBusinessDto {
  @IsString() @MaxLength(128) savedBusinessId!: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class CreateCommunityReviewDto {
  @IsString() @MaxLength(128) revieweeBusinessId!: string;
  @IsIn(REVIEW_TX_TYPES) transactionType!: (typeof REVIEW_TX_TYPES)[number];
  @IsString() @MaxLength(128) transactionId!: string;
  @IsNumber() rating!: number;
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) body?: string;
  @IsOptional() @IsNumber() qualityRating?: number;
  @IsOptional() @IsNumber() communicationRating?: number;
  @IsOptional() @IsNumber() timelinessRating?: number;
  @IsOptional() @IsBoolean() isPublic?: boolean;
}

export class RecordReferralOutcomeDto {
  @IsIn(REFERRAL_OUTCOMES) outcome!: (typeof REFERRAL_OUTCOMES)[number];
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class ApplyToOpportunityDto {
  @IsString() @MaxLength(5000) message!: string;
  @IsOptional() @IsNumber() proposedBudget?: number;
  @IsOptional() @IsString() @MaxLength(128) proposedTimeline?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) attachments?: string[];
}

export class UpdateOpportunityApplicationResponseDto {
  @IsIn(OPPORTUNITY_APP_STATUSES)
  status!: (typeof OPPORTUNITY_APP_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) responseNote?: string;
}

export class UpdatePartnerProgramResponseDto {
  @IsIn(PARTNER_PROGRAM_STATUSES)
  status!: (typeof PARTNER_PROGRAM_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) responseNote?: string;
}

export class OptionalNoteDto {
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class OptionalSourceDto {
  @IsOptional() @IsString() @MaxLength(128) source?: string;
}

export class RecordProfileViewDto {
  @IsOptional() @IsString() @MaxLength(128) viewerBusinessId?: string;
  @IsOptional() @IsString() @MaxLength(128) source?: string;
}
