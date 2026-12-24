/**
 * SE-08 (Engine 4 — P2): Deterministic E2E Wait Primitives Library.
 *
 * Replaces arbitrary fixed sleeps with event-, network-, and DOM-state-driven
 * synchronization. Zero fixed timer calls, zero `any`, structurally compatible
 * with Playwright `Page`, `Response`, and `Locator`.
 */

export interface ResponseLike {
  url(): string;
  status(): number;
  request(): { method(): string };
}

export interface PageWaitLike {
  waitForResponse(
    predicate: (response: ResponseLike) => boolean | Promise<boolean>,
    options?: { timeout?: number },
  ): Promise<ResponseLike>;
}

export interface LocatorWaitLike {
  waitFor(options?: {
    state?: 'attached' | 'detached' | 'visible' | 'hidden';
    timeout?: number;
  }): Promise<void>;
}

export interface ApiWaitOptions {
  readonly method?: string;
  readonly minStatus?: number;
  readonly maxStatus?: number;
  readonly timeoutMs?: number;
}

export function matchesUrlPattern(url: string, pattern: string | RegExp): boolean {
  if (typeof pattern === 'string') {
    return url.includes(pattern);
  }
  return pattern.test(url);
}

/**
 * Awaits a concrete API response matching URL pattern, optional HTTP method,
 * and expected status range (default 200..299). Fails closed on non-OK status
 * when the matching route returns an error.
 */
export async function waitForApiResponse(
  page: PageWaitLike,
  urlPattern: string | RegExp,
  options: ApiWaitOptions = {},
): Promise<ResponseLike> {
  const expectedMethod = options.method ? options.method.toUpperCase() : null;
  const minStatus = options.minStatus ?? 200;
  const maxStatus = options.maxStatus ?? 299;
  const timeout = options.timeoutMs ?? 15_000;

  const response = await page.waitForResponse(
    (res) => {
      if (!matchesUrlPattern(res.url(), urlPattern)) return false;
      if (expectedMethod && res.request().method().toUpperCase() !== expectedMethod) return false;
      return true;
    },
    { timeout },
  );

  const status = response.status();
  if (status < minStatus || status > maxStatus) {
    throw new Error(
      `waitForApiResponse failed: ${response.request().method()} ${response.url()} returned HTTP ${status} (expected ${minStatus}..${maxStatus})`,
    );
  }
  return response;
}

/**
 * Registers the response listener BEFORE executing `trigger()` so the network
 * response can never race ahead of the waiter (eliminates click-then-sleep races).
 */
export async function waitForMutationCommitted<T>(
  page: PageWaitLike,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  pathPattern: string | RegExp,
  trigger: () => Promise<T>,
  options: Omit<ApiWaitOptions, 'method'> = {},
): Promise<{ response: ResponseLike; triggerResult: T }> {
  const responsePromise = waitForApiResponse(page, pathPattern, {
    ...options,
    method,
  });
  const [response, triggerResult] = await Promise.all([responsePromise, trigger()]);
  return { response, triggerResult };
}

/**
 * Wraps Playwright's auto-retrying locator state wait with an explicit state contract.
 */
export async function waitForLocatorState(
  locator: LocatorWaitLike,
  state: 'attached' | 'detached' | 'visible' | 'hidden' = 'visible',
  timeoutMs = 10_000,
): Promise<void> {
  await locator.waitFor({ state, timeout: timeoutMs });
}

/**
 * Deterministic bounded microtask/probe loop for pure state convergence without fixed sleeps.
 */
export async function pollUntilCondition<T>(
  probe: () => Promise<T> | T,
  predicate: (value: T) => boolean,
  maxAttempts = 50,
): Promise<T> {
  const limit = Math.max(1, Math.min(1000, Math.round(maxAttempts)));
  let lastValue: T | undefined;
  for (let attempt = 1; attempt <= limit; attempt += 1) {
    lastValue = await probe();
    if (predicate(lastValue)) {
      return lastValue;
    }
    await Promise.resolve();
  }
  throw new Error(
    `pollUntilCondition did not converge within ${limit} deterministic attempts (last=${JSON.stringify(lastValue)})`,
  );
}
