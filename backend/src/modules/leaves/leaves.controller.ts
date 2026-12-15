import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleCode } from '../../common/enums/role.enum';
import {
  ApplyLeaveDto,
  ApproveLeaveDto,
  QueryLeavesDto,
  RejectLeaveDto,
} from './dto/leaves.dto';
import { LeavesService } from './leaves.service';

@Controller('leaves')
export class LeavesController {
  constructor(private readonly leavesService: LeavesService) {}

  /**
   * Apply for leave (Any authenticated user)
   */
  @Post('apply')
  async applyLeave(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Body() dto: ApplyLeaveDto,
  ) {
    return this.leavesService.applyLeave(user.id, dto);
  }

  /**
   * Get logged-in user's leave history
   */
  @Get('my-leaves')
  async getMyLeaves(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Query() query: QueryLeavesDto,
  ) {
    return this.leavesService.getMyLeaves(user.id, query);
  }

  /**
   * Cancel pending leave application
   */
  @Post(':id/cancel')
  async cancelLeave(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.leavesService.cancelLeave(id, user.id);
  }

  /**
   * Get approved leaves for Attendance Calendar integration
   */
  @Get('calendar-leaves')
  async getCalendarLeaves(
    @CurrentUser() user: { id: number; email?: string | null; roles: string[] },
    @Query('userId') queryUserId?: string,
    @Query('month') month?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const parsedUid =
      queryUserId && !isNaN(parseInt(queryUserId, 10))
        ? parseInt(queryUserId, 10)
        : undefined;
    return this.leavesService.getApprovedLeavesForCalendar(
      user,
      parsedUid,
      month,
      startDate,
      endDate,
    );
  }

  @Get('stats')
  async getLeaveStats(
    @CurrentUser() user: { id: number; email?: string | null; roles: string[] },
    @Query('userId') queryUserId?: string,
    @Query('scope') scope?: string,
    @Query('month') month?: string,
  ) {
    return this.leavesService.getLeaveStats(user, queryUserId, scope, month);
  }

  /**
   * Admin / Reporting Manager: View leave applications in scope
   */
  @Get('admin/all')
  @Roles(
    RoleCode.ADMIN,
    RoleCode.STATE_HEAD,
    RoleCode.CLUSTER_MANAGER,
    RoleCode.BM,
  )
  async getAllLeaves(
    @Query() query: QueryLeavesDto,
    @CurrentUser() user: { id: number; roles: string[] },
  ) {
    return this.leavesService.getAllLeaves(query, user);
  }

  /**
   * Admin / Reporting Manager: Approve leave request
   */
  @Post('admin/:id/approve')
  @Roles(
    RoleCode.ADMIN,
    RoleCode.STATE_HEAD,
    RoleCode.CLUSTER_MANAGER,
    RoleCode.BM,
  )
  async approveLeave(
    @CurrentUser() user: { id: number; email?: string | null; roles: string[] },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ApproveLeaveDto,
  ) {
    return this.leavesService.approveLeave(id, user.id, dto, user);
  }

  /**
   * Admin / Reporting Manager: Reject leave request
   */
  @Post('admin/:id/reject')
  @Roles(
    RoleCode.ADMIN,
    RoleCode.STATE_HEAD,
    RoleCode.CLUSTER_MANAGER,
    RoleCode.BM,
  )
  async rejectLeave(
    @CurrentUser() user: { id: number; email?: string | null; roles: string[] },
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RejectLeaveDto,
  ) {
    return this.leavesService.rejectLeave(id, user.id, dto, user);
  }
}
