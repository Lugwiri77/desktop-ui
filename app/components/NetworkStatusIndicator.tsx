'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import clsx from 'clsx'
import { CheckCircleIcon, SignalSlashIcon } from '@heroicons/react/16/solid'
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus'

const noSubscription = () => () => {}

/**
 * False on the server and during hydration, true once the browser has taken over.
 *
 * The connection state only exists in the browser. Node has a `navigator` object but no
 * `navigator.onLine`, so on the server the hook read "offline" and painted the gold bar,
 * while the browser (online) painted nothing: a hydration mismatch on the very first
 * screen. Drawing nothing until hydrated makes both sides agree.
 */
export function useHydrated() {
  return useSyncExternalStore(noSubscription, () => true, () => false)
}

/**
 * A thin bar across the top: gold while offline (changes wait in the queue), green for a
 * few seconds once back online.
 */
export function NetworkStatusIndicator() {
  const hydrated = useHydrated()
  const { isOnline, wasOffline } = useNetworkStatus()
  const [showBack, setShowBack] = useState(false)

  useEffect(() => {
    if (isOnline && wasOffline) {
      setShowBack(true)
      const t = setTimeout(() => setShowBack(false), 3000)
      return () => clearTimeout(t)
    }
    setShowBack(false)
  }, [isOnline, wasOffline])

  if (!hydrated || (isOnline && !showBack)) return null

  return (
      <div
          role="status"
          className={clsx(
              'fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 px-4 py-1.5 text-sm font-medium text-white shadow-sm',
              isOnline ? 'bg-success' : 'bg-accent-hover',
          )}
      >
        {isOnline ? (
            <>
              <CheckCircleIcon className="size-4 shrink-0" />
              Back online. Syncing your changes…
            </>
        ) : (
            <>
              <SignalSlashIcon className="size-4 shrink-0" />
              You’re offline. Changes will sync when you reconnect.
            </>
        )}
      </div>
  )
}

/** A dot and a word, for inside other components. */
export function NetworkStatusBadge() {
  const hydrated = useHydrated()
  const { isOnline } = useNetworkStatus()
  // Assumed online until the browser says otherwise, for the same reason as above
  const online = !hydrated || isOnline
  return (
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
      <span className={clsx('size-2 rounded-full', online ? 'bg-success' : 'animate-pulse bg-danger')} />
        {online ? 'Online' : 'Offline'}
    </span>
  )
}

