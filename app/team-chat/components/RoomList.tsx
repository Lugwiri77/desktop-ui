/**
 * The rooms this person belongs to, with unread counts.
 *
 * Polled once a minute rather than pushed: rooms rarely change, and the open room keeps
 * itself current. No 'use client': only the Team chat page imports it.
 */

import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { HashtagIcon, MegaphoneIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/16/solid'
import { listOrgRooms, normalizeRoomType, OrgRoom, roomTypeLabel } from '@/lib/org-chat-api'
import { LoadingRows } from '../../components/kastaem-kit'

interface Props {
  selectedRoomId: string | null
  onSelect: (room: OrgRoom) => void
  /** Only administrators may create rooms. */
  canCreate: boolean
  onCreate: () => void
}

function RoomIcon({ roomType }: { roomType: string }) {
  switch (normalizeRoomType(roomType)) {
    case 'officialannouncement':
      return <MegaphoneIcon className="size-4 shrink-0" />
    case 'businessdepartment':
    case 'institutiondepartment':
      return <HashtagIcon className="size-4 shrink-0" />
    default:
      return <UserGroupIcon className="size-4 shrink-0" />
  }
}

export default function RoomList({ selectedRoomId, onSelect, canCreate, onCreate }: Props) {
  const { data: rooms = [], isLoading } = useQuery({
    queryKey: ['orgRooms'],
    queryFn: listOrgRooms,
    refetchInterval: 60_000,
  })

  return (
      <aside className="flex w-72 shrink-0 flex-col border-r border-line bg-canvas/60">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Rooms</h2>
          {canCreate && (
              <button type="button" onClick={onCreate} title="New room" className="rounded-md p-1 text-ink-faint hover:bg-primary-soft hover:text-primary">
                <PlusIcon className="size-4" />
              </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {isLoading && (
              <div className="p-2">
                <LoadingRows rows={4} />
              </div>
          )}

          {!isLoading && rooms.length === 0 && (
              <p className="px-2 py-3 text-sm text-ink-faint">
                {canCreate ? 'No rooms yet. Create one for a department or a standing group.' : 'You’re not in any rooms yet. An administrator can add you.'}
              </p>
          )}

          {rooms.map((room) => {
            const active = room.id === selectedRoomId
            const unread = room.unread_count ?? 0
            return (
                <button
                    key={room.id}
                    type="button"
                    onClick={() => onSelect(room)}
                    className={clsx(
                        'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors',
                        active ? 'bg-primary text-white' : 'text-ink-faint hover:bg-white',
                    )}
                >
                  <RoomIcon roomType={room.room_type} />
                  <div className="min-w-0 flex-1">
                    <p className={clsx('truncate text-sm font-medium', active ? 'text-white' : 'text-ink')}>{room.name}</p>
                    <p className={clsx('truncate text-xs', active ? 'text-navy-200' : 'text-ink-faint')}>
                      {room.department ? `${roomTypeLabel(room.room_type)} · ${room.department}` : roomTypeLabel(room.room_type)}
                    </p>
                  </div>
                  {unread > 0 && (
                      <span className={clsx('shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums', active ? 'bg-white text-primary' : 'bg-accent-hover text-white')}>
                  {unread > 99 ? '99+' : unread}
                </span>
                  )}
                </button>
            )
          })}
        </div>
      </aside>
  )
}



