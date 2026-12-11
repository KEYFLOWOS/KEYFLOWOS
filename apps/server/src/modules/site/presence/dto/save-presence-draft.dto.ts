import { Allow } from 'class-validator';

export class SavePresenceDraftDto {
  @Allow()
  payload: unknown;
}
