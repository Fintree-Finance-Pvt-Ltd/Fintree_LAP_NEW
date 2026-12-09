import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        config.get<string>('JWT_ACCESS_SECRET') ?? 'replace_with_access_secret',
    });
  }

  validate(payload: {
    sub: number;
    mobile?: string;
    email?: string | null;
    roles: string[];
    permissions: string[];
    countryId?: number | null;
    stateId?: number | null;
    reportingTo?: number | null;
  }) {
    return {
      id: Number(payload.sub),
      mobile: payload.mobile,
      email: payload.email ?? null,
      roles: payload.roles ?? [],
      permissions: payload.permissions ?? [],
      countryId: payload.countryId ?? null,
      stateId: payload.stateId ?? null,
      reportingTo: payload.reportingTo ?? null,
    };
  }
}
