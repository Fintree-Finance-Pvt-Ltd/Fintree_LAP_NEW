import { BadRequestException, Body, Controller, Delete, Get, Param, Headers, ParseIntPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { existsSync, mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname, resolve } from 'path';
import { PERMISSIONS } from '../../common/constants/permissions.constant';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { RequirePunchIn } from '../../common/decorators/require-punch-in.decorator';

import { Roles } from '../../common/decorators/roles.decorator';
import { RoleCode } from '../../common/enums/role.enum';
import type { Actor } from './applications.service';
import { ApplicationsService } from './applications.service';
import { ReassignLeadsDto } from './dto/reassign-leads.dto';
import { LapPaymentsService } from './lap-payments.service';
import { Public } from 'src/common/decorators/public.decorator';

const leadPhotoDirectory = resolve(process.cwd(), 'uploads', 'lead-photos');
if (!existsSync(leadPhotoDirectory)) {
  mkdirSync(leadPhotoDirectory, { recursive: true });
}
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly service: ApplicationsService,
    private readonly lapPaymentsService: LapPaymentsService,) { }

  @Get()
  findAll(@Query() query: any, @CurrentUser() user: Actor) {
    return this.service.findAll(query, user);
  }

  @Get('search')
  search(@Query('q') q = '', @CurrentUser() user: Actor) {
    return this.service.search(q, user);
  }

  @Get('paginated')
  paginated(@Query() query: any, @CurrentUser() user: Actor) {
    return this.service.findAll(query, user);
  }

  @Post()
  @RequirePunchIn()
  create(@Body() dto: any, @CurrentUser() user: Actor) { return this.service.create(dto, user); }

  // 1. ENDPOINT: POST /applications/draft
  // Used to initialize a brand new lead in the database table with partial data
  @Post('draft')
  @RequirePunchIn()
  draft(@Body() dto: any, @CurrentUser() user: Actor) {
    return this.service.draft(dto, user);
  }

  @Post('submit')
  @RequirePunchIn()
  submit(@Body() dto: any, @CurrentUser() user: Actor) { return this.service.submit(dto, user); }

  // 2. ENDPOINT: POST /applications/submit-draft
  // Used to trigger final validation processing for workflow transitions
  @Post('submit-draft')
  @RequirePunchIn()
  submitDraft(@Body() dto: any, @CurrentUser() user: Actor) {
    return this.service.submitDraft(dto.applicationId, dto, user);
  }

  @Get('mis-report')
  getMisReport(@Query() query: any, @CurrentUser() user: Actor) {
    return this.service.getMisReport(query, user);
  }

  @Post('reassign-leads')
  @Roles(
    RoleCode.ADMIN,
    RoleCode.STATE_HEAD,
    RoleCode.CLUSTER_MANAGER,
    RoleCode.BM,
  )
  reassignLeads(
    @Body() dto: ReassignLeadsDto,
    @CurrentUser() user: Actor,
  ) {
    return this.service.reassignLeads(dto, user);
  }

  @Get(':applicationId')
  findOne(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.findOne(id, user);
  }


  // 3. ENDPOINT: PATCH /applications/:applicationId
  // FIXED: Changed DTO definition type to accept partial fields from the profile schema layout
  @Patch(':applicationId')
  @RequirePunchIn()
  @Permissions(PERMISSIONS.APPLICATION_UPDATE)
  update(
    @Param('applicationId', ParseIntPipe) id: number,
    @Body() dto: any,
    @CurrentUser() user: Actor,
  ) {
    console.log('PATCH controller hit:', id);
    return this.service.update(id, dto, user);
  }

  @Put(':applicationId')
  @RequirePunchIn()
  @Permissions(PERMISSIONS.APPLICATION_UPDATE)
  replace(@Param('applicationId', ParseIntPipe) id: number, @Body() dto: any, @CurrentUser() user: Actor) {
    return this.service.update(id, dto, user);
  }

  @Delete(':applicationId')
  @RequirePunchIn()
  @Permissions(PERMISSIONS.APPLICATION_UPDATE)
  remove(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.remove(id, user);
  }

  @Post(':applicationId/visits')
  @RequirePunchIn()
  @Permissions(PERMISSIONS.VISIT_CREATE)
  addVisit(
    @Param('applicationId', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.service.addVisit(id, body, user);
  }

  @Get(':applicationId/visits') @Permissions(PERMISSIONS.APPLICATION_READ)
  listVisits(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.listVisits(id, user);
  }

  @Post(':applicationId/rm-customer-photo')
  @RequirePunchIn()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: leadPhotoDirectory,
        filename: (req, file, callback) => {
          const ext = (extname(file.originalname) || '.jpg').toLowerCase();
          const appId = req?.params?.applicationId || 'app';
          callback(null, `rm-lead-${appId}-${Date.now()}${ext}`);
        },
      }),
      limits: { fileSize: 8 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.mimetype)) {
          return callback(
            new BadRequestException('Only JPG, PNG, or WEBP photos are allowed.'),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  uploadRmWithCustomerPhoto(
    @Param('applicationId', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { latitude?: string; longitude?: string },
    @CurrentUser() user: Actor,
  ) {
    if (!file) {
      throw new BadRequestException('RM with lead person photo file is required.');
    }
    return this.service.uploadRmWithCustomerPhoto(
      id,
      `uploads/lead-photos/${file.filename}`,
      body,
      user,
    );
  }

  @Post(':applicationId/documents')
  @RequirePunchIn()
  @UseInterceptors(FileInterceptor('file'))
  @Permissions(PERMISSIONS.DOCUMENT_UPLOAD)
  addDocument(@Param('applicationId', ParseIntPipe) id: number, @Body('documentType') documentType: string, @UploadedFile() file: Express.Multer.File, @CurrentUser() user: Actor) { return this.service.addDocument(id, documentType, file, user); }

  @Get(':applicationId/documents') @Permissions(PERMISSIONS.APPLICATION_READ)
  listDocuments(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.listDocuments(id, user);
  }

  @Post(':applicationId/transitions')
  @RequirePunchIn()
  @Permissions(PERMISSIONS.APPLICATION_TRANSITION)
  transition(@Param('applicationId', ParseIntPipe) id: number, @Body() dto: any, @CurrentUser() user: Actor) { return this.service.transition(id, dto, user); }

  @Get(':applicationId/workflow-history')
  workflowHistory(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.workflowHistory(id, user);
  }

  @Get(':applicationId/workflow')
  workflowStatus(@Param('applicationId', ParseIntPipe) id: number, @CurrentUser() user: Actor) {
    return this.service.workflowStatus(id, user);
  }

  @Post(':applicationId/workflow')
  @RequirePunchIn()
  recordWorkflowStep(@Param('applicationId', ParseIntPipe) id: number, @Body() dto: any, @CurrentUser() user: Actor) { return this.service.recordWorkflowStep(id, dto, user); }

  @Post(':id/submit-to-bm')
  @RequirePunchIn()
  submitToBm(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: Actor,
  ) {
    return this.service.submitToBm(id, user);
  }

  @Post(':id/submit-to-cm')
  submitToCm(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: Actor,
  ) {
    return this.service.submitToCm(id, user);
  }

  @Post(':id/submit-to-credit')
  submitToCredit(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.service.submitToCredit(id, body, user);
  }

  @Post(':id/easebuzz/create-link')
  createEasebuzzPaymentLink(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.lapPaymentsService.createPaymentLink(
      id,
      body,
      user,
    );
  }
  @Public()
  @Post('easebuzz/webhook')
  async handleEasebuzzWebhook(
    @Body() body: any,
    @Headers() headers: any,
  ) {
    return this.lapPaymentsService.handleEasebuzzWebhook(
      body,
      headers,
    );
  }



}