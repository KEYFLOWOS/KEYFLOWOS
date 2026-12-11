import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BookingsAiSearchDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  query!: string;
}
