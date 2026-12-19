import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PERMISSIONS } from '../../common/constants/permissions.constant';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { Actor } from '../applications/applications.service';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Permissions(PERMISSIONS.REPORTS_READ)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  getSummary(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getSummaryReport(query, user);
  }

  @Get('cases')
  getCases(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getCasesReport(query, user);
  }

  @Get('user-work')
  getUserWork(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getUserWorkReport(query, user);
  }

  @Get('locks')
  getLocks(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getLocksReport(query, user);
  }

  @Get('bm-partner')
  getBmPartner(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getBmPartnerReport(query, user);
  }

  @Get('hub-spoke')
  getHubSpoke(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getHubSpokeReport(query, user);
  }

  @Get('field-visits')
  getFieldVisits(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getFieldVisitsReport(query, user);
  }

  @Get('aging-sla')
  getAgingSla(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getAgingSlaReport(query, user);
  }

  @Get('claims-leaves')
  getClaimsLeaves(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getClaimsLeavesReport(query, user);
  }

  @Get('team-access')
  getTeamAccess(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getTeamAccessReport(query, user);
  }

  @Get('scorecard')
  getScorecard(
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.getScorecardAndLeaderboard(query, user);
  }

  @Post('targets')
  upsertTarget(
    @Body() body: Record<string, any>,
    @CurrentUser() user: Actor,
  ) {
    return this.reportsService.upsertMonthlyTarget(body, user);
  }

  @Get('export')
  async exportCsv(
    @Query('tab') tab: string,
    @Query() query: Record<string, any>,
    @CurrentUser() user: Actor,
    @Res() res: Response,
  ) {
    const { filename, csv } = await this.reportsService.exportReportCsv(
      tab,
      query,
      user,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  }
}
