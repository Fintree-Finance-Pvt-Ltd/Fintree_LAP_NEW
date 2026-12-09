import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { ApiAuditReportService } from './api-audit-report.service';
import { AuditTelemetryService } from './audit-telemetry.service';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { ApiExecutionLog } from './entities/api-execution-log.entity';
import { AuditLog } from './entities/audit-log.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiExecutionLog, AuditLog]),
    HierarchyModule,
  ],
  controllers: [AuditController],
  providers: [AuditTelemetryService, ApiAuditReportService, AuditService],
  exports: [AuditTelemetryService, ApiAuditReportService, AuditService],
})
export class AuditModule {}
