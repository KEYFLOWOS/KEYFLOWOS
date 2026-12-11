import { IsObject } from 'class-validator';
import type { RevenueBriefingChase } from '../revenue-briefing.service';

export class CreateBriefingChaseTaskDto {
  @IsObject()
  chase!: RevenueBriefingChase;
}
