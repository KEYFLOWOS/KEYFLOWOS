import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  fetchProjectedBatch,
  filterOutSecretRows,
  projectCognitiveEventRowsForReader,
  type MemoryReaderContext,
} from './memory-class-read-projection';

export interface CognitiveEventInput {
  businessId: string;
  sourceType: string;
  sourceId?: string;
  eventType: string;
  payload: Record<string, unknown>;
  confidence?: number;
}

/**
 * Normalizes business signals into a single cognitive event store.
 *
 * The event bus is the Mind's perception layer: every connector event,
 * inbox message, genome signal, and cortex interaction is converted into
 * a structured CognitiveEvent with provenance and confidence.
 */
@Injectable()
export class CognitiveEventBusService {
  private readonly logger = new Logger(CognitiveEventBusService.name);

  constructor(private readonly prisma: PrismaService) {}

  async emit(input: CognitiveEventInput): Promise<string> {
    const record = await this.prisma.client.cognitiveEvent.create({
      data: {
        businessId: input.businessId,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        eventType: input.eventType,
        payload: input.payload,
        confidence: input.confidence ?? 0.8,
      },
    });

    this.logger.debug(
      `[emit] ${input.eventType} from ${input.sourceType} for ${input.businessId}`,
    );
    return record.id;
  }

  async list(
    businessId: string,
    options: {
      sourceType?: string;
      eventType?: string;
      limit?: number;
      readerContext?: MemoryReaderContext;
    } = {},
  ): Promise<Array<{ id: string; sourceType: string; eventType: string; payload: Record<string, unknown>; createdAt: Date }>> {
    if (typeof businessId !== 'string' || !businessId.trim()) return [];
    const rawLimit = options.limit ?? 100;
    if (typeof rawLimit !== 'number' || !Number.isFinite(rawLimit)) return [];
    const limit = Math.min(Math.floor(rawLimit), 500);
    if (limit <= 0) return [];

    const fetchPage = (skip: number, take: number) =>
      this.prisma.client.cognitiveEvent.findMany({
        where: {
          businessId,
          ...(options.sourceType ? { sourceType: options.sourceType } : {}),
          ...(options.eventType ? { eventType: options.eventType } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(skip > 0 ? { skip } : {}),
        take,
      });

    const rows = options.readerContext
      ? await fetchProjectedBatch({
          targetCount: limit,
          batchSize: Math.min(Math.max(limit * 2, 50), 250),
          fetchPage,
          projectPage: (page) =>
            projectCognitiveEventRowsForReader(page, options.readerContext!, {
              path: 'CognitiveEventBusService.list',
              businessId,
              logger: this.logger,
            }),
        })
      : filterOutSecretRows(await fetchPage(0, limit), (r) => {
          const payloadObj =
            r.payload && typeof r.payload === 'object' && !Array.isArray(r.payload)
              ? (r.payload as Record<string, unknown>)
              : null;
          return {
            dataClass: payloadObj?.dataClass ?? null,
            texts: [r.sourceType, r.eventType, JSON.stringify(r.payload ?? null)],
          };
        });

    return rows.map((r) => ({
      id: r.id,
      sourceType: r.sourceType,
      eventType: r.eventType,
      payload: (r.payload as Record<string, unknown>) ?? {},
      createdAt: r.createdAt,
    }));
  }
}
