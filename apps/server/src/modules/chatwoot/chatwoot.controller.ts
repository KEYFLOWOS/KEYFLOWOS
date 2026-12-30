import { Body, Controller, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ChatwootService } from './chatwoot.service';
import { Public } from '../../core/auth/public.decorator';
import { PublicRateLimit, PublicRateLimitGuard } from '../../core/guards/public-rate-limit.guard';

@Controller('chatwoot')
@UseGuards(PublicRateLimitGuard)
export class ChatwootController {
  constructor(private readonly chatwoot: ChatwootService) {}

  /**
   * Agent-bot webhook receiver. Public by necessity (Chatwoot cannot send
   * user JWTs), so authentication is a shared secret verified fail-closed in
   * the service (prefer `x-chatwoot-webhook-secret` header so secrets stay out
   * of access logs; `:secret` path param remains supported for backward
   * compatibility). Responds immediately and processes async so slow LLM
   * replies never time out Chatwoot's webhook retry.
   */
  @Public('Chatwoot webhook verified via shared secret header or path parameter')
  @PublicRateLimit(120, 60_000)
  @Post('webhook/:secret')
  @HttpCode(202)
  async webhook(
    @Param('secret') pathSecret: string,
    @Headers('x-chatwoot-webhook-secret') headerSecret: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const providedSecret = typeof headerSecret === 'string' && headerSecret.length > 0 ? headerSecret : pathSecret;
    this.chatwoot.assertWebhookSecret(providedSecret);
    void this.chatwoot.handleWebhook(payload as never).catch(() => undefined);
    return { accepted: true };
  }
}
