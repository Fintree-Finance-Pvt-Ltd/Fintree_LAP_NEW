import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { Actor } from '../applications/applications.service';
import { DashboardsService } from './dashboards.service';

@ApiTags('Dashboards')
@ApiBearerAuth()
@Controller()
export class DashboardsController {
  constructor(private readonly service: DashboardsService) {}

  @Get('rm/dashboard')
  rm(@CurrentUser() user: Actor) {
    return this.service.rm(user);
  }

  @Get('dashboards/overview')
  overview(@CurrentUser() user: Actor) {
    return this.service.getOverview(user);
  }
}
