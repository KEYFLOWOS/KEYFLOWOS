import { IsArray, IsString } from 'class-validator';

export class AssetTagsDto {
  @IsArray()
  @IsString({ each: true })
  tags!: string[];
}
