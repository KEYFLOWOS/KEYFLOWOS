import { useSyncExternalStore } from "react";

export type AuthMethod = "google" | "email" | "magic_link";

const LAST_AUTH_METHOD_KEY = "kf_last_auth_method";
const listeners = new Set<() => void>();

export function getLastAuthMethod(): AuthMethod | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_AUTH_METHOD_KEY);
    if (raw === "google" || raw === "email" || raw === "magic_link") {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export function setLastAuthMethod(method: AuthMethod): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_AUTH_METHOD_KEY, method);
  } catch {
    // Ignore private-browsing storage denials.
  }
  for (const listener of listeners) listener();
}

function subscribeLastAuthMethod(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === LAST_AUTH_METHOD_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useLastAuthMethod(): AuthMethod | null {
  return useSyncExternalStore(subscribeLastAuthMethod, getLastAuthMethod, () => null);
}
