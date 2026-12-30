import type { Logger } from '@nestjs/common';
import { ObjectStorageService } from '../../core/object-storage';
import type { DocumentIntelligenceService } from './document-intelligence.service';
import type { GatewayMessage } from './model-gateway.service';
import {
  attachmentLabel,
  type FlowAttachment,
  type FlowMessage,
} from './flow-orchestrator.types';
import {
  UNTRUSTED_ATTACHMENT_FILE_MAX_CHARS,
  capUntrusted,
  containsUntrustedBlock,
  fenceUntrusted,
  isValidFencedUntrusted,
  withoutInvisible,
  withoutUntrustedBlocks,
} from './untrusted-content';

const LEGACY_ATTACHMENT_MARKER_RE = /(?:^|\r?\n\r?\n)ATTACHMENT CONTEXT:\r?\n/;
const INLINE_ATTACHMENT_BLOCK_RE = /<untrusted source="attachment" id="([0-9a-f]{16})">\n/g;

export async function buildFlowAttachmentContext(
  docIntel: DocumentIntelligenceService,
  logger: Pick<Logger, 'warn'>,
  businessId: string,
  attachments?: FlowAttachment[],
  truncatedFiles?: number[],
): Promise<string> {
  if (!attachments?.length) return '';
  const storage = new ObjectStorageService();
  const parts: string[] = [];
  for (const att of attachments) {
    try {
      const filename = att.name || 'attachment';
      const mimeType = att.mimeType || 'application/octet-stream';
      let extractionInput: Parameters<DocumentIntelligenceService['extractFromDocument']>[0] = {
        businessId,
        source: 'chat_attachment',
        url: att.url,
        filename,
        mimeType,
      };

      if (att.objectPath?.startsWith('/objects/')) {
        try {
          const { buffer, contentType } = await storage.getObjectEntityBuffer(att.objectPath, businessId);
          extractionInput = {
            businessId,
            source: att.objectPath,
            base64Content: buffer.toString('base64'),
            filename,
            mimeType: contentType || mimeType,
          };
        } catch (storageErr: any) {
          logger.warn(
            `Could not read an attachment from object storage: ${String(storageErr?.message ?? 'unknown').slice(0, 120)}; falling back to URL.`,
          );
        }
      }

      const result = await docIntel.extractFromDocument(extractionInput);
      const summary = result.rawText?.trim()
        ? `${result.documentType?.toUpperCase() ?? 'DOCUMENT'}\n${result.rawText}`
        : JSON.stringify(result);
      const visible = withoutInvisible(summary);
      if (visible.length > UNTRUSTED_ATTACHMENT_FILE_MAX_CHARS) {
        truncatedFiles?.push(attachments.indexOf(att) + 1);
      }
      parts.push(
        `[Attachment: ${attachmentLabel(filename)} (${attachmentLabel(att.type)}, ${attachmentLabel(extractionInput.mimeType ?? mimeType)})]\n${capUntrusted(visible, UNTRUSTED_ATTACHMENT_FILE_MAX_CHARS)}`,
      );
    } catch (err: any) {
      parts.push(
        `[Attachment: ${attachmentLabel(att.name ?? 'unnamed')} (${attachmentLabel(att.type)}) — could not extract: ${attachmentLabel(err?.message ?? 'unknown error')}]`,
      );
    }
  }
  if (!parts.length) return '';
  return 'ATTACHMENT CONTEXT:\n' + parts.join('\n\n---\n\n');
}

export function ensureFencedAttachmentContext(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isValidFencedUntrusted('attachment', trimmed)) {
    return trimmed;
  }
  return fenceUntrusted('attachment', trimmed);
}

export function partitionFlowUserContent(content: string): {
  memberText: string;
  verifiedBlocks: string[];
  legacyRaw: string | null;
} {
  if (typeof content !== 'string' || !content) {
    return { memberText: '', verifiedBlocks: [], legacyRaw: null };
  }

  const spans: Array<{ start: number; end: number; block: string }> = [];
  let at = 0;
  INLINE_ATTACHMENT_BLOCK_RE.lastIndex = 0;
  for (
    let m = INLINE_ATTACHMENT_BLOCK_RE.exec(content);
    m;
    m = INLINE_ATTACHMENT_BLOCK_RE.exec(content)
  ) {
    if (m.index < at) continue;
    const close = `\n</untrusted id="${m[1]}">`;
    const closeAt = content.indexOf(close, m.index + m[0].length);
    if (closeAt === -1) continue;
    const end = closeAt + close.length;
    const candidate = content.slice(m.index, end);
    if (!isValidFencedUntrusted('attachment', candidate)) continue;
    spans.push({ start: m.index, end, block: candidate });
    at = end;
    INLINE_ATTACHMENT_BLOCK_RE.lastIndex = at;
  }
  INLINE_ATTACHMENT_BLOCK_RE.lastIndex = 0;

  let masked = content;
  if (spans.length > 0) {
    let buf = '';
    let pos = 0;
    for (const s of spans) {
      buf += content.slice(pos, s.start) + ' '.repeat(s.end - s.start);
      pos = s.end;
    }
    buf += content.slice(pos);
    masked = buf;
  }

  const stripSpans = (text: string, subset: Array<{ start: number; end: number }>): string => {
    if (!subset.length) return text;
    let out = '';
    let pos = 0;
    for (const s of subset) {
      out += text.slice(pos, s.start);
      pos = s.end;
    }
    return out + text.slice(pos);
  };

  const legacyMatch = LEGACY_ATTACHMENT_MARKER_RE.exec(masked);
  if (legacyMatch) {
    const legacyIdx = legacyMatch.index;
    const startOfBlock = content.indexOf('ATTACHMENT CONTEXT:', legacyIdx);
    const beforeSpans = spans.filter((s) => s.end <= legacyIdx);
    const memberText = stripSpans(content.slice(0, legacyIdx), beforeSpans).trim();
    return {
      memberText,
      verifiedBlocks: beforeSpans.map((s) => s.block),
      legacyRaw: content.slice(startOfBlock),
    };
  }

  return {
    memberText: stripSpans(content, spans).trim(),
    verifiedBlocks: spans.map((s) => s.block),
    legacyRaw: null,
  };
}

