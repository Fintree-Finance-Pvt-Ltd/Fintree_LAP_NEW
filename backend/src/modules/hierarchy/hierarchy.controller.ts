import {
  Body,
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleCode } from '../../common/enums/role.enum';
import {
  CreateCountryDto,
  CreateStateDto,
  ReassignManagerDto,
  UpdateCountryDto,
  UpdateStateDto,
} from './dto/hierarchy.dto';
import { HierarchyService } from './hierarchy.service';

@Controller('hierarchy')
export class HierarchyController {
  constructor(private readonly hierarchyService: HierarchyService) {}

  @Get('countries')
  async listCountries(
    @Query('includeInactive', new ParseBoolPipe({ optional: true }))
    includeInactive = false,
  ) {
    const countries = await this.hierarchyService.listCountries(includeInactive);
    return { data: countries };
  }

  @Roles(RoleCode.ADMIN)
  @Post('countries')
  async createCountry(@Body() dto: CreateCountryDto) {
    const country = await this.hierarchyService.createCountry(dto);
    return { message: 'Country created successfully.', data: country };
  }

  @Roles(RoleCode.ADMIN)
  @Patch('countries/:id')
  async updateCountry(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCountryDto,
  ) {
    const country = await this.hierarchyService.updateCountry(id, dto);
    return { message: 'Country updated successfully.', data: country };
  }

  @Get('states')
  async listStates(
    @Query('countryId') countryId?: string,
    @Query('includeInactive', new ParseBoolPipe({ optional: true }))
    includeInactive = false,
  ) {
    const parsedCountryId = countryId ? Number(countryId) : undefined;
    const states = await this.hierarchyService.listStates(
      parsedCountryId,
      includeInactive,
    );
    return { data: states };
  }

  @Roles(RoleCode.ADMIN)
  @Post('states')
  async createState(@Body() dto: CreateStateDto) {
    const state = await this.hierarchyService.createState(dto);
    return { message: 'State created successfully.', data: state };
  }

  @Roles(RoleCode.ADMIN)
  @Patch('states/:id')
  async updateState(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStateDto,
  ) {
    const state = await this.hierarchyService.updateState(id, dto);
    return { message: 'State updated successfully.', data: state };
  }

  @Get('reporting-managers')
  async getReportingManagers(
    @Query('roleCode') roleCode = '',
    @Query('stateId') stateId?: string,
    @Query('countryId') countryId?: string,
    @Query('excludeUserId') excludeUserId?: string,
  ) {
    const managers = await this.hierarchyService.getEligibleReportingManagers({
      roleCode,
      stateId: stateId ? Number(stateId) : undefined,
      countryId: countryId ? Number(countryId) : undefined,
      excludeUserId: excludeUserId ? Number(excludeUserId) : undefined,
    });
    return { data: managers };
  }

  @Get('tree')
  async getHierarchyTree(
    @Query('countryId') countryId?: string,
    @Query('stateId') stateId?: string,
  ) {
    const tree = await this.hierarchyService.getHierarchyTree(
      countryId ? Number(countryId) : undefined,
      stateId ? Number(stateId) : undefined,
    );
    return { data: tree };
  }

  @Get('my-team')
  async getMyTeam(@CurrentUser() user: { id: number }) {
    const team = await this.hierarchyService.getTeamForUser(user.id);
    return { data: team };
  }

  @Roles(RoleCode.ADMIN)
  @Post('reassign-manager')
  async reassignManager(
    @Body() dto: ReassignManagerDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.hierarchyService.reassignReportingManager(dto, Number(user.id));
  }
}
