'use client';

import { useQuery } from '@tanstack/react-query';
import { Hash, Megaphone, Plus, Users } from 'lucide-react';
import { listOrgRooms, normalizeRoomType, OrgRoom, roomTypeLabel } from '@/lib/org-chat-api';

interface Props {
  selectedRoomId: string | null;
  onSelect: (room: OrgRoom) => void;
  /** Only administrators may create rooms, so the button is theirs alone. */
  canCreate: boolean;
  onCreate: () => void;
}

function RoomIcon({ roomType }: { roomType: string }) {
  switch (normalizeRoomType(roomType)) {
    case 'officialannouncement':
      return <Megaphone className="h-4 w-4 shrink-0 text-zinc-400" />;
    case 'businessdepartment':
    case 'institutiondepartment':
      return <Hash className="h-4 w-4 shrink-0 text-zinc-400" />;
    default:
      return <Users className="h-4 w-4 shrink-0 text-zinc-400" />;
  }
}

export default function RoomList({ selectedRoomId, onSelect, canCreate, onCreate }: Props) {
  const { data: rooms = [], isLoading } = useQuery({
    queryKey: ['orgRooms'],
    queryFn: listOrgRooms,
    // Polled rather than pushed. The rooms themselves change rarely; what changes is the
    // unread count, and a minute-scale refresh is enough for a list you are looking at
    // while the open room updates on its own.
    refetchInterval: 60_000,
  });

  return (
    <div className="flex w-72 shrink-0 flex-col border-r border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Rooms</h2>
        {canCreate && (
          <button
            onClick={onCreate}
            title="New room"
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {isLoading && <p className="px-4 py-3 text-sm text-zinc-500">Loading rooms…</p>}

        {!isLoading && rooms.length === 0 && (
          <p className="px-4 py-3 text-sm text-zinc-500">
            {canCreate
              ? 'No internal rooms yet. Create one for a department or a standing group.'
              : 'You are not in any internal rooms yet. An administrator can add you to one.'}
          </p>
        )}

        {rooms.map((room) => {
          const active = room.id === selectedRoomId;
          const unread = room.unread_count ?? 0;
          return (
            <button
              key={room.id}
              onClick={() => onSelect(room)}
              className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left ${
                active
                  ? 'bg-zinc-100 dark:bg-zinc-800'
                  : 'hover:bg-zinc-50 dark:hover:bg-zinc-900'
              }`}
            >
              <RoomIcon roomType={room.room_type} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900 dark:text-white">
                  {room.name}
                </p>
                <p className="truncate text-xs text-zinc-500">
                  {room.department
                    ? `${roomTypeLabel(room.room_type)} · ${room.department}`
                    : roomTypeLabel(room.room_type)}
                </p>
              </div>
              {unread > 0 && (
                <span className="shrink-0 rounded-full bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-white dark:bg-white dark:text-zinc-900">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
