import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AttendanceService } from './attendance.service';
import { EndWorkDto } from './dto/end-work.dto';
import { StartWorkDto } from './dto/start-work.dto';
import { TrackLocationDto } from './dto/track-location.dto';
import { UnlockDecisionDto } from './dto/unlock-request.dto';

@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('today-status')
  async getTodayStatus(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
  ) {
    return this.attendanceService.getTodayStatus(user.id);
  }

  @Post('start-work')
  async startWork(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Body() dto: StartWorkDto,
  ) {
    return this.attendanceService.startWork(user.id, dto);
  }

  @Post('track-location')
  async trackLocation(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Body() dto: TrackLocationDto,
  ) {
    return this.attendanceService.trackLocation(user.id, dto);
  }

  @Post('end-work')
  async endWork(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Body() dto: EndWorkDto,
  ) {
    return this.attendanceService.endWork(user.id, dto);
  }

  @Get('route/:attendanceId')
  async getRoute(
    @Param('attendanceId', ParseIntPipe) attendanceId: number,
  ) {
    return this.attendanceService.getAttendanceRoute(attendanceId);
  }

  @Get('my-history')
  async getMyHistory(
    @CurrentUser() user: { id: number; email: string; roles: string[] },
    @Query('limit') limit?: string,
    @Query('month') month?: string,
  ) {
    const take = limit ? parseInt(limit, 10) : 100;
    return this.attendanceService.getMyHistory(user.id, take, month);
  }

  @Get('todays-map')
  async getTodaysMap(
    @CurrentUser() user: { id: number; roles: string[] },
    @Query('date') date?: string,
  ) {
    return this.attendanceService.getTodaysMapData(date, user);
  }

  @Get('all')
  async getAll(
    @CurrentUser() user: { id: number; roles: string[] },
    @Query('date') date?: string,
    @Query('month') month?: string,
    @Query('userId') userId?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('page') page?: string,
  ) {
    return this.attendanceService.getAllAttendance({
      date,
      month,
      userId: userId ? parseInt(userId, 10) : undefined,
      search,
      limit: limit ? parseInt(limit, 10) : 100,
      page: page ? parseInt(page, 10) : 1,
      actor: user,
    });
  }

  @Get('unlock-requests/pending')
  async getPendingUnlockRequests(
    @CurrentUser() user: { id: number; roles: string[] },
  ) {
    const data = await this.attendanceService.getUnlockRequestsForApprover(
      user,
      'PENDING',
    );
    return { data };
  }

  @Get('unlock-requests/history')
  async getUnlockAuditTrail(
    @CurrentUser() user: { id: number; roles: string[] },
    @Query('status') status?: string,
  ) {
    const data = await this.attendanceService.getUnlockRequestsForApprover(
      user,
      status,
    );
    return { data };
  }

  @Post('unlock-requests/:id/approve')
  async approveUnlockRequest(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number; roles: string[] },
    @Body() body: UnlockDecisionDto,
  ) {
    return this.attendanceService.decideUnlockRequest(
      id,
      'APPROVED',
      user,
      body?.remarks,
    );
  }

  @Post('unlock-requests/:id/reject')
  async rejectUnlockRequest(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number; roles: string[] },
    @Body() body: UnlockDecisionDto,
  ) {
    return this.attendanceService.decideUnlockRequest(
      id,
      'REJECTED',
      user,
      body?.remarks,
    );
  }
}


