import { IsArray, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export type MarketingSyncProvider = 'mailchimp' | 'klaviyo';

export class PushMarketingContactsDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  provider?: MarketingSyncProvider;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  listId?: string;

  @IsOptional()
  @IsArray()
  contactIds?: string[];

  @IsOptional()
  @IsObject()
  segment?: { tag?: string; status?: string; marketingOptIn?: boolean };
}
