import { Allow, IsArray, IsNotEmpty, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export interface SocialWebhookEntry {
  id?: string | number;
  messaging?: Array<{ recipient?: { id?: string | number } }>;
}

export class SharedSocialWebhookDto {
  @IsOptional()
  @IsArray()
  @Allow()
  entry?: SocialWebhookEntry[];
}

export class PublishSocialPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mediaUrls?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channelIds?: string[];
}

export class ScheduleSocialPostDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mediaUrls?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channelIds?: string[];

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  scheduleAt!: string;
}

export class CreateSocialDraftDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mediaUrls?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduledFor?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channelIds?: string[];
}

export class UpdateSocialPostDto {
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  content?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(64)
  scheduledAt?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channelIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  mediaUrls?: string[];
}

export class PublishExistingSocialPostDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channelIds?: string[];
}

export class SocialOAuthExchangeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  state!: string;
}

export class ManualSocialConnectDto {
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  token?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  platformId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  accountName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  expiresAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  scopes?: string;
}
