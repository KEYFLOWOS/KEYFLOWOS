import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RequestBusinessGdprDeleteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmSlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ConfirmBusinessGdprDeleteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmSlug?: string;
}

export class CancelBusinessGdprDeleteDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
