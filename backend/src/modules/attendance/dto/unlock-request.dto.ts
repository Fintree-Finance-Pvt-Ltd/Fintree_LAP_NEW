import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class SubmitUnlockRequestDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[+\d][\d\s\-()]{8,19}$/, {
    message: 'Mobile number must contain 10 to 15 digits.',
  })
  mobile: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UnlockDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  remarks?: string;
}
