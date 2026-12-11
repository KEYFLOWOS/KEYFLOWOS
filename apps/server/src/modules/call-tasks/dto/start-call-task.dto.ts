import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class StartCallTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  callerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  script?: string;

  @IsOptional()
  @IsBoolean()
  autoGenerateScript?: boolean;
}
