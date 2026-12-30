import type { Logger } from '@nestjs/common';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { ConversationGenomeExtractorService } from './conversation-genome-extractor.service';
import {
  flowMemberTextOnly,
  separatePersistedFlowUserMessage,
} from './flow-orchestrator-attachments.helper';
import type { FlowMessage } from './flow-orchestrator.types';

const SESSION_KEY_SEP = '::';

export function flowSessionScope(businessId: string, userId?: string) {
  return { businessId, userId: userId ?? null };
}

export function flowStorageId(
  businessId: string,
  userId: string | undefined,
  sessionId: string,
): string {
  return `${businessId}:${userId ?? 'anon'}${SESSION_KEY_SEP}${sessionId}`;
}

export function flowClientSessionId(
  storedId: string,
  businessId: string,
  userId?: string,
): string {
  const prefix = `${businessId}:${userId ?? 'anon'}${SESSION_KEY_SEP}`;
  return storedId.startsWith(prefix) ? storedId.slice(prefix.length) : storedId;
}

export async function resolveFlowSessionRowId(
  prisma: PrismaService,
  businessId: string,
  sessionId: string,
  userId?: string,
): Promise<string | null> {
  const scoped = flowStorageId(businessId, userId, sessionId);
  const rows = await prisma.client.flowSession.findMany({
    where: { id: { in: [scoped, sessionId] }, ...flowSessionScope(businessId, userId) },
    select: { id: true },
  });
  if (rows.some((r) => r.id === scoped)) return scoped;
  return rows[0]?.id ?? null;
}

export async function getFlowConversationHistory(
  prisma: PrismaService,
  businessId: string,
  sessionId: string,
  userId?: string,
): Promise<FlowMessage[]> {
  const rowId = await resolveFlowSessionRowId(prisma, businessId, sessionId, userId);
  if (!rowId) return [];
  const session = await prisma.client.flowSession.findFirst({
    where: { id: rowId, ...flowSessionScope(businessId, userId) },
    select: { messages: true },
  });
  if (!session) return [];
  const raw = (session.messages as unknown as FlowMessage[]) || [];
  return raw.map((msg) => separatePersistedFlowUserMessage(msg));
}

export async function saveFlowConversationHistory(
  prisma: PrismaService,
  genomeExtractor: ConversationGenomeExtractorService,
  logger: Pick<Logger, 'warn'>,
  businessId: string,
  sessionId: string,
  messages: FlowMessage[],
  userId?: string,
): Promise<void> {
  const rowId =
    (await resolveFlowSessionRowId(prisma, businessId, sessionId, userId)) ??
    flowStorageId(businessId, userId, sessionId);

  await prisma.client.flowSession.upsert({
    where: { id: rowId },
    create: { id: rowId, businessId, userId: userId ?? null, messages: messages as any },
    update: { messages: messages as any, updatedAt: new Date() },
  });

  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const cleanUserText = flowMemberTextOnly(lastUser?.content);
  if (cleanUserText && lastAssistant?.content) {
    genomeExtractor
      .extractFromTurn(businessId, cleanUserText, lastAssistant.content)
      .catch((err: unknown) => {
        logger.warn(
          `Genome extraction failed for ${businessId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
  }
}

export async function listFlowSessions(
  prisma: PrismaService,
  businessId: string,
  userId?: string,
) {
  const rows = await prisma.client.flowSession.findMany({
    where: flowSessionScope(businessId, userId),
    orderBy: { updatedAt: 'desc' },
    take: 20,
    select: { id: true, createdAt: true, updatedAt: true, messages: true },
  });

  return rows.map((row) => ({
    ...row,
    id: flowClientSessionId(row.id, businessId, userId),
    messages: Array.isArray(row.messages)
      ? (row.messages as unknown as FlowMessage[]).map((msg) =>
          separatePersistedFlowUserMessage(msg),
        )
      : row.messages,
  }));
}

export async function clearFlowSession(
  prisma: PrismaService,
  businessId: string,
  sessionId: string,
  userId?: string,
): Promise<void> {
  await prisma.client.flowSession.updateMany({
    where: {
      id: { in: [flowStorageId(businessId, userId, sessionId), sessionId] },
      ...flowSessionScope(businessId, userId),
    },
    data: { messages: [] },
  });
}

export async function deleteFlowSession(
  prisma: PrismaService,
  businessId: string,
  sessionId: string,
  userId?: string,
): Promise<void> {
  await prisma.client.flowSession.deleteMany({
    where: {
      id: { in: [flowStorageId(businessId, userId, sessionId), sessionId] },
      ...flowSessionScope(businessId, userId),
    },
  });
}
