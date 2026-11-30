'use client';

/**
 * The signed-in member's own push notifications on this device (D-282: turned on and off from My account, by every
 * member; the routes are the member's own: push-notification.controller.ts, BusinessGuard only, subscribeOwn and
 * unsubscribeOwn).
 *
 * FU-PUSH-OPTIN-MY-ACCOUNT: it sends through lib/api (API_BASE and the member's token). It used to fetch
 * `/api/businesses/:id/push/...` relative to the web origin, which has no such route, with no Authorization header:
 * the config read failed, the key stayed null and subscribe returned without a word. Every state is now said:
 * unsupported, blocked, not set up on the server (no VAPID key), a read that failed, on, off, and a failed turn-on or
 * turn-off (`error`).
 *
 * Repair round 1 (reviews of b058731f):
 * - A shared device (COR-M1): "on" is the browser's subscription, which may be another member's. Turn off asks the
 *   server first; unsubscribeOwn removes only the caller's row and answers { count: 0 } when there is none.
 *   Repair round 2 (N1): count 0 also means no row at all (a failed re-save, a refused save whose browser rollback
 *   failed, the server's expiry cleanup), so it is resolved, not assumed: POST /push/subscribe with the same
 *   subscription. subscribeOwn refuses with 403 "This device is subscribed by another member" when another member's
 *   row holds it: the browser subscription is left alone (removing it would end their push) and the state is
 *   'another-member'. When it saves, the device was this member's own stale one, and the turn-off they asked for is
 *   completed (unsubscribe again, then the browser). Any other answer: 'unavailable' with Retry, browser left alone.
 * - A browser unsubscribe that throws after the server removed the device (COR-M11): the device is saved back and push
 *   stays on, so server and browser agree again.
 * - A local development origin (COR-M3): on localhost and 127.0.0.1 the app's worker unregisters itself (public/sw.js)
 *   and the root layout unregisters any controlling worker, so a subscription there dies with it. The state is
 *   'local-dev' and nothing is asked. TEST-ONLY: window.__KF_PUSH_ALLOW_LOCALHOST__ = true lifts this for the mocked
 *   browser sweep (e2e/sweep-push-optin.spec.ts), which fakes the ServiceWorkerContainer. Nothing in the app sets it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiPost, apiPostOnce, getAuthHeaders } from '@/lib/api';
import { ADMIN_SESSION_KEYS, getStoredToken, refreshAccessToken } from '@/lib/workspace';
import { tokenSubject } from '@/lib/token-subject';

export type PushStatus =
  /** Reading this device's state. */
  | 'loading'
  /** This browser has no service worker, PushManager or Notification. */
  | 'unsupported'
  /** The member blocked notifications for this site in the browser. */
  | 'denied'
  /** The server has no VAPID key pair, so it cannot send push. */
  | 'unconfigured'
  /** The push config, or this device's subscription, could not be read (see `error`; `retry` reads again). */
  | 'unavailable'
  /** A local development origin, where the app's service worker unregisters itself. */
  | 'local-dev'
  /** This device's push is another member's (the server holds none of this member's rows for it). */
  | 'another-member'
  | 'subscribed'
  | 'unsubscribed';

interface PushConfig {
  publicKey: string | null;
  enabled?: boolean;
}

/** How long to wait for the service worker before saying it did not start. */
const READY_TIMEOUT_MS = 10_000;

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** localhost and 127.0.0.1, as public/sw.js and the root layout's inline script read them; see the header. */
function localDevOrigin(): boolean {
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return false;
  return (window as unknown as { __KF_PUSH_ALLOW_LOCALHOST__?: unknown }).__KF_PUSH_ALLOW_LOCALHOST__ !== true;
}

const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** This device's push subscription, if it has one. Never waits for a service worker that is not registered. */
async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** How long sign-out waits on releasing the device's push before it goes on without it. */
export const SIGN_OUT_PUSH_TIMEOUT_MS = 3_000;

/**
 * FU-PUSH-UNSUBSCRIBE-ON-SIGNOUT (owner ruling D-319, question 44): sign-out releases this device's push, so a shared
 * device stops getting the member's alerts. Called while the session is still valid (before /identity/logout).
 *
 * The server first: POST .../push/unsubscribe removes the caller's own rows for the device's endpoint, in every
 * business (unsubscribeOwn). Only when it removed one is the browser's subscription removed too; when it removed none
 * (count 0) the subscription is another member's on a shared device, and when the request failed whose it is is not
 * known, so in both cases it is left alone. Never throws, and never holds sign-out for more than `timeoutMs`.
 *
 * Returns null, at once, when there is nothing to release (no business, a browser without push, or no session to send
 * it with), so a sign-out on such a device goes on in the same tick, as it did before.
 */
