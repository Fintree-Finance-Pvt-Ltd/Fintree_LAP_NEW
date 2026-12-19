import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Response } from 'express';
import { Repository } from 'typeorm';
import { hashPassword, verifyPassword } from '../../common/utils/hash.util';
import { AttendanceService } from '../attendance/attendance.service';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { OtpService } from '../otp/otp.service';
import { User } from '../users/entities/user.entity';
import { normalizeMobileNumber } from '../users/users.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuditLog) private readonly auditLogs: Repository<AuditLog>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly attendanceService: AttendanceService,
    private readonly otpService: OtpService,
  ) {}

  async login(dto: LoginDto, response: Response) {
    const mobile = normalizeMobileNumber(dto.mobile);
    const user = await this.users.findOne({
      where: { mobile },
      relations: ['roles', 'roles.permissions', 'country', 'state', 'manager', 'products'],
    });

    if (
      !user ||
      !user.isActive ||
      !(await verifyPassword(dto.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid mobile number or password');
    }

    const lockStatus = await this.attendanceService.checkAndEnforceMissedPunchOutLock(
      Number(user.id),
    );
    if (lockStatus.locked) {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_LOCKED_MISSED_PUNCH_OUT',
        message:
          `Your ID is locked because End Work (punch-out) was missed on ${lockStatus.missedDate}. ` +
          `Please request unlock approval from ${lockStatus.reportingManager?.name || 'your reporting manager / Admin'}.`,
        data: lockStatus,
      });
    }

    const roles = user.roles?.map((role) => role.code) ?? [];
    const permissions = [
      ...new Set(
        user.roles?.flatMap(
          (role) => role.permissions?.map((permission) => permission.code) ?? [],
        ) ?? [],
      ),
    ];

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      mobile: user.mobile,
      email: user.email ?? null,
      roles,
      permissions,
      countryId: user.countryId ? Number(user.countryId) : null,
      stateId: user.stateId ? Number(user.stateId) : null,
      reportingTo: user.reportingTo ? Number(user.reportingTo) : null,
    });

    const refreshToken = await this.jwt.signAsync(
      { sub: user.id, type: 'refresh' },
      {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN'),
      },
    );

    response.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE') === 'true',
      sameSite: 'lax',
    });

    const roleName = user.roles?.[0]?.name ?? 'User';

    return {
      message: `Logged in as ${roleName}`,
      data: {
        accessToken,
        user: {
          id: Number(user.id),
          name: user.name,
          mobile: user.mobile,
          email: user.email ?? null,
          roles,
          permissions,
          countryId: user.countryId ? Number(user.countryId) : null,
          countryName: user.country?.name ?? null,
          stateId: user.stateId ? Number(user.stateId) : null,
          stateName: user.state?.name ?? null,
          reportingTo: user.reportingTo ? Number(user.reportingTo) : null,
          managerName: user.manager?.name ?? null,
          location: user.location ?? null,
          selfieUrl: user.selfieUrl ?? null,
          selfieCapturedAt: user.selfieCapturedAt ?? null,
          products: (user.products ?? [])
            .filter((p) => p.isActive)
            .map((p) => ({ id: Number(p.id), name: p.name, code: p.code })),
        },
      },
    };
  }

  async refreshAccessToken(refreshToken?: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is missing');
    }

    const payload = await this.jwt.verifyAsync(refreshToken, {
      secret: this.config.get('JWT_REFRESH_SECRET'),
    });

    const user = await this.users.findOne({
      where: { id: Number(payload.sub) },
      relations: ['roles', 'roles.permissions'],
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or missing');
    }

    const lockStatus = await this.attendanceService.checkAndEnforceMissedPunchOutLock(
      Number(user.id),
    );
    if (lockStatus.locked) {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_LOCKED_MISSED_PUNCH_OUT',
        message: 'Account locked due to missed punch-out. Reporting manager approval required.',
        data: lockStatus,
      });
    }

    const roles = user.roles?.map((role) => role.code) ?? [];
    const permissions = [
      ...new Set(
        user.roles?.flatMap(
          (role) => role.permissions?.map((permission) => permission.code) ?? [],
        ) ?? [],
      ),
    ];

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      mobile: user.mobile,
      email: user.email ?? null,
      roles,
      permissions,
      countryId: user.countryId ? Number(user.countryId) : null,
      stateId: user.stateId ? Number(user.stateId) : null,
      reportingTo: user.reportingTo ? Number(user.reportingTo) : null,
    });

    return { data: { accessToken } };
  }

  async profile(user: {
    id: number;
    mobile?: string;
    email?: string | null;
    roles: string[];
    permissions: string[];
    countryId?: number | null;
    stateId?: number | null;
    reportingTo?: number | null;
  }) {
    const dbUser = await this.users.findOne({ where: { id: Number(user.id) } });
    return {
      data: {
        ...user,
        name: dbUser?.name ?? null,
        selfieUrl: dbUser?.selfieUrl ?? null,
        selfieCapturedAt: dbUser?.selfieCapturedAt ?? null,
      },
    };
  }

  async sendForgotPasswordOtp(rawMobile: string) {
    const mobile = normalizeMobileNumber(rawMobile);
    const user = await this.users.findOne({ where: { mobile } });
    if (!user || !user.isActive) {
      throw new NotFoundException('No active user found with this mobile number.');
    }

    const result = await this.otpService.sendOtp(mobile);
    return {
      message: result?.message ?? 'OTP sent to your registered mobile number.',
      data: result,
    };
  }

  async resetPasswordWithOtp(
    rawMobile: string,
    otp: string,
    newPassword: string,
  ) {
    const mobile = normalizeMobileNumber(rawMobile);
    const user = await this.users.findOne({ where: { mobile } });
    if (!user || !user.isActive) {
      throw new NotFoundException('No active user found with this mobile number.');
    }

    await this.otpService.verifyOtp(
      mobile,
      otp,
      'User password reset verified via mobile OTP.',
    );

    user.passwordHash = await hashPassword(newPassword);
    user.updatedBy = Number(user.id);
    await this.users.save(user);

    await this.auditLogs.save(
      this.auditLogs.create({
        action: 'PASSWORD_RESET_OTP',
        entityName: 'users',
        entityId: Number(user.id),
        createdBy: Number(user.id),
        snapshot: {
          userId: Number(user.id),
          mobile: user.mobile,
        },
      }),
    );

    return {
      message: 'Password reset successfully. You can now sign in with your new password.',
      data: null,
    };
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.users.findOne({ where: { id: Number(userId) } });
    if (!user || !user.isActive) {
      throw new NotFoundException('User not found.');
    }

    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    user.passwordHash = await hashPassword(newPassword);
    user.updatedBy = Number(user.id);
    await this.users.save(user);

    await this.auditLogs.save(
      this.auditLogs.create({
        action: 'PASSWORD_CHANGED',
        entityName: 'users',
        entityId: Number(user.id),
        createdBy: Number(user.id),
        snapshot: { userId: Number(user.id), mobile: user.mobile },
      }),
    );

    return {
      message: 'Password updated successfully.',
      data: null,
    };
  }
}
