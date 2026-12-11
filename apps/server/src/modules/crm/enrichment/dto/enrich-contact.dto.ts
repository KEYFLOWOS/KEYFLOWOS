import { IsBoolean, IsOptional } from 'class-validator';

export class EnrichContactDto {
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}
