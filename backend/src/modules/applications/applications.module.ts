import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { CustomerProfile } from '../customer-profiles/entities/customer-profile.entity';
import { Document } from '../documents/entities/document.entity';
import { DocumentsModule } from '../documents/documents.module';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { Product } from '../products/entities/product.entity';
import { RolesModule } from '../roles/roles.module';
import { User } from '../users/entities/user.entity';
import { Visit } from '../visits/entities/visit.entity';
import { WorkflowHistory } from '../workflow/entities/workflow-history.entity';
import { WorkflowLog } from '../workflow/entities/workflow-log.entity';
import { Workflow } from '../workflow/entities/workflow.entity';
import { WorkflowModule } from '../workflow/workflow.module';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { Application } from './entities/application.entity';
import { LapPaymentsService } from './lap-payments.service';
@Module({
  imports: [
    WorkflowModule,
    DocumentsModule,
    HierarchyModule,
    RolesModule,
    PermissionsModule,

    TypeOrmModule.forFeature([
      Application,
      Visit,
      Document,
      WorkflowHistory,
      Workflow,
      WorkflowLog,
      AuditLog,
      CustomerProfile,
      Product,
      User,
    ]),
  ],

  controllers: [
    ApplicationsController,
  ],

  providers: [
    ApplicationsService,
    LapPaymentsService,
  ],

  exports: [
    ApplicationsService,
    LapPaymentsService,
  ],
})
export class ApplicationsModule {}
