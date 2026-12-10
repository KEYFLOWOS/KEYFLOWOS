import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class RequestUploadUrlDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  businessId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  size?: number;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  contentType?: string;
}