export function flowMemberTextOnly(content: string | null | undefined): string {
  if (typeof content !== 'string') return '';
  const { memberText } = partitionFlowUserContent(content);
  return withoutUntrustedBlocks(memberText, '').trim();
}

export function redactFlowMessageForCortexHistory(msg: FlowMessage): string {
  const hasSeparate = typeof msg.attachmentContext === 'string' && msg.attachmentContext.trim().length > 0;
  if (typeof msg.content !== 'string') {
    return hasSeparate ? '[attachment text withheld]' : (msg.content as unknown as string);
  }
  const { memberText, verifiedBlocks, legacyRaw } = partitionFlowUserContent(msg.content);
  const hasAttachment = hasSeparate || verifiedBlocks.length > 0 || Boolean(legacyRaw);
  if (!hasAttachment) {
    return withoutUntrustedBlocks(msg.content, '[attachment text withheld]');
  }
  const clean = withoutUntrustedBlocks(memberText, '[attachment text withheld]').trim();
  if (!clean) return '[attachment text withheld]';
  if (clean.includes('[attachment text withheld]')) return clean;
  return `${clean}\n\n[attachment text withheld]`;
}

export function separatePersistedFlowUserMessage(msg: FlowMessage): FlowMessage {
  if (!msg || msg.role !== 'user' || typeof msg.content !== 'string') return msg;
  const { memberText, verifiedBlocks, legacyRaw } = partitionFlowUserContent(msg.content);
  const hasSeparate = typeof msg.attachmentContext === 'string' && msg.attachmentContext.trim().length > 0;
  const hasInline = verifiedBlocks.length > 0 || Boolean(legacyRaw);
  if (!hasSeparate && !hasInline) return msg;

  const cleanMember = withoutUntrustedBlocks(memberText, '').trim();
  const fencedParts: string[] = [];
  if (hasSeparate) {
    const normalized = ensureFencedAttachmentContext(msg.attachmentContext!);
    if (normalized) fencedParts.push(normalized);
  }
  for (const b of verifiedBlocks) fencedParts.push(b);
  if (legacyRaw) {
    const legacyFenced = fenceUntrusted('attachment', legacyRaw);
    if (legacyFenced) fencedParts.push(legacyFenced);
  }
  const combined = fencedParts.length === 1 ? fencedParts[0] : fencedParts.join('\n\n');
  return {
    ...msg,
    content: cleanMember,
    ...(combined ? { attachmentContext: combined } : {}),
  };
}

export function buildFlowAttachmentContextSync(
  content: string,
  attachments?: FlowAttachment[],
): string {
  if (!attachments?.length) return content;
  if (containsUntrustedBlock(content)) return content;
  const fallbackParts = attachments.map(
    (att) =>
      `[Attachment: ${attachmentLabel(att.name ?? 'unnamed')} (${attachmentLabel(att.type)}) — see previous extraction above]`,
  );
  return `${content}\n\n${fenceUntrusted('attachment', `ATTACHMENT CONTEXT:\n${fallbackParts.join('\n')}`)}`;
}

export function replayFlowUserHistoryMessages(msg: FlowMessage): GatewayMessage[] {
  const rawContent = typeof msg.content === 'string' ? msg.content : '';
  const hasSeparate = typeof msg.attachmentContext === 'string' && msg.attachmentContext.trim().length > 0;
  const { memberText, verifiedBlocks, legacyRaw } = partitionFlowUserContent(rawContent);

  if (hasSeparate) {
    const out: GatewayMessage[] = [];
    const fenced = ensureFencedAttachmentContext(msg.attachmentContext!);
    if (fenced) out.push({ role: 'user', content: fenced });
    for (const b of verifiedBlocks) out.push({ role: 'user', content: b });
    if (legacyRaw) {
      const legacyFenced = fenceUntrusted('attachment', legacyRaw);
      if (legacyFenced) out.push({ role: 'user', content: legacyFenced });
    }
    const cleanMember = withoutUntrustedBlocks(memberText, '').trim();
    if (cleanMember) {
      out.push({ role: 'user', content: cleanMember });
    }
    return out.length ? out : [{ role: 'user', content: '' }];
  }

  if (verifiedBlocks.length > 0 && !legacyRaw) {
    return [{ role: 'user', content: rawContent }];
  }

  if (legacyRaw) {
    const out: GatewayMessage[] = [];
    for (const b of verifiedBlocks) out.push({ role: 'user', content: b });
    const fenced = fenceUntrusted('attachment', legacyRaw);
    if (fenced) out.push({ role: 'user', content: fenced });
    const cleanMember = withoutUntrustedBlocks(memberText, '').trim();
    if (cleanMember) out.push({ role: 'user', content: cleanMember });
    return out.length ? out : [{ role: 'user', content: '' }];
  }

  return [{ role: 'user', content: buildFlowAttachmentContextSync(rawContent, msg.attachments) }];
}
