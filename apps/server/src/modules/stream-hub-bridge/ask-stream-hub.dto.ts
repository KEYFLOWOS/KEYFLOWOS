import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AskStreamHubDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  question?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  level?: string;
}
