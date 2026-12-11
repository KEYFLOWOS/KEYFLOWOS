import { IsOptional } from 'class-validator';

export class BuildGoogleSuiteAuthUrlDto {
  @IsOptional()
  services?: unknown;
}
