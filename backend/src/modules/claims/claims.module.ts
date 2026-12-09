import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { ClaimsController } from './claims.controller';
import { ClaimsService } from './claims.service';
import { LapClaim } from './entities/lap-claim.entity';
import { User } from '../users/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([LapClaim, User, AuditLog]), HierarchyModule],
  controllers: [ClaimsController],
  providers: [ClaimsService],
  exports: [ClaimsService],
})
export class ClaimsModule {}
