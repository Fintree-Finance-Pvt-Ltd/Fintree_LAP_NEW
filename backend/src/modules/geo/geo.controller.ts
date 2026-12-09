import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';

import { RequirePunchIn } from '../../common/decorators/require-punch-in.decorator';
import { GeoService } from './geo.service';

@Controller('applications')
export class GeoController {
  constructor(
    private readonly geoService: GeoService,
  ) {}

  @Get('geo/reverse-geocode')
  reverseGeocode(
    @Query('lat') latitude?: string,
    @Query('lng') longitude?: string,
  ) {
    return this.geoService.reverseGeocode(
      latitude,
      longitude,
    );
  }

  @Post(':applicationId/geo-location')
  @RequirePunchIn()
  saveLiveLocation(
    @Param('applicationId', ParseIntPipe)
    applicationId: number,
    @Body()
    body: {
      locationType?: string;
      latitude?: number | string;
      longitude?: number | string;
      accuracyMeters?: number | string;
      gpsAddress?: string;
    },
  ) {
    return this.geoService.saveLiveLocation(
      applicationId,
      body,
    );
  }

  @Get(':applicationId/geo-locations')
  getLiveLocations(
    @Param('applicationId', ParseIntPipe)
    applicationId: number,
  ) {
    return this.geoService.getLiveLocations(
      applicationId,
    );
  }
}