import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class SaveConnectorCredentialsDto {
  @IsOptional()
  @IsObject()
  values?: Record<string, string>;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  accountLabel?: string;
}
