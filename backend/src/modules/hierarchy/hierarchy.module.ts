import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { User } from '../users/entities/user.entity';
import { Country } from './entities/country.entity';
import { State } from './entities/state.entity';
import { HierarchyController } from './hierarchy.controller';
import { HierarchyService } from './hierarchy.service';

@Module({
  imports: [TypeOrmModule.forFeature([Country, State, User, AuditLog])],
  controllers: [HierarchyController],
  providers: [HierarchyService],
  exports: [HierarchyService, TypeOrmModule],
})
export class HierarchyModule {}
