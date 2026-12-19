import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Application } from '../applications/entities/application.entity';
import { HierarchyModule } from '../hierarchy/hierarchy.module';
import { UserMonthlyTarget } from '../reports/entities/user-monthly-target.entity';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Application, UserMonthlyTarget]),
    HierarchyModule,
  ],
  controllers: [DashboardsController],
  providers: [DashboardsService],
})
export class DashboardsModule {}
