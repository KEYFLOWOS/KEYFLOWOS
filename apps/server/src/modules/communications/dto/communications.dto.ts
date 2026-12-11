import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const CONTENT_REWRITE_ACTIONS = ['shorten', 'expand'] as const;

export class ToggleDestinationActiveDto {
  @IsBoolean()
  isActive!: boolean;
}

export class PreviewChannelDeliveriesDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  subject?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  destinationIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  segmentTags?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ageGroups?: string[];
}

export class PreviewAudienceDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  segmentTags?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ageGroups?: string[];

  @IsOptional()
  @IsNumber()
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  channel?: string;
}

export class ConnectMetaTokenDto {
  @IsString()
  @MaxLength(4096)
  accessToken!: string;
}

export class DiscoverWhatsAppTemplatesDto {
  @IsString()
  @MaxLength(4096)
  accessToken!: string;

  @IsString()
  @MaxLength(256)
  waBusinessAccountId!: string;
}

export class ConnectWhatsAppDto {
  @IsString()
  @MaxLength(4096)
  accessToken!: string;

  @IsString()
  @MaxLength(256)
  waBusinessAccountId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
}

export class PublishContentDestinationsDto {
  @IsArray()
  @IsString({ each: true })
  destinationIds!: string[];
}

export class ScheduleContentDeliveryDto {
  @IsArray()
  @IsString({ each: true })
  destinationIds!: string[];

  @IsString()
  @MaxLength(64)
  scheduledAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class RescheduleDeliveryDto {
  @IsString()
  @MaxLength(64)
  scheduledAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class AiDraftContentDto {
  @IsString()
  @MaxLength(64)
  contentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  tone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  audience?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  topic?: string;

  @IsOptional()
  @IsString()
  existingBody?: string;
}

export class AiAdaptContentDto {
  @IsString()
  body!: string;

  @IsString()
  @MaxLength(64)
  targetChannel!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  tone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;
}

export class AiImproveContentDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  tone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  audience?: string;
}

export class AiGenerateSubjectsDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  contentType?: string;
}

export class AiSuggestHashtagsDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  industry?: string;
}

export class AiRewriteLengthDto {
  @IsString()
  body!: string;

  @IsIn(CONTENT_REWRITE_ACTIONS)
  action!: (typeof CONTENT_REWRITE_ACTIONS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetChannel?: string;
}

export class AiRecommendChannelsDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  audience?: string;

  @IsArray()
  @IsString({ each: true })
  availableChannels!: string[];
}

export class AiSuggestSendTimeDto {
  @IsString()
  @MaxLength(64)
  contentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  audience?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class AiScoreEmailDto {
  @IsString()
  @MaxLength(500)
  subject!: string;

  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;
}

export class AiSuggestSegmentsDto {
  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  contentType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  existingSegments?: string[];
}

export class AiSuggestIdeasDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  audience?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  recentTopics?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  contentType?: string;
}
