import { IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class ResolveRevenueActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  resolution?: string;
}

export class SnoozeRevenueActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  until?: string;

  @IsOptional()
  @IsNumber()
  hours?: number;
}
