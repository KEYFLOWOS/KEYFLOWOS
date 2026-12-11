import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MoveDealStageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  stageId!: string;
}
