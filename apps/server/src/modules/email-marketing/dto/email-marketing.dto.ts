import { Allow, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateEmailCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  subject!: string;

  @IsString()
  @IsNotEmpty()
  body!: string;

  @IsOptional()
  @Allow()
  segmentFilter?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduledAt?: string;
}

export class UpdateEmailCampaignDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  subject?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @Allow()
  segmentFilter?: unknown;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  scheduledAt?: string;
}

export class ScheduleEmailCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  scheduledAt!: string;
}