export function releaseDevicePushOnSignOut(
  businessId: string | null,
  timeoutMs: number = SIGN_OUT_PUSH_TIMEOUT_MS,
): Promise<void> | null {
  if (!businessId || !pushSupported()) return null;
  // Review R1 (MINOR, cross-member): the bound stops sign-out waiting, and it also ends the release. A step that
  // answers after it (or after the session changed, another member now signed in) must not go on: the unsubscribe
  // would carry the next member's token and remove their row, and the browser's subscription may be theirs by then.
  // R2 (review B, MAJOR, security): the unsubscribe is sent once, with the Authorization read now, and aborted at the
  // bound (apiPostOnce: no 401 -> refresh -> retry, no kf:unauthorized). Through apiPost, a 401 answered near or after
  // the bound refreshed and retried outside these guards: it wrote this member's rotated tokens over the next member's,
  // or spent the next member's refresh token and removed their row, or signed them out.
  // R6 (sweep S1 security review, MINOR): the release goes with the member token (kf_token) when one is stored, as the
  // logout does (R5): getAuthHeaders() prefers kf_admin_token, so with an admin session on the device the unsubscribe
  // ran as the admin, removed none of this member's rows, and left their subscription. With no member token, as before.
  const memberToken = getStoredToken();
  const authorization = memberToken ? `Bearer ${memberToken}` : getAuthHeaders().Authorization;
  if (!authorization) return null;
  const aborter = new AbortController();
  let timedOut = false;
  // R2: a change of either session the requests can carry (an admin token, else the member's) is another session.
  // R5 (review MINOR 2): the member's by the member (the access token's sub), not the token string, so a refresh of
  // their own token during the release is still them; a token that names no member is theirs only if it is the very
  // token the release began with. The admin token is compared as it is (any change is someone else's sign-in).
  const adminAtStart = window.localStorage.getItem(ADMIN_SESSION_KEYS[0]);
  const memberAtStart = getStoredToken();
  const subAtStart = tokenSubject(memberAtStart);
  const sameMember = () => {
    const now = getStoredToken();
    if (now === null || memberAtStart === null) return now === memberAtStart;
    return subAtStart !== null ? tokenSubject(now) === subAtStart : now === memberAtStart;
  };
  const stillThisSession = () =>
    !timedOut && window.localStorage.getItem(ADMIN_SESSION_KEYS[0]) === adminAtStart && sameMember();
  const release = async () => {
    const sub = await currentSubscription();
    if (!sub || !stillThisSession()) return;
    const unsubscribe = (bearer: string) => apiPostOnce<{ count?: unknown }>({
      path: `/api/businesses/${encodeURIComponent(businessId)}/push/unsubscribe`,
      body: { endpoint: sub.endpoint },
      authorization: bearer,
      signal: aborter.signal,
    });
    let { data: removed, error, status } = await unsubscribe(authorization);
    // R7 (sweep S1 review, MAJOR): a member token that simply expired got a 401, and the device's push stayed. Sent again
    // after one refresh, only on the member-token path and while the session is still this member's (a refresh of their
    // own token keeps their sub; it writes only for them, P240), with the refreshed token, inside the same bound.
    // Only for a member the token names (subAtStart): an opaque token's refresh is not provably the same member.
    if (status === 401 && memberToken && subAtStart !== null && stillThisSession()) {
      const refreshed = await refreshAccessToken().catch(() => false);
      const now = getStoredToken();
      if (refreshed && now && stillThisSession()) ({ data: removed, error, status } = await unsubscribe(`Bearer ${now}`));
    }
    if (error || typeof removed?.count !== 'number' || removed.count < 1 || !stillThisSession()) return;
    await sub.unsubscribe();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      aborter.abort();
      resolve();
    }, timeoutMs);
  });
  return Promise.race([release().catch(() => undefined), timeout]).finally(() => clearTimeout(timer));
}

