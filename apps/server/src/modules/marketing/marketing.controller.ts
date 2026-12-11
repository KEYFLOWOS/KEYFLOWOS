import { Controller, Get, Post, Patch, Delete, Inject, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { MarketingCampaignService } from './marketing-campaign.service';
import { HiddenModuleWrites } from '../../core/auth/hidden-module-writes.decorator';
import { CreateMarketingCampaignDto, UpdateMarketingCampaignDto } from './dto/marketing-campaign.dto';

@HiddenModuleWrites('marketing', 'content')
@Controller('marketing/businesses/:businessId')
@UseGuards(AuthGuard, BusinessGuard)
export class MarketingController {
  constructor(@Inject(MarketingCampaignService) private readonly campaigns: MarketingCampaignService) {}

  @Get('campaigns')
  async listCampaigns(@Param('businessId') businessId: string) {
    return this.campaigns.list(businessId);
  }

  @Post('campaigns')
  async createCampaign(@Param('businessId') businessId: string, @Body() body: CreateMarketingCampaignDto) {
    return this.campaigns.create(businessId, body);
  }

  @Patch('campaigns/:id')
  async updateCampaign(@Param('businessId') businessId: string, @Param('id') id: string, @Body() body: UpdateMarketingCampaignDto) {
    return this.campaigns.update(businessId, id, body);
  }

  @Delete('campaigns/:id')
  async deleteCampaign(@Param('businessId') businessId: string, @Param('id') id: string) {
    return this.campaigns.delete(businessId, id);
  }
}
