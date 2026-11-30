import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { GovernanceController } from './governance.controller';
import { GovernanceService } from './governance.service';
import { AuthorityMatrixController } from './authority-matrix.controller';
import { AuthorityMatrixService } from './authority-matrix.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [GovernanceController, AuthorityMatrixController],
  providers: [GovernanceService, AuthorityMatrixService],
  exports: [GovernanceService, AuthorityMatrixService],
})
export class GovernanceModule {}
