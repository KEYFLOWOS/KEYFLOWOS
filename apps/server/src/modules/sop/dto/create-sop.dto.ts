import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateSopDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50000)
  body!: string;
}
