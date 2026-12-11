'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { processQueue, getQueueStats, replayQueuedMutation } from './offline-queue';
import { toast } from 'sonner';

/**
 * Sends changes saved offline (lib/offline-queue.ts) once there's a network:
 * - when the connection comes back;
 * - when the app starts online with changes left from before (they used to wait until
 *   the next time the connection dropped and came back);
 * - when the user asks (`triggerManualSync`, the queue dialog's "Sync now").
 * One run at a time; afterwards every query is refreshed, since the server's data moved.
 */
export function useOfflineSyncManager() {
  const { isOnline } = useNetworkStatus();
  const queryClient = useQueryClient();
  const syncing = useRef(false);

  const sync = useCallback(
    async (manual: boolean) => {
      if (syncing.current) return;
      if (!navigator.onLine) {
        if (manual) toast.warning('You’re offline. Changes will be sent once you’re connected.');
        return;
      }
      const pending = getQueueStats().total;
      if (pending === 0) {
        if (manual) toast.info('No offline changes to send');
        return;
      }

      syncing.current = true;
      const toastId = toast.loading(`Sending ${pending} offline change${pending === 1 ? '' : 's'}…`, { duration: Infinity });
      try {
        const { success, failed, errors } = await processQueue(replayQueuedMutation);
        await queryClient.invalidateQueries();
        const left = errors.length - failed;
        if (errors.length === 0) {
          toast.success(`Sent ${success} change${success === 1 ? '' : 's'}`, { id: toastId, duration: 3000 });
        } else {
          toast.warning(`Sent ${success}, ${errors.length} not sent`, {
            id: toastId,
            duration: 6000,
            description:
              failed > 0
                ? 'Open the offline changes list to see why the server refused them.'
                : `${left} will be tried again.`,
          });
        }
      } catch (error) {
        toast.error('Couldn’t send offline changes', {
          id: toastId,
          duration: 5000,
          description: error instanceof Error ? error.message : undefined,
        });
      } finally {
        syncing.current = false;
      }
    },
    [queryClient],
  );

  // On launch, and every time the connection comes back
  useEffect(() => {
    if (isOnline) void sync(false);
  }, [isOnline, sync]);

  useEffect(() => {
    const onManual = () => void sync(true);
    window.addEventListener('manualSync', onManual);
    return () => window.removeEventListener('manualSync', onManual);
  }, [sync]);
}

/** Add to the root layout to send offline changes automatically. */
export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  useOfflineSyncManager();
  return <>{children}</>;
}

/** Send offline changes now (can be called from anywhere). */
export function triggerManualSync() {
  window.dispatchEvent(new Event('manualSync'));
}
