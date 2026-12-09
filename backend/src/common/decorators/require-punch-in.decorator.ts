import { SetMetadata } from '@nestjs/common';

export const REQUIRE_PUNCH_IN_KEY = 'requirePunchIn';
export const RequirePunchIn = () => SetMetadata(REQUIRE_PUNCH_IN_KEY, true);
