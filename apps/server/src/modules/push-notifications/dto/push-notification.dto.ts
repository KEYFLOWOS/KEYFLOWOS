import { Allow, IsOptional, IsString, MaxLength } from 'class-validator';

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export class SubscribePushDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  userId?: string;

  @IsOptional()
  @Allow()
  subscription?: PushSubscriptionInput;
}

export class UnsubscribePushDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  endpoint?: string;
}

export class SendTestPushDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  body?: string;
}
