import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleCode } from '../../common/enums/role.enum';
import { AuditService } from './audit.service';

@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Roles(
    RoleCode.ADMIN,
    RoleCode.STATE_HEAD,
    RoleCode.CLUSTER_MANAGER,
    RoleCode.BM,
  )
  @Get('logs')
  listLogs(
    @CurrentUser() user: { id: number; roles: string[] },
    @Query('action') action?: string,
    @Query('limit') limit?: string,
    @Query('page') page?: string,
  ) {
    return this.auditService.listLogs(user, {
      action,
      limit: limit ? Number(limit) : 50,
      page: page ? Number(page) : 1,
    });
  }
}
