import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AttendanceService } from '../attendance/attendance.service';
import { SubmitUnlockRequestDto } from '../attendance/dto/unlock-request.dto';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  ChangePasswordDto,
  ForgotPasswordResetDto,
  ForgotPasswordSendOtpDto,
} from './dto/password.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly attendanceService: AttendanceService,
  ) {}

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    return this.auth.login(dto, response);
  }

  @Public()
  @Post('unlock-request')
  submitUnlockRequest(@Body() dto: SubmitUnlockRequestDto) {
    return this.attendanceService.submitUnlockRequest(dto);
  }

  @Public()
  @Post('forgot-password/send-otp')
  sendForgotPasswordOtp(@Body() dto: ForgotPasswordSendOtpDto) {
    return this.auth.sendForgotPasswordOtp(dto.mobile);
  }

  @Public()
  @Post('forgot-password/reset')
  resetPasswordWithOtp(@Body() dto: ForgotPasswordResetDto) {
    return this.auth.resetPasswordWithOtp(dto.mobile, dto.otp, dto.newPassword);
  }

  @Post('change-password')
  changePassword(
    @CurrentUser() user: { id: number },
    @Body() dto: ChangePasswordDto,
  ) {
    return this.auth.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }

  @Public()
  @Post('refresh')
  refresh(@Req() request: Request) {
    return this.auth.refreshAccessToken(request.cookies?.refreshToken);
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie('refreshToken');
    return { data: null, message: 'Logged out' };
  }

  @Get('profile')
  profile(
    @CurrentUser()
    user: {
      id: number;
      mobile?: string;
      email?: string | null;
      roles: string[];
      permissions: string[];
      countryId?: number | null;
      stateId?: number | null;
      reportingTo?: number | null;
    },
  ) {
    return this.auth.profile(user);
  }
}
