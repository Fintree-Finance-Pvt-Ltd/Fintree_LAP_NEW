import { IsNotEmpty, IsString, Matches, MinLength } from 'class-validator';

export class ForgotPasswordSendOtpDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[+\d][\d\s\-()]{8,19}$/, {
    message: 'Mobile number must contain 10 to 15 digits.',
  })
  mobile: string;
}

export class ForgotPasswordResetDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[+\d][\d\s\-()]{8,19}$/, {
    message: 'Mobile number must contain 10 to 15 digits.',
  })
  mobile: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, {
    message: 'OTP must be a 6-digit code.',
  })
  otp: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(8)
  currentPassword: string;

  @IsString()
  @MinLength(8)
  newPassword: string;
}
