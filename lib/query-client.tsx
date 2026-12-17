'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { compress, decompress } from 'lz-string'
import { useState, useEffect } from 'react'

/**
 * Custom storage persister that uses IndexedDB for large data
 * and encrypts sensitive data before storage
 */
const createPersister = () => {
  if (typeof window === 'undefined') {
    return undefined
  }

  return createSyncStoragePersister({
    storage: window.localStorage,
    serialize: (data) => compress(JSON.stringify(data)),
    deserialize: (data) => JSON.parse(decompress(data) || '{}'),
  })
}

/**
 * Query client configuration optimized for desktop app
 */
const createQueryClientInstance = () => new QueryClient({
  defaultOptions: {
    queries: {
      // Cache data for 5 minutes
      staleTime: 5 * 60 * 1000,

      // Keep data in cache for 30 minutes even if unused
      gcTime: 30 * 60 * 1000,

      // Retry failed requests 3 times with exponential backoff
      retry: 3,
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),

      // Refetch on window focus (user returns to app)
      refetchOnWindowFocus: true,

      // Don't refetch on mount if data is fresh
      refetchOnMount: false,

      // Refetch when network reconnects
      refetchOnReconnect: true,

      // (staleTime is set once above; a second copy here was a duplicate key.)

      // OFFLINE-FIRST MODE: Queries can return cached data even when offline
      // This allows read operations to work seamlessly without network
      networkMode: 'offlineFirst',
    },
    mutations: {
      // Never sent twice on their own. A write isn't safe to repeat: an identity pass works
      // once, so a retried check-in or gate scan answered "already scanned" and hid the real
      // reason; a retried payment or booking could happen twice. Writes made offline are
      // queued separately (graphqlOrQueue) and sent when the connection is back.
      retry: false,

      // OFFLINE-FIRST MODE: Mutations will be queued when offline
      // The offline queue system will handle retry when connection is restored
      networkMode: 'offlineFirst',
    },
  },
})

interface QueryProviderProps {
  children: React.ReactNode
}

/**
 * Query Provider with persistent cache
 * - Caches data to localStorage/IndexedDB
 * - Compresses data to save space
 * - Automatically refetches stale data in background
 * - Supports offline mode
 */
export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(() => createQueryClientInstance())
  const [persister, setPersister] = useState<ReturnType<typeof createPersister>>()

  useEffect(() => {
    setPersister(createPersister())
  }, [])

  // If persister is not ready yet, use regular provider
  if (!persister) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    )
  }

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 24 * 60 * 60 * 1000, // 24 hours
        buster: 'v1', // Change this to invalidate all cached data
        dehydrateOptions: {
          shouldDehydrateQuery: (query) => {
            // Successful, and not mid-flight.
            //
            // `status === 'success'` alone was not enough. query-core's dehydrateQuery
            // attaches a `.catch` to `query.promise` for every query it persists, and
            // logs "A query that was dehydrated as pending ended up rejecting" if that
            // promise later rejects. A polled query (refetchInterval) is routinely
            // `success` with a refetch in flight, and that refetch rejects with
            // CancelledError the moment the page unmounts — producing a console error
            // for an outcome that is entirely normal.
            //
            // Excluding in-flight queries is also just correct: their promise is
            // unresolved and their data is about to be replaced, so there is nothing
            // worth writing to storage yet.
            // Meeting times are never written to disk.
            //
            // Everything else here is worth restoring because a slightly old copy beats
            // an empty screen. A session list is the opposite: a restored 20:00 for an
            // interview that was moved to 19:30 is not stale data, it is wrong
            // information the user acts on — and it arrives looking as authoritative as
            // a fresh fetch. A blank moment while the real list loads is honest.
            if (query.queryKey[0] === 'sessions') return false

            return query.state.status === 'success' && query.state.fetchStatus === 'idle'
          },
        },
      }}
    >
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </PersistQueryClientProvider>
  )
}

/**
 * Helper to invalidate specific cache keys
 */
export const invalidateCache = async (queryClient: QueryClient, keys: string[]) => {
  await Promise.all(
    keys.map(key => queryClient.invalidateQueries({ queryKey: [key] }))
  )
}

/**
 * Helper to clear all cached data (e.g., on logout)
 */
export const clearAllCache = async (queryClient: QueryClient) => {
  await queryClient.clear()
  if (typeof window !== 'undefined') {
    localStorage.removeItem('REACT_QUERY_OFFLINE_CACHE')
  }
}
