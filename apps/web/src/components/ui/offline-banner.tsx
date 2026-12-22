'use client';

import { useServiceWorker } from '@/hooks/use-service-worker';
import { WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export function OfflineBanner() {
  const { isOffline } = useServiceWorker();

  if (!isOffline) {
    return null;
  }

  return (
    <div
      className={cn(
        'fixed top-0 left-0 right-0 z-[var(--kf-z-toast)] pt-safe flex items-center justify-center gap-2 bg-amber-400 text-slate-950 text-sm font-medium px-4 py-2 transition-transform duration-300 ease-in-out translate-y-0 shadow-md',
      )}
      role="status"
      aria-live="polite"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>You&apos;re offline. Reconnect to load and save your work.</span>
    </div>
  );
}
