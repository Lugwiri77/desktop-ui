# Cached data, offline behaviour and live connections

## The query cache

All server data goes through TanStack Query (`lib/query-client.tsx`):

| Setting | Value | Effect |
|---|---|---|
| `staleTime` | 5 minutes | a screen opened again within 5 minutes doesn't refetch |
| `gcTime` | 30 minutes | unused data stays in memory this long |
| `retry` | 3 (queries), 1 (mutations) | backoff up to 30 s |
| `refetchOnWindowFocus`, `refetchOnReconnect` | on | returning to the app or regaining the network refreshes |
| `networkMode` | `offlineFirst` | a cached answer is shown even with no network |

**The cache is saved to disk:** `localStorage` key `REACT_QUERY_OFFLINE_CACHE`,
compressed with lz-string, kept 24 hours. On the next launch the app shows the saved
copy at once and refreshes it in the background. Change `buster` (now `v1`) to
discard every saved copy after a breaking change.

Saved: successful queries that aren't refetching. **Not saved:** anything under the
`sessions` key (meetings and interviews), because a restored old time is wrong
information, not just stale.

The saved cache is compressed, **not encrypted**. It holds the organisation's data
(staff, visitors, payments), so the machine's own account security is what protects it.
Signing out deletes it (`logout` in `lib/api.ts` clears `localStorage` except device
settings, and `useSignOut` clears the in-memory copy).

Shared query keys live in `lib/hooks/use-cached-api.ts` (`QueryKeys`, `useStaffList`).
Two screens using the same key share one request; after a change, invalidate the key
(`invalidateCache` in `lib/query-client.tsx`) instead of refetching by hand.

## Offline

What works without a network:

- **Reading:** any screen whose data is in the cache shows it.
  `NetworkStatusIndicator` (in `app/layout.tsx`) tells the user they're offline. Online
  status comes from the browser (`navigator.onLine`, `lib/hooks/useNetworkStatus.ts`):
  it notices a lost connection, not an unreachable server.
- **Writing, most screens:** refused at once with "You're offline, so this wasn't
  saved". `apiRequest` (`lib/api.ts`) checks before sending: any non-GET request or
  GraphQL `mutation` fails while `navigator.onLine` is false. Reads still go ahead.
- **Writing, record keeping:** saved and sent later. These go through `graphqlOrQueue`
  (`lib/graphql.ts`):

  | Change | Function (`lib/education-api.ts`) |
  |---|---|
  | Diary entry | `addDiaryEntry` |
  | Diary assignment | `addDiaryAssignment` |
  | Timetable slot | `addTimetableSlot` |
  | Book return | `returnBook` |

  Offline, the exact GraphQL request is stored and the screen gets a "saved offline"
  success. Only these qualify: their answer is just success and a message, they're
  still right hours later, and the server re-checks them on arrival. Gate check-ins,
  payments, approvals and chat are never queued.

How the queue works:

- `lib/offline-queue.ts`: requests in `localStorage` (`offline_mutation_queue_v2`; v1
  held form values that couldn't be replayed), at most 100 (a 101st change is refused,
  not swapped for an older one), dropped after 7 days.
- A request is queued only when the browser already says it's offline, so it never also
  reached the server and replaying can't duplicate it.
- `lib/offline-sync-manager.tsx` (`OfflineSyncProvider` in `app/layout.tsx`) sends the
  queue through `apiRequest` (token, refresh) when the connection returns, when the app
  starts online with changes left over, and on "Sync now". A change the server refuses
  stays in the queue as failed, with the server's reason. Afterwards every query is
  refreshed.
- `OfflineQueueBadge` and `OfflineQueueDialog`: show and manage queued changes.

To queue another write, call `graphqlOrQueue` in its API function, only if it meets the
three conditions above.

## Live connections

| Connection | File | Server | Used by |
|---|---|---|---|
| Chat WebSocket | `lib/chat-websocket.ts` | `GET /api/spreang-chat/ws` ([../../backend/SPREANG_CHAT_DOCUMENTATION.md](../../backend/SPREANG_CHAT_DOCUMENTATION.md)) | Team chat, meetings and calls (`lib/hooks/use-session-call.ts`) |

It sends the access token in its first message, not in the URL, and reconnects up to
6 times with a growing delay (2 s to 30 s).

Everything else that changes on its own (reception queues, gate activity, approvals)
is polled with `refetchInterval` on its query.
