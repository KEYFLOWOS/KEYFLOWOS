import { getStoredBusinessId, refreshAccessToken } from "../workspace";
import { UNSELECTED_BUSINESS, requestNamesNoBusiness, noBusinessSelected, namesNoBusiness, NoBusinessSelectedError, NO_BUSINESS_SELECTED, namesMissingId, MISSING_ID } from "../api/_defaults";
import { apiPost as sendPost, apiPatch as sendPatch, apiPut as sendPut, apiDelete as sendDelete, apiGet as sendGet, fetchWithAuthRetry as sendWithAuthRetry, type PlanLimitError, API_BASE, getAuthHeaders, emitUnauthorizedEvent } from "../api";
import type { z } from "zod";

/**
 * R0-15d-WEB-BUSINESS-SCOPE-MOUNTS (M09): the business a helper works in when
 * its caller names none is the member's selected business (kf_business_id),
 * read at call time, never the demo tenant. With no business selected it is
 * UNSELECTED_BUSINESS, which the guarded transports below refuse to send.
 */
export function selectedBusinessId(): string {
  return getStoredBusinessId() || UNSELECTED_BUSINESS;
}

/*
 * Every request this module sends goes through one of these. A request that
 * names no business (no business selected, or an empty, "undefined" or "null"
 * id, in its /businesses/ segment, its businessId query, or the body of a route
 * that takes its business from the body) is never sent: the ApiResult helpers
 * answer "No business selected", and the ones that hand back a Response throw
 * NoBusinessSelectedError (an ApiResult helper built on fetchWithAuthRetry
 * checks namesNoBusiness first, so it answers rather than rejects).
 */
export function apiPost<T>(options: Parameters<typeof sendPost>[0]): ReturnType<typeof sendPost<T>> {
  return requestNamesNoBusiness(options.path, options.body) ? Promise.resolve(noBusinessSelected()) : sendPost<T>(options);
}

export function apiPostSimple<T>(path: string, body: unknown): ReturnType<typeof sendPost<T>> {
  return apiPost<T>({ path, body });
}

export function apiPatch<T>(path: string, body: unknown): ReturnType<typeof sendPatch<T>> {
  return requestNamesNoBusiness(path, body) ? Promise.resolve(noBusinessSelected()) : sendPatch<T>(path, body);
}

export function apiPut<T>(path: string, body: unknown): ReturnType<typeof sendPut<T>> {
  return requestNamesNoBusiness(path, body) ? Promise.resolve(noBusinessSelected()) : sendPut<T>(path, body);
}

export function apiDelete<T>(path: string, body?: unknown): ReturnType<typeof sendDelete<T>> {
  return requestNamesNoBusiness(path, body) ? Promise.resolve(noBusinessSelected()) : sendDelete<T>(path, body);
}

export function apiGetSimple<T>(path: string, opts?: { signal?: AbortSignal }): ReturnType<typeof sendGet<T>> {
  return namesNoBusiness(path) ? Promise.resolve(noBusinessSelected()) : sendGet<T>(path, opts);
}

export async function fetchWithAuthRetry(url: string, init?: RequestInit): Promise<Response> {
  if (requestNamesNoBusiness(url, init?.body)) throw new NoBusinessSelectedError();
  return sendWithAuthRetry(url, init);
}

/** `fetch` for the business-scoped requests that carry no auth retry (public storefront events). */
export async function businessFetch(url: string, init?: RequestInit): Promise<Response> {
  if (requestNamesNoBusiness(url, init?.body)) throw new NoBusinessSelectedError();
  return fetch(url, init);
}

export type ApiResult<T> = { data: T | null; error: string | null; planLimitReached?: PlanLimitError | null };

/**
 * `opts.onStatus` (FU-TIMELINE-LOAD-OLDER, review COR-TLO-3) is told the HTTP status of the answer the result is read
 * from, for a caller that must tell a refusal (a 4xx) from a failure worth retrying; the result itself is unchanged.
 */
export async function apiGet<T>(
  path: string,
  schema?: z.ZodSchema<T>,
  fallback?: T,
  opts?: { signal?: AbortSignal; onStatus?: (status: number) => void },
): Promise<ApiResult<T>> {
  // R0-15d: a read that names no business is not sent (see selectedBusinessId).
  if (namesNoBusiness(path)) return { data: fallback ?? null, error: NO_BUSINESS_SELECTED };
  // W10-WEB-CLIENT-MISSING-ID (FOLLOW3-D11): nor is a read that names a missing
  // id (an empty, "undefined" or "null" segment, a trailing "/", or a path the
  // wire rewrites, such as `contacts/.`), the refusal the lib/api.ts transports
  // give: this helper calls fetch itself, so without it fetchContactDetail("")
  // sent .../contacts/ and the server answered the detail read from the list route.
  if (namesMissingId(path)) return { data: fallback ?? null, error: MISSING_ID };
  try {
    // No `_t=${Date.now()}` cache-buster, for the same reason it was removed
    // from apiGet in ./api.ts: `cache: "no-store"` already prevents any HTTP
    // cache reuse, and the service worker (public/sw.js) is network-first for
    // API GETs so responses stay fresh regardless. A unique URL per request
    // only meant the worker's offline `cache.match(request)` could never hit,
    // which left the offline fallback dead and grew kf-api-v3 without bound.
    // This helper serves 94 GET call sites and was missed when ./api.ts was
    // fixed, so half the app kept busting the cache.
    //
    // Deliberately NOT given ./api.ts's in-flight coalescing: this apiGet
    // validates through a Zod schema per call and returns a different result
    // shape, so sharing a response between callers needs its own thought.
    // Freshness behaviour is aligned; request sharing is not.
    const url = `${API_BASE}${path}`;
    let res = await fetch(url, { headers: getAuthHeaders(), cache: "no-store", signal: opts?.signal });
    if (res.status === 401) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        res = await fetch(url, { headers: getAuthHeaders(), cache: "no-store", signal: opts?.signal });
      }
    }
    opts?.onStatus?.(res.status);
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      let message: string = res.statusText;

      if (typeof json === "object" && json && "message" in json && typeof (json as Record<string, unknown>).message === "string") {
        message = (json as Record<string, string>).message;
      }
      console.warn(`[apiGet] ${path} failed:`, message);
      if (res.status === 401) emitUnauthorizedEvent(path);
      return { data: fallback ?? null, error: message };
    }
    if (!schema) {
      return { data: json as T, error: null };
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      console.error(`[apiGet] ${path} schema validation failed:`, parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', '));
      return { data: (json as T) ?? fallback ?? null, error: null };
    }
    return { data: parsed.data, error: null };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Network error";
    console.warn(`[apiGet] ${path} error:`, message);
    return { data: fallback ?? null, error: message };
  }
}
