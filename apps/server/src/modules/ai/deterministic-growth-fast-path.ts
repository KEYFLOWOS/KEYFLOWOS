/**
 * LC-D40a: Zero-AI Pre-Inference Deterministic Fast-Path for Brand, Website, Domain & Social Reads.
 *
 * Matches ONLY clear, unambiguous, read-only Pillar 1 & 2 user commands so KEY answers in <20ms
 * with 0 LLM tokens while still enforcing 100% of RBAC, role scopes, and V1 allowlist filtering
 * (caller verifies `match.toolName` is present in `selectedTools` before running).
 */

export interface DeterministicFastPathMatch {
  toolName: 'growth_presence_audit' | 'social_audit_connections' | 'social_get_connect_links' | 'website_generate_embeds';
  args: Record<string, unknown>;
}

const AUDIT_GROWTH_RE =
  /^(?:please\s+)?(?:run|check|show|get|do)?\s*(?:an?\s+)?(?:audit|score|check|status|report)\s+(?:of\s+)?(?:my\s+)?(?:brand|website|site|growth|presence|marketing|seo)(?:\s+(?:and|&)\s+(?:website|brand|social|marketing|presence|readiness|seo))*(?:\s+(?:readiness|score|status|health))?[.?!]*$/i;

const AUDIT_SOCIAL_RE =
  /^(?:please\s+)?(?:check|audit|show|list|inspect)\s+(?:my\s+)?social(?:\s+media)?\s+(?:connections?|accounts?|channels?|status|health)[.?!]*$/i;

const CONNECT_SOCIAL_RE =
  /^(?:please\s+)?(?:get|show|give\s+me)\s+(?:my\s+)?social(?:\s+media)?\s+(?:oauth\s+)?(?:connect|link|setup)\s*(?:links?|urls?|steps?)?[.?!]*$/i;

const WEBSITE_EMBEDS_RE =
  /^(?:please\s+)?(?:get|generate|show|give\s+me)\s+(?:my\s+)?(?:website|storefront|booking|cart)?\s*(?:widget\s+)?embed\s*(?:codes?|snippets?|html|widgets?)[.?!]*$/i;

export function matchDeterministicGrowthFastPath(rawMessage: string): DeterministicFastPathMatch | null {
  const msg = (rawMessage || '').trim();
  // Never short-circuit multi-sentence or long complex requests — let the model reason on those.
  if (!msg || msg.length > 110 || msg.includes('\n')) return null;

  if (AUDIT_GROWTH_RE.test(msg)) {
    return { toolName: 'growth_presence_audit', args: {} };
  }
  if (AUDIT_SOCIAL_RE.test(msg)) {
    return { toolName: 'social_audit_connections', args: {} };
  }
  if (CONNECT_SOCIAL_RE.test(msg)) {
    return { toolName: 'social_get_connect_links', args: { platform: 'ALL' } };
  }
  if (WEBSITE_EMBEDS_RE.test(msg)) {
    return { toolName: 'website_generate_embeds', args: { theme: 'dark' } };
  }
  return null;
}

