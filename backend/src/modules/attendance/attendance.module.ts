import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { User } from '../users/entities/user.entity';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { LapAttendanceLocation } from './entities/lap-attendance-location.entity';
import { LapAttendance } from './entities/lap-attendance.entity';
import { UserUnlockRequest } from './entities/user-unlock-request.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LapAttendance,
      LapAttendanceLocation,
      User,
      UserUnlockRequest,
      AuditLog,
    ]),
    HierarchyModule,
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
