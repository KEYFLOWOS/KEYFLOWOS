import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateEducationProgressDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  lessonId!: string;

  @IsBoolean()
  completed!: boolean;
}
