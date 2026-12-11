import { IsArray, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AssignContentRequestDto {
  @IsArray()
  @IsString({ each: true })
  teamMemberIds!: string[];
}

export class SubmitContentReviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class MoveContentFolderDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  parentFolderId?: string;
}

export class RenameContentItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;
}
