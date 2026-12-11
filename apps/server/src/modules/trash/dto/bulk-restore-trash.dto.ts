import { IsOptional } from 'class-validator';

export class BulkRestoreTrashDto {
  @IsOptional()
  ids?: unknown;
}
