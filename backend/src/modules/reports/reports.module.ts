import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/entities/application.entity';
import { LapAttendance } from '../attendance/entities/lap-attendance.entity';
import { UserUnlockRequest } from '../attendance/entities/user-unlock-request.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { LapClaim } from '../claims/entities/lap-claim.entity';
import { Document } from '../documents/entities/document.entity';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { LapLeave } from '../leaves/entities/lap-leave.entity';
import { Partner } from '../partners/entities/partner.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { Visit } from '../visits/entities/visit.entity';
import { UserMonthlyTarget } from './entities/user-monthly-target.entity';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Application,
      User,
      LapAttendance,
      UserUnlockRequest,
      Visit,
      Document,
      AuditLog,
      Product,
      Partner,
      LapClaim,
      LapLeave,
      UserMonthlyTarget,
    ]),
    HierarchyModule,
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
