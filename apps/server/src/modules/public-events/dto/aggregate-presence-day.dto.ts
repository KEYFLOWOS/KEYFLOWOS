import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AggregatePresenceDayDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  day?: string;
}
