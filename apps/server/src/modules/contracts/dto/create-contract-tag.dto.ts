import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateContractTagDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  color?: string;
}