/** An active service worker registration to subscribe with (the app's worker, /sw.js, registered if it is not yet). */
async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  if (!(await navigator.serviceWorker.getRegistration())) {
    await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the app's background service did not start; reload the page and try again")), READY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function usePushNotifications(businessId?: string | null) {
  const [status, setStatus] = useState<PushStatus>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [reads, setReads] = useState(0);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    const settle = (next: PushStatus, message: string | null = null) => {
      if (!current) return;
      setStatus(next);
      setError(message);
    };
    void (async () => {
      if (!pushSupported()) return settle('unsupported');
      if (localDevOrigin()) return settle('local-dev');
      if (Notification.permission === 'denied') return settle('denied');
      if (!businessId) return settle('unavailable', 'Push settings could not be loaded: no business is selected.');
      settle('loading');
      const { data, error: readError } = await apiGet<PushConfig>(`/api/businesses/${encodeURIComponent(businessId)}/push/config`);
      if (!current) return;
      if (readError || !data) return settle('unavailable', `Push settings could not be loaded (${readError || 'no answer'}).`);
      if (!data.publicKey || data.enabled === false) return settle('unconfigured');
      setPublicKey(data.publicKey);
      try {
        settle((await currentSubscription()) ? 'subscribed' : 'unsubscribed');
      } catch (e) {
        settle('unavailable', `This device's push state could not be read (${messageOf(e, 'unknown error')}).`);
      }
    })();
    return () => {
      current = false;
    };
  }, [businessId, reads]);

  const retry = useCallback(() => setReads((n) => n + 1), []);

  const subscribe = useCallback(async () => {
    if (!businessId || !publicKey || busy) return;
    setBusy(true);
    setError(null);
    const done = (next: PushStatus | null, message: string | null = null) => {
      if (!live.current) return;
      if (next) setStatus(next);
      setError(message);
      setBusy(false);
    };
    let sub: PushSubscription;
    try {
      let permission = Notification.permission;
      if (permission === 'default') permission = await Notification.requestPermission();
      if (permission === 'denied') return done('denied');
      if (permission !== 'granted') {
        return done('unsubscribed', 'Notifications were not allowed, so push stays off. Choose Allow when your browser asks.');
      }
      const reg = await activeRegistration();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    } catch (e) {
      return done('unsubscribed', `Push could not be turned on for this device (${messageOf(e, 'the browser refused')}).`);
    }
    const { error: saveError } = await apiPost<unknown>({
      path: `/api/businesses/${encodeURIComponent(businessId)}/push/subscribe`,
      body: { subscription: sub.toJSON() },
    });
    if (saveError) {
      // The server does not have this device: take the browser's subscription back, so "off" is true on both sides.
      await sub.unsubscribe().catch(() => undefined);
      return done('unsubscribed', `Push could not be turned on: this device was not saved (${saveError}).`);
    }
    done('subscribed');
  }, [businessId, publicKey, busy]);

  const unsubscribe = useCallback(async () => {
    if (!businessId || busy) return;
    setBusy(true);
    setError(null);
    const done = (next: PushStatus | null, message: string | null = null) => {
      if (!live.current) return;
      if (next) setStatus(next);
      setError(message);
      setBusy(false);
    };
    let sub: PushSubscription | null;
    try {
      sub = await currentSubscription();
    } catch (e) {
      return done(null, `Push could not be turned off (${messageOf(e, 'unknown error')}), so it stays on.`);
    }
    if (!sub) return done('unsubscribed');
    // The server first: if it keeps the device, push stays on here too, and the member is told.
    const { data: removed, error: removeError } = await apiPost<{ count?: unknown }>({
      path: `/api/businesses/${encodeURIComponent(businessId)}/push/unsubscribe`,
      body: { endpoint: sub.endpoint },
    });
    if (removeError) return done('subscribed', `Push could not be turned off (${removeError}), so it stays on.`);
    if (removed?.count === 0) {
      // None of this member's rows held the device: ask who holds it (see the header, N1).
      const probe = await apiPost<unknown>({
        path: `/api/businesses/${encodeURIComponent(businessId)}/push/subscribe`,
        body: { subscription: sub.toJSON() },
      });
      if (probe.error && probe.status === 403) return done('another-member');
      if (probe.error) {
        return done('unavailable', `Push could not be turned off: who this device belongs to could not be checked (${probe.error}).`);
      }
      // This member's own device, now saved again: complete the turn-off.
      const again = await apiPost<{ count?: unknown }>({
        path: `/api/businesses/${encodeURIComponent(businessId)}/push/unsubscribe`,
        body: { endpoint: sub.endpoint },
      });
      if (again.error) return done('subscribed', `Push could not be turned off (${again.error}), so it stays on.`);
      if (again.data?.count === 0) {
        return done('unavailable', 'Push could not be turned off: the server did not remove this device. Reload the page.');
      }
    }
    try {
      await sub.unsubscribe();
    } catch (e) {
      // The browser kept it: save the device back, so push stays on on both sides.
      const { error: resaveError } = await apiPost<unknown>({
        path: `/api/businesses/${encodeURIComponent(businessId)}/push/subscribe`,
        body: { subscription: sub.toJSON() },
      });
      const why = messageOf(e, 'the browser refused');
      if (resaveError) {
        return done('unavailable', `Push could not be turned off in this browser (${why}), and this device could not be saved again (${resaveError}). Reload the page.`);
      }
      return done('subscribed', `Push could not be turned off in this browser (${why}), so it stays on.`);
    }
    done('unsubscribed');
  }, [businessId, busy]);

  return { status, busy, error, subscribe, unsubscribe, retry };
}
