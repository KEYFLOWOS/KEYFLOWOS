import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { validateSocialPostForPlatform } from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SocialConnectionsService } from './social-connections.service';
import { BasePublisher, PublishResult, RecentPost } from './publishers/base-publisher';
import { FacebookPublisher } from './publishers/facebook-publisher';
import { InstagramPublisher } from './publishers/instagram-publisher';
import { LinkedInPublisher } from './publishers/linkedin-publisher';
import { TwitterPublisher } from './publishers/twitter-publisher';
import { TikTokPublisher } from './publishers/tiktok-publisher';

export interface SocialPublisherConnectionInput {
  token?: string | null;
  platformId?: string | null;
  accountName?: string | null;
}

@Injectable()
export class SocialPublishingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SocialConnectionsService) private readonly connectionsService: SocialConnectionsService,
  ) {}

  async listRecentPosts(platform: string, connection: SocialPublisherConnectionInput, limit = 25): Promise<RecentPost[]> {
    const publisher = this.publishers[platform.toUpperCase()];
    if (!publisher) return [];
    return publisher.listRecentPosts(connection, limit);
  }

  private publishers: Record<string, BasePublisher> = {
    FACEBOOK: new FacebookPublisher(),
    INSTAGRAM: new InstagramPublisher(),
    LINKEDIN: new LinkedInPublisher(),
    TWITTER: new TwitterPublisher(),
    TIKTOK: new TikTokPublisher(),
  };

  async publishToChannels(
    businessId: string,
    postId: string,
    channelIds?: string[],
  ): Promise<PublishResult[]> {
    const post = await this.prisma.client.socialPost.findFirst({
      where: { id: postId, businessId, deletedAt: null },
    });

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const allConnections = await this.connectionsService.listConnections(businessId);

    let connections = allConnections.filter((c) => c.status === 'CONNECTED');

    if (channelIds && channelIds.length > 0) {
      connections = connections.filter((c) =>
        channelIds.includes(c.platform) || channelIds.includes(c.id),
      );
    }

    if (connections.length === 0) {
      return [{ platform: 'NONE', success: false, error: 'No matching connected channels found' }];
    }

    const results: PublishResult[] = [];
    const postMediaUrls = (post as { mediaUrls?: string[] }).mediaUrls ?? [];

    for (const connection of connections) {
      const publisher = this.publishers[connection.platform];
      if (!publisher) {
        results.push({
          platform: connection.platform,
          success: false,
          error: `No publisher available for platform: ${connection.platform}`,
        });
        continue;
      }

      // LC-D40a: Deterministic pre-publish platform spec guard (0 AI, fails fast before external HTTP).
      const validation = validateSocialPostForPlatform(connection.platform, post.content, postMediaUrls);
      if (!validation.valid) {
        const errorSummary = validation.issues
          .filter((i) => i.severity === 'error')
          .map((i) => i.message)
          .join(' ');
        results.push({
          platform: connection.platform,
          success: false,
          error: errorSummary || `Post violates ${connection.platform} platform specification`,
        });
        continue;
      }

      const result = await publisher.publish(
        connection,
        post.content,
        postMediaUrls,
      );
      results.push(result);
    }

    const anySuccess = results.some((r) => r.success);
    const usedPlatforms = connections.map((c) => c.platform);
    const firstSuccess = results.find((r) => r.success);
    const firstError = results.find((r) => !r.success);

    await this.prisma.client.socialPost.update({
      where: { id: post.id },
      data: {
        publishResults: results as unknown as Prisma.InputJsonValue,
        channelIds: usedPlatforms,
        status: anySuccess ? 'POSTED' : 'FAILED',
        postedAt: anySuccess ? new Date() : undefined,
        failedAt: anySuccess ? null : new Date(),
        externalPostId: firstSuccess?.platformPostId ?? null,
        externalUrl: firstSuccess?.externalUrl ?? null,
        lastError: anySuccess ? null : firstError?.error ?? null,
      },
    });

    return results;
  }
}
