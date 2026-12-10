import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class ImportGoogleContactsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  accessToken!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  refreshToken?: string;
}