export function formatDeterministicFastPathReply(
  toolName: DeterministicFastPathMatch['toolName'],
  result: Record<string, unknown>,
): string {
  if (toolName === 'growth_presence_audit') {
    const score = Number(result.score ?? 0);
    const maxScore = Number(result.maxScore ?? 100);
    const grade = String(result.grade ?? 'C');
    const url = String(result.publicSiteUrl ?? '');
    const pillars = (result.pillars as Record<string, { score: number; maxScore: number }> | undefined) ?? {};
    const actions = Array.isArray(result.nextBestActions) ? (result.nextBestActions as string[]) : [];
    const pillarLine = Object.entries(pillars)
      .map(([k, v]) => `**${k}**: ${v.score}/${v.maxScore}`)
      .join(' · ');
    const actionBlock = actions.length > 0 ? `\n\n**Top next actions:**\n${actions.map((a) => `- ${a}`).join('\n')}` : '\n\nAll readiness checks passed!';
    return `**Growth & Presence Readiness: ${score}/${maxScore} (Grade ${grade})** *(computed deterministically — 0 AI tokens)*\n- **Website:** ${url}\n- **Pillars:** ${pillarLine}${actionBlock}`;
  }

  if (toolName === 'social_audit_connections') {
    const connected = Number(result.connectedCount ?? 0);
    const expiring = Number(result.expiringSoonCount ?? 0);
    const platforms = Array.isArray(result.platforms) ? (result.platforms as Array<Record<string, unknown>>) : [];
    const lines = platforms.map((p) => {
      const status = p.connected ? `Connected (${p.accountName || 'active'})` : 'Disconnected';
      const credNote = p.oauthCredentialsConfigured ? 'OAuth ready' : 'OAuth creds not set';
      return `- **${p.platform}**: ${status} · ${credNote}${p.expiresSoon ? ' · Expiring soon' : ''}`;
    });
    return `**Social Connections Audit (${connected} connected, ${expiring} expiring soon)** *(0 AI tokens)*\n${lines.join('\n')}`;
  }

  if (toolName === 'social_get_connect_links') {
    const links = Array.isArray(result.links) ? (result.links as Array<Record<string, unknown>>) : [];
    const lines = links.map(
      (l) =>
        `- **${l.platform}**: ${l.connected ? 'Connected' : 'Ready to connect'} → \`${l.connectEndpoint}\` (${l.oauthCredentialsConfigured ? 'credentials configured' : 'set app keys first'})`,
    );
    return `**Social OAuth Connect Links** *(0 AI tokens — manage in \`${result.setupRoute || '/app/store'}\`)*\n${lines.join('\n')}`;
  }

  if (toolName === 'website_generate_embeds') {
    const storefront = String(result.storefrontUrl || result.storefrontPath || '');
    const customDomain = result.customDomain ? `\n- **Custom Domain:** https://${result.customDomain}` : '';
    return `**Website Links & Embed Codes** *(0 AI tokens)*\n- **Hosted Website:** ${storefront}${customDomain}\n\n**Booking Widget:**\n\`\`\`html\n${result.bookingEmbedHtml || ''}\n\`\`\`\n\n**Product Cart Widget:**\n\`\`\`html\n${result.cartEmbedHtml || ''}\n\`\`\``;
  }

  return JSON.stringify(result, null, 2);
}

export async function tryRunDeterministicGrowthFastPath<
  TResult extends { success: boolean; result?: unknown },
>(params: {
  message: string;
  selectedToolNames: string[];
  execute: (toolName: string, toolArgs: Record<string, unknown>, callId: string) => Promise<TResult>;
  onWarn?: (msg: string) => void;
}) {
  const fastPathMatch = matchDeterministicGrowthFastPath(params.message);
  if (!fastPathMatch || !params.selectedToolNames.includes(fastPathMatch.toolName)) {
    return null;
  }
  try {
    const fastCallId = `fastpath_${fastPathMatch.toolName}_${Date.now()}`;
    const fastToolResult = await params.execute(fastPathMatch.toolName, fastPathMatch.args, fastCallId);
    if (fastToolResult.success && fastToolResult.result && typeof fastToolResult.result === 'object') {
      return {
        reply: formatDeterministicFastPathReply(
          fastPathMatch.toolName,
          fastToolResult.result as Record<string, unknown>,
        ),
        toolCalls: [
          {
            id: fastCallId,
            name: fastPathMatch.toolName,
            arguments: fastPathMatch.args,
            riskLevel: 'low' as const,
          },
        ],
        toolResults: [fastToolResult],
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, creditsUsed: 0 },
      };
    }
  } catch (fpErr: unknown) {
    params.onWarn?.(
      `Deterministic growth fast-path fallback for ${fastPathMatch.toolName}: ${
        fpErr instanceof Error ? fpErr.message : String(fpErr)
      }`,
    );
  }
  return null;
}
