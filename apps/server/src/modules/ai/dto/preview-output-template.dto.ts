import { IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import type { OutputCategory } from '../ai-quality';

export class PreviewOutputTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  tone!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  formality!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  targetLength!: string;

  @IsArray()
  @IsString({ each: true })
  requiredSections!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customInstructions?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  category!: OutputCategory;
}
