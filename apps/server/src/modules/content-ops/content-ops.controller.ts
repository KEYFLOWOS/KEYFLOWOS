import {
  Controller,
  Post,
  Get,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
  Inject,
} from '@nestjs/common';
import { Request as ExpressRequest } from 'express';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard, RequireModuleScope } from '../../core/auth/module-scope.guard';
import { assertMemberModuleLevel, type ModuleLevelActor } from '../../core/auth/member-module-level';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RateLimit } from '../../core/decorators/rate-limit.decorator';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { ContentRequestService } from './content-request.service';
import { ContentDeliveryService } from './content-delivery.service';
import { ContentInvoiceService } from './content-invoice.service';
import { CreateContentRequestDto } from './dto/create-content-request.dto';
import { UpdateContentRequestDto } from './dto/update-content-request.dto';
import { ContentReviewDto } from './dto/content-review.dto';
import { UploadDeliverablesDto } from './dto/upload-deliverables.dto';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';

@HiddenModuleWrites('content', 'content')
@Controller()
@UseGuards(AuthGuard, BusinessGuard, RateLimitGuard)
export class ContentOpsController {
  constructor(
    @Inject(ContentRequestService) private readonly contentRequests: ContentRequestService,
    @Inject(ContentDeliveryService) private readonly delivery: ContentDeliveryService,
    @Inject(ContentInvoiceService) private readonly contentInvoice: ContentInvoiceService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Post('businesses/:businessId/content-requests')
  @RateLimit(20, 60_000)
  async create(
    @Param('businessId') businessId: string,
    @Body() body: CreateContentRequestDto,
    @Request() req: ExpressRequest & { user?: { id: string } },
  ) {
    return this.contentRequests.createRequest({
      businessId,
      requestedBy: req.user?.id ?? 'system',
      source: body.source,
      contentTypes: body.contentTypes,
      businessGoal: body.businessGoal,
      targetAudience: body.targetAudience,
      offer: body.offer,
      productOrService: body.productOrService,
      branch: body.branch,
      tone: body.tone,
      dueDate: body.dueDate,
      priority: body.priority,
      requiredInputs: body.requiredInputs,
      attachedAssetIds: body.attachedAssetIds,
      approvalRequired: body.approvalRequired,
    });
  }

  @Get('businesses/:businessId/content-requests')
  @RateLimit(60, 60_000)
  async list(
    @Param('businessId') businessId: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.contentRequests.listForBusiness(businessId, {
      status,
      limit: limit ? parseInt(limit, 10) : undefined,
      offset: offset ? parseInt(offset, 10) : undefined,
    });
  }

  @Get('businesses/:businessId/content-requests/pipeline')
  @RateLimit(60, 60_000)
  async pipeline(@Param('businessId') businessId: string) {
    return this.contentRequests.getPipeline(businessId);
  }

  @Get('businesses/:businessId/content-requests/:requestId')
  @RateLimit(60, 60_000)
  async getById(
    @Param('requestId') requestId: string,
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.getById(requestId, businessId);
  }

  @Patch('businesses/:businessId/content-requests/:requestId')
  @RateLimit(20, 60_000)
  async update(
    @Param('requestId') requestId: string,
    @Body() body: UpdateContentRequestDto,
    @Request() req?: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.updateRequest(requestId, body, req?.user?.id, businessId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/submit')
  @RateLimit(20, 60_000)
  async submit(
    @Param('requestId') requestId: string,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.submitRequest(requestId, req.user?.id ?? 'system', businessId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/assign')
  @RateLimit(20, 60_000)
  async assign(
    @Param('requestId') requestId: string,
    @Body() body: { teamMemberIds: string[] },
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.assignRequest(requestId, body.teamMemberIds, req.user?.id ?? 'system', businessId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/start-production')
  @RateLimit(20, 60_000)
  async startProduction(
    @Param('requestId') requestId: string,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.startProduction(requestId, req.user?.id ?? 'system', businessId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/submit-for-review')
  @RateLimit(20, 60_000)
  async submitForReview(
    @Param('requestId') requestId: string,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Body() body: { comment?: string },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.submitForReview(requestId, req.user?.id ?? 'system', body.comment, businessId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/review')
  @RateLimit(20, 60_000)
  async review(
    @Param('requestId') requestId: string,
    @Body() body: ContentReviewDto,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.reviewContent(
      requestId,
      body.action,
      req.user?.id ?? 'system',
      body.comment,
      businessId,
    );
  }

  @Post('businesses/:businessId/content-requests/:requestId/upload-deliverables')
  @RateLimit(20, 60_000)
  async uploadDeliverables(
    @Param('requestId') requestId: string,
    @Body() body: UploadDeliverablesDto,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.uploadDeliverables(
      requestId,
      body.fileIds,
      body.folderId,
      req.user?.id ?? 'system',
      businessId,
    );
  }

  @Post('businesses/:businessId/content-requests/:requestId/deliver')
  @RateLimit(20, 60_000)
  async deliver(
    @Param('requestId') requestId: string,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.deliverRequest(requestId, req.user?.id ?? 'system', businessId);
  }

  /**
   * SWP-CENSUS-HIDDEN review repair (SEC-HID-2): this writes an Invoice (ContentInvoiceService ->
   * CommerceService.createInvoice), and every other door that creates one needs revenue write (D-146; revenue-auth,
   * invoice-create contract). The handler declares it, so the class gate's content write is not its scope, and the
   * content write it also needs (it bills a content request) is checked here first.
   */
  @RequireModuleScope('revenue', 'write')
  @Post('businesses/:businessId/content-requests/:requestId/generate-invoice')
  @RateLimit(20, 60_000)
  async generateInvoice(
    @Param('businessId') businessId: string,
    @Param('requestId') requestId: string,
    @Request() req?: { user?: ModuleLevelActor },
  ) {
    await assertMemberModuleLevel(this.prisma, businessId, req?.user, 'content', 'write');
    return this.contentInvoice.generateInvoiceFromDelivery(requestId, businessId);
  }

  @Delete('businesses/:businessId/content-requests/:requestId')
  @RateLimit(20, 60_000)
  async cancel(
    @Param('requestId') requestId: string,
    @Request() req: ExpressRequest & { user?: { id: string } },
    @Param('businessId') businessId?: string,
  ) {
    return this.contentRequests.cancelRequest(requestId, req.user?.id ?? 'system', businessId);
  }

  // --- Drive integration ---

  @Post('businesses/:businessId/content-requests/:requestId/drive-folder')
  @RateLimit(10, 60_000)
  async createDriveFolder(
    @Param('businessId') businessId: string,
    @Param('requestId') requestId: string,
    @Body() body: { parentFolderId?: string },
  ) {
    const request = await this.contentRequests.getById(requestId, businessId);
    return this.delivery.createFolder(businessId, requestId, request.businessGoal, body.parentFolderId);
  }

  @Post('businesses/:businessId/content-requests/:requestId/drive-doc')
  @RateLimit(10, 60_000)
  async createDriveDoc(
    @Param('businessId') businessId: string,
    @Param('requestId') requestId: string,
    @Body() body: { title: string },
  ) {
    await this.contentRequests.getById(requestId, businessId);
    return this.delivery.createDoc(businessId, requestId, body.title);
  }

  @Get('businesses/:businessId/content-requests/:requestId/delivery-status')
  @RateLimit(60, 60_000)
  async deliveryStatus(
    @Param('requestId') requestId: string,
    @Param('businessId') businessId?: string,
  ) {
    await this.contentRequests.getById(requestId, businessId);
    return this.delivery.getDeliveryStatus(requestId);
  }

  /**
   * IA-012 R7 (R6B-C5 / R6B-S7, D-385 R2): list designated content approvers
   * (active OWNERs + owner-named members).
   */
  @UseGuards(ModuleScopeGuard)
  @RequireModuleScope('content', 'read')
  @Get('businesses/:businessId/content-approvers')
  @RateLimit(60, 60_000)
  async getContentApprovers(@Param('businessId') businessId: string) {
    return this.contentRequests.getContentApprovers(businessId);
  }

  /**
   * IA-012 R7 (R6B-C5 / R6B-S7, D-385 R2): owner-only designation of content approvers
   * (writes Business.metaData.contentOps.approverUserIds under lockBusinessMeta;
   * active Membership.role === 'OWNER' only, no SUPER_ADMIN bypass).
   */
  @Put('businesses/:businessId/content-approvers')
  @RateLimit(20, 60_000)
  async setContentApprovers(
    @Param('businessId') businessId: string,
    @Body() body: { userIds: string[] },
    @Request() req: ExpressRequest & { user?: { id: string } },
  ) {
    return this.contentRequests.setContentApprovers(businessId, req.user?.id ?? '', body?.userIds ?? []);
  }
}
