import { IsArray, IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateOmnichannelTriggerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  channel!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  eventType!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsObject()
  condition!: Record<string, unknown>;

  @IsArray()
  actions!: Record<string, unknown>[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
