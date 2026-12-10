import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateLivekitVoiceSessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  identity?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  roomName?: string;
}
