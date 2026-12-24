export interface PublishResult {
  platform: string;
  success: boolean;
  platformPostId?: string;
  externalUrl?: string;
  error?: string;
  publishedAt?: string;
}

export interface RecentPost {
  platform: string;
  platformPostId: string;
  content?: string;
  externalUrl?: string;
  publishedAt?: string;
}

export interface SocialPublisherConnection {
  token?: string | null;
  platformId?: string | null;
  accountName?: string | null;
}

export abstract class BasePublisher {
  abstract platform: string;
  abstract publish(connection: SocialPublisherConnection, content: string, mediaUrls?: string[]): Promise<PublishResult>;
  abstract validateToken(connection: SocialPublisherConnection): Promise<boolean>;

  async listRecentPosts(_connection: SocialPublisherConnection, _limit = 25): Promise<RecentPost[]> {
    return [];
  }
}
