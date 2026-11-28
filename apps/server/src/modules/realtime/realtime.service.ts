import { Injectable } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { isCanonicalModule, type CanonicalModule } from '../../core/authority/module-vocabulary';
import type { ModuleSight } from '../key-cortex/key-cortex-prompt-context.service';
import {
  backstopTextStatesExpense,
  backstopTextStatesMoney,
  backstopTextStatesSecret,
} from '../key-cortex/memory-class-read-projection';

export interface RealtimeEvent {
  businessId: string;
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
  /** Internal module scope metadata used to filter SSE subscribers; stripped before wire serialization. */
  requiredModule?: CanonicalModule | null;
}

/**
 * P314 FG-SEC-READ-CENSUS-SECRETS-SSE: per-event module-scope filter for
 * RealtimeController SSE subscribers (fail-closed on unknown event prefixes,
 * unconditional secret defense, requiredModule + money/expense backstop).
 */
export function canReadRealtimeEvent(event: RealtimeEvent, sight: ModuleSight): boolean {
  const serialized = JSON.stringify(event.payload ?? null);
  if (backstopTextStatesSecret(event.type) || backstopTextStatesSecret(serialized)) {
    return false;
  }

  if (event.requiredModule && isCanonicalModule(event.requiredModule) && !sight(event.requiredModule)) {
    return false;
  }

  const payloadSourceModule =
    typeof event.payload?.sourceModule === 'string' && isCanonicalModule(event.payload.sourceModule)
      ? event.payload.sourceModule
      : null;
  if (payloadSourceModule && !sight(payloadSourceModule)) {
    return false;
  }

  if (event.type.startsWith('flow.')) {
    return sight('automations');
  }
  if (event.type.startsWith('command.')) {
    if (!sight('operations')) return false;
    const text = `${event.type} ${serialized}`;
    if (backstopTextStatesMoney(text) && !sight('revenue')) return false;
    if (backstopTextStatesExpense(text) && !sight('expenses')) return false;
    return true;
  }
  return false;
}

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<RealtimeEvent>();

  emit(event: Omit<RealtimeEvent, 'timestamp'>) {
    this.events$.next({ ...event, timestamp: new Date().toISOString() });
  }

  streamForBusiness(
    businessId: string,
    predicate?: (event: RealtimeEvent) => boolean,
  ): Observable<MessageEvent> {
    return this.events$.pipe(
      filter((e) => e.businessId === businessId && (!predicate || predicate(e))),
      map((e) => {
        const { requiredModule: _requiredModule, ...wireEvent } = e;
        void _requiredModule;
        return { data: JSON.stringify(wireEvent) } as MessageEvent;
      }),
    );
  }
}
