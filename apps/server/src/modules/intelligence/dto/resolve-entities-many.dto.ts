import { IsArray } from 'class-validator';
import type { EntityResolutionInput } from '../entity-resolver.service';

export class ResolveEntitiesManyDto {
  @IsArray()
  entities!: EntityResolutionInput[];
}
