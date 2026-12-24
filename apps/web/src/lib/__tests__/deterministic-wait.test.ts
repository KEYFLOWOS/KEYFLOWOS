import { describe, expect, it } from 'vitest';
import {
  pollUntilCondition,
  waitForApiResponse,
  waitForLocatorState,
  waitForMutationCommitted,
  type PageWaitLike,
  type ResponseLike,
} from '../../../e2e/helpers/deterministic-wait';

function makeResponse(method: string, url: string, status: number): ResponseLike {
  return {
    url: () => url,
    status: () => status,
    request: () => ({ method: () => method }),
  };
}

function makeMockPage(responses: ResponseLike[]): PageWaitLike {
  return {
    async waitForResponse(predicate) {
      for (const res of responses) {
        if (await predicate(res)) {
          return res;
        }
      }
      throw new Error('No matching response emitted');
    },
  };
}

describe('SE-08 Deterministic E2E Wait Primitives (NC-VER-04..05)', () => {
  it('NC-VER-04: waitForMutationCommitted synchronizes listener-first and fails closed on HTTP 500', async () => {
    const events: string[] = [];
    let resolvePending!: (res: ResponseLike) => void;
    const page: PageWaitLike = {
      waitForResponse(predicate) {
        events.push('listener-registered');
        return new Promise<ResponseLike>((resolve, reject) => {
          resolvePending = (res) => {
            Promise.resolve(predicate(res))
              .then((matched) => {
                if (matched) resolve(res);
                else reject(new Error('Unmatched response'));
              })
              .catch(reject);
          };
        });
      },
    };

    const { response, triggerResult } = await waitForMutationCommitted(
      page,
      'POST',
      '/api/commerce/invoices',
      async () => {
        events.push('trigger-fired');
        resolvePending(makeResponse('POST', 'https://app.local/api/commerce/invoices', 201));
        return 'clicked';
      },
    );

    expect(events).toEqual(['listener-registered', 'trigger-fired']);
    expect(response.status()).toBe(201);
    expect(triggerResult).toBe('clicked');

    // Fail-closed on 500 response
    const failingPage = makeMockPage([
      makeResponse('POST', 'https://app.local/api/commerce/invoices', 500),
    ]);
    await expect(
      waitForMutationCommitted(failingPage, 'POST', '/api/commerce/invoices', async () => 'submit'),
    ).rejects.toThrow(/returned HTTP 500/);
  });

  it('NC-VER-05: waitForApiResponse filters by method & URL and pollUntilCondition fails closed when unmet', async () => {
    const page = makeMockPage([
      makeResponse('GET', 'https://app.local/api/healthz', 200),
      makeResponse('GET', 'https://app.local/api/crm/contacts', 200),
      makeResponse('PATCH', 'https://app.local/api/crm/contacts/1', 200),
    ]);

    const res = await waitForApiResponse(page, /\/api\/crm\/contacts\/\d+$/, { method: 'PATCH' });
    expect(res.request().method()).toBe('PATCH');
    expect(res.url()).toContain('/api/crm/contacts/1');

    let count = 0;
    const converged = await pollUntilCondition(
      () => {
        count += 1;
        return count;
      },
      (v) => v === 4,
      10,
    );
    expect(converged).toBe(4);

    await expect(pollUntilCondition(() => false, (v) => v === true, 5)).rejects.toThrow(
      /did not converge within 5/,
    );

    let seenState = '';
    await waitForLocatorState(
      {
        async waitFor(opts) {
          seenState = opts?.state ?? '';
        },
      },
      'visible',
      5000,
    );
    expect(seenState).toBe('visible');
  });
});
