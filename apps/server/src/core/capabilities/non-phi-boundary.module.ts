import { Global, Module } from '@nestjs/common';
import { NonPhiBoundaryService } from './non-phi-boundary.service';

/**
 * E1 CAP-NON-PHI-GUARD (PRE-E1-1): one injectable NonPhiBoundaryService for every
 * person-linked writer (CRM, bookings, lead forms, commerce, KEY memory), so the
 * guard is reached through DI with PrismaService and EventEmitter2 and can record
 * each refusal. Global like PrismaModule and EventBusModule, whose providers it uses.
 */
@Global()
@Module({
  providers: [NonPhiBoundaryService],
  exports: [NonPhiBoundaryService],
})
export class NonPhiBoundaryModule {}
