import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { MOBILE_SHARE_MAX_FILE_BYTES, MOBILE_SHARE_MAX_FILES } from '@keyflow/shared';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { DataInboxService } from './data-inbox.service';
import {
  CorrectItemDto,
  RejectItemDto,
  ListIngestionItemsQuery,
  MobileShareIntakeDto,
} from './dto/ingestion-item.dto';

interface AuthenticatedUserRequest {
  user?: {
    id?: string;
    email?: string;
    name?: string;
  };
  protocol?: string;
  get?: (header: string) => string | undefined;
}

@Controller('data-inbox/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard, ModuleScopeGuard)
export class DataInboxController {
  constructor(@Inject(DataInboxService) private readonly service: DataInboxService) {}

  @Get('items')
  @RequireModuleScope('operations')
  async listItems(
    @Param('businessId') businessId: string,
    @Query() query: ListIngestionItemsQuery,
  ) {
    return this.service.listItems(businessId, query);
  }

  @Get('items/:itemId')
  @RequireModuleScope('operations')
  async getItem(
    @Param('businessId') businessId: string,
    @Param('itemId') itemId: string,
  ) {
    return this.service.getItem(businessId, itemId);
  }

  @Post('mobile-share')
  @RequireModuleScope('operations', 'write')
  @UseInterceptors(
    FilesInterceptor('files', MOBILE_SHARE_MAX_FILES, {
      storage: memoryStorage(),
      limits: {
        fileSize: MOBILE_SHARE_MAX_FILE_BYTES,
        files: MOBILE_SHARE_MAX_FILES,
      },
    }),
  )
  async ingestMobileShare(
    @Param('businessId') businessId: string,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Body() body: MobileShareIntakeDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('x-keyflow-source') headerSource: string | undefined,
    @Req() req: AuthenticatedUserRequest,
  ) {
    return this.service.ingestMobileShare(businessId, {
      title: body?.title,
      text: body?.text,
      url: body?.url,
      clientCaptureId: body?.clientCaptureId,
      idempotencyKey,
      sourceApp: body?.sourceApp || headerSource,
      actorUserId: req.user?.id,
      actorEmail: req.user?.email,
      actorName: req.user?.name,
      files: (files ?? []).map((f) => ({
        originalname: f.originalname,
        mimetype: f.mimetype,
        buffer: f.buffer,
      })),
    });
  }

  @Get('ios-shortcut-recipe')
  @RequireModuleScope('operations')
  getIosShortcutRecipe(
    @Param('businessId') businessId: string,
    @Req() req: AuthenticatedUserRequest,
  ) {
    const host = req.get?.('host');
    const protocol = req.protocol || 'https';
    const apiBaseUrl =
      process.env.PUBLIC_API_URL || (host ? `${protocol}://${host}` : 'https://api.keyflowos.com');
    return this.service.getIosShortcutRecipe(businessId, apiBaseUrl);
  }

  @Get('email-drop-addresses')
  @RequireModuleScope('operations')
  getEmailDropAddresses(@Param('businessId') businessId: string) {
    return this.service.getEmailDropAddresses(businessId);
  }

  @Post('items/:itemId/approve')
  @RequireModuleScope('operations', 'write')
  async approve(
    @Param('businessId') businessId: string,
    @Param('itemId') itemId: string,
    @Req() req: AuthenticatedUserRequest,
  ) {
    return this.service.approveItem(businessId, itemId, req.user?.id ?? 'user');
  }

  @Post('items/:itemId/reject')
  @RequireModuleScope('operations', 'write')
  async reject(
    @Param('businessId') businessId: string,
    @Param('itemId') itemId: string,
    @Body() body: RejectItemDto,
  ) {
    return this.service.rejectItem(businessId, itemId, body.reason);
  }

  @Post('items/:itemId/correct')
  @RequireModuleScope('operations', 'write')
  async correct(
    @Param('businessId') businessId: string,
    @Param('itemId') itemId: string,
    @Body() body: CorrectItemDto,
  ) {
    return this.service.correctItem(businessId, itemId, body.correctedActions, body.note);
  }
}
