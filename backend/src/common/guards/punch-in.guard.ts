import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AttendanceService } from '../../modules/attendance/attendance.service';
import { REQUIRE_PUNCH_IN_KEY } from '../decorators/require-punch-in.decorator';
import { RoleCode } from '../enums/role.enum';

@Injectable()
export class PunchInGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly attendanceService: AttendanceService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_PUNCH_IN_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const request = context.switchToHttp().getRequest();
    const user = request?.user;
    if (!user?.id) return true;

    const roles: string[] = Array.isArray(user.roles)
      ? user.roles.map((r: string) => String(r).toUpperCase())
      : [];

    if (!roles.includes(RoleCode.RM) || roles.includes(RoleCode.ADMIN)) {
      return true;
    }

    const lockState = await this.attendanceService.checkAndEnforceMissedPunchOutLock(
      Number(user.id),
    );
    if (lockState.locked) {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_LOCKED_MISSED_PUNCH_OUT',
        message:
          `Your ID is locked due to missed punch-out on ${lockState.missedDate}. ` +
          'Please take approval from your reporting manager to unlock.',
        data: lockState,
      });
    }

    const status = await this.attendanceService.hasActivePunchInToday(
      Number(user.id),
    );

    if (!status.punchedIn) {
      throw new ForbiddenException({
        errorCode: 'PUNCH_IN_REQUIRED',
        message: 'Please punch in (Start Work) before starting any RM work.',
      });
    }

    if (status.ended) {
      throw new ForbiddenException({
        errorCode: 'WORK_DAY_ENDED',
        message: 'Your work day has ended. You cannot perform RM actions until tomorrow.',
      });
    }

    return true;
  }
}
