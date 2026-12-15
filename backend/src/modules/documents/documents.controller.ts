
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiTags,
} from '@nestjs/swagger';
import {
  existsSync,
  mkdirSync,
} from 'fs';
import { diskStorage } from 'multer';
import {
  extname,
  resolve,
} from 'path';

import { PERMISSIONS } from '../../common/constants/permissions.constant';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { RequirePunchIn } from '../../common/decorators/require-punch-in.decorator';
import type { Actor } from '../applications/applications.service';
import { DocumentsService } from './documents.service';

const documentUploadDirectory =
  resolve(
    process.cwd(),
    'uploads',
    'documents',
  );

if (
  !existsSync(documentUploadDirectory)
) {
  mkdirSync(documentUploadDirectory, {
    recursive: true,
  });
}

@ApiTags('Documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly service:
      DocumentsService,
  ) { }

  @Post('upload')
  @RequirePunchIn()
  @Permissions(
    PERMISSIONS.DOCUMENT_UPLOAD,
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'applicationId',
        'documentType',
        'file',
      ],
      properties: {
        applicationId: {
          type: 'number',
          example: 25,
        },
        documentType: {
          type: 'string',
          enum: [
            'PAN',
            'AADHAAR',
            'PHOTO',
            'BANK_STATEMENT',
            'PROPERTY_DOCUMENT',
            'INCOME_PROOF',
            'OTHER',
          ],
        },
        documentName: {
          type: 'string',
          example: 'PAN Card',
        },
        documentSource: {
          type: 'string',
          example: 'RM_PORTAL',
        },
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination:
          documentUploadDirectory,

        filename: (
          _request,
          file,
          callback,
        ) => {
          const extension =
            extname(
              file.originalname,
            ).toLowerCase();

          const fileName =
            `${Date.now()}-${Math.round(
              Math.random() * 1e9,
            )}${extension}`;

          callback(null, fileName);
        },
      }),

      limits: {
        fileSize:
          15 * 1024 * 1024,
      },

      fileFilter: (
        _request,
        file,
        callback,
      ) => {
        const allowedMimeTypes = [
          'application/pdf',
          'application/x-pdf',
          'image/jpeg',
          'image/jpg',
          'image/pjpeg',
          'image/png',
          'image/x-png',
          'image/webp',
          'application/octet-stream',
        ];

        const ext = extname(file.originalname || '').toLowerCase();
        const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

        const isMimeAllowed = allowedMimeTypes.includes(
          String(file.mimetype || '').toLowerCase(),
        );
        const isExtAllowed = allowedExtensions.includes(ext);

        if (!isMimeAllowed && !isExtAllowed) {
          return callback(
            new BadRequestException(
              'Only PDF, JPG, JPEG, PNG and WEBP files are allowed',
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  upload(
    @Body('applicationId')
    applicationId: string,

    @Body('documentType')
    documentType: string,

    @Body('documentName')
    documentName: string,

    @Body('documentSource')
    documentSource: string,

    @UploadedFile()
    file: Express.Multer.File,

    @CurrentUser()
    user: Actor,
  ) {
    return this.service.upload(
      {
        applicationId,
        documentType,
        documentName,
        documentSource,
      },
      file,
      user,
    );
  }

@Get('application/:applicationId/all')
findAllByApplication(
  @Param('applicationId', ParseIntPipe)
  applicationId: number,
) {
  return this.service.findAllByApplication(applicationId);
}

@Get('application/:applicationId/customer-photo')

findCustomerPhoto(
  @Param('applicationId', ParseIntPipe)
  applicationId: number,
) {
  return this.service.findCustomerPhoto(applicationId);
}

@Get(':applicationId')

find(
  @Param('applicationId', ParseIntPipe)
  applicationId: number,
) {
  return this.service.findAllByApplication(applicationId);
}

  @Delete(':id')
  @RequirePunchIn()
  @Permissions(
    PERMISSIONS.DOCUMENT_DELETE,
  )
  remove(
    @Param('id', ParseIntPipe)
    id: number,
  ) {
    return this.service.remove(id);
  }
}