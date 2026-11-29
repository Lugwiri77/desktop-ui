'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ShieldCheck, UserMinus, UserPlus, X } from 'lucide-react';
import {
  addOrgMember,
  colleagueName,
  listColleagues,
  listOrgMembers,
  OrgMember,
  removeOrgMember,
} from '@/lib/org-chat-api';

interface Props {
  roomId: string;
  /** The room's creator, who cannot be removed. */
  createdBy: string;
  currentUserId: string;
  /** Whether this person may change the membership at all. */
  canManage: boolean;
  onClose: () => void;
}

export default function MembersPanel({
  roomId,
  createdBy,
  currentUserId,
  canManage,
  onClose,
}: Props) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: members = [], isLoading } = useQuery({
    queryKey: ['orgMembers', roomId],
    queryFn: () => listOrgMembers(roomId),
  });

  // Fetched only when it can be acted on. Non-managers see the roster, not the directory.
  //
  // Always refetched on open, and never served stale. The list is persisted across
  // reloads, so a five-minute staleTime meant a colleague added to the organisation
  // minutes ago was simply absent from the picker with no way to force a refresh —
  // which looks exactly like the feature being broken.
  const { data: colleagues = [], isFetching: loadingColleagues } = useQuery({
    queryKey: ['colleagues'],
    queryFn: listColleagues,
    enabled: canManage,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const memberIds = useMemo(() => new Set(members.map((m) => m.user_id)), [members]);

  // A searchable list of who is left, rather than a field to paste an id into. The id is
  // not something an administrator would know, and asking for it was the reason this
  // panel exists in this shape.
  const addable = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return colleagues
      .filter((c) => !memberIds.has(c.id))
      .filter((c) => {
        if (!q) return true;
        return (
          colleagueName(c).toLowerCase().includes(q) ||
          (c.username ?? '').toLowerCase().includes(q) ||
          (c.department ?? '').toLowerCase().includes(q) ||
          (c.designation ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => colleagueName(a).localeCompare(colleagueName(b)));
  }, [colleagues, memberIds, filter]);

  const invalidate = (updated: OrgMember[]) => {
    qc.setQueryData(['orgMembers', roomId], updated);
    // The roster is what resolves sender names in the transcript.
    qc.invalidateQueries({ queryKey: ['orgMessages', roomId] });
    qc.invalidateQueries({ queryKey: ['orgRooms'] });
  };

  const add = useMutation({
    mutationFn: (userId: string) => addOrgMember(roomId, userId),
    onSuccess: (updated) => {
      setError(null);
      setFilter('');
      invalidate(updated);
    },
    onError: (e: Error) => setError(e.message),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => removeOrgMember(roomId, userId),
    onSuccess: (updated) => {
      setError(null);
      invalidate(updated);
    },
    onError: (e: Error) => setError(e.message),
  });

  const promote = useMutation({
    // Re-adding with is_admin is how rights are changed: the endpoint is idempotent and
    // updates in place rather than needing a separate route.
    mutationFn: ({ userId, isAdmin }: { userId: string; isAdmin: boolean }) =>
      addOrgMember(roomId, userId, isAdmin),
    onSuccess: (updated) => {
      setError(null);
      invalidate(updated);
    },
    onError: (e: Error) => setError(e.message),
  });

  return (
    <div className="flex w-80 shrink-0 flex-col border-l border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
          Members {members.length > 0 && <span className="text-zinc-400">({members.length})</span>}
        </h3>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}

        {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}

        <ul className="space-y-1">
          {members.map((m) => {
            const isCreator = m.user_id === createdBy;
            const isSelf = m.user_id === currentUserId;
            return (
              <li
                key={m.user_id}
                className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-900"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-900 dark:text-white">
                    {m.name || m.username || m.user_id.slice(0, 8)}
                    {isSelf && <span className="text-zinc-400"> · you</span>}
                  </p>
                  <p className="truncate text-xs text-zinc-500">
                    {[
                      m.staff_type === 'administrator' ? 'Administrator' : 'Staff',
                      m.department,
                      isCreator ? 'created this room' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                {m.is_admin && (
                  // Wrapped rather than titled directly: lucide icons do not take a
                  // `title` prop.
                  <span title="Can manage this room" className="shrink-0">
                    <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
                  </span>
                )}

                {canManage && !isCreator && (
                  <div className="flex shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100">
                    <button
                      onClick={() =>
                        promote.mutate({ userId: m.user_id, isAdmin: !m.is_admin })
                      }
                      disabled={promote.isPending}
                      title={m.is_admin ? 'Remove room management' : 'Let them manage this room'}
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 disabled:opacity-40 dark:hover:bg-zinc-700"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => remove.mutate(m.user_id)}
                      disabled={remove.isPending}
                      title="Remove from this room"
                      className="rounded p-1 text-zinc-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {canManage && (
          <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">
              Add a colleague
            </p>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search by name, username or department"
                className="w-full rounded-md border border-zinc-300 py-1.5 pl-8 pr-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>

            <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
              {addable.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => add.mutate(c.id)}
                    disabled={add.isPending}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-900"
                  >
                    <UserPlus className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-zinc-900 dark:text-white">
                        {colleagueName(c)}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {[
                          c.staff_type === 'administrator' ? 'Administrator' : 'Staff',
                          c.department,
                          c.designation,
                        ]
                          .filter(Boolean)
                          .join(' · ') || c.username}
                      </p>
                    </div>
                  </button>
                </li>
              ))}

              {addable.length === 0 && (
                <li className="px-2 py-1.5 text-sm text-zinc-500">
                  {loadingColleagues
                    ? 'Loading colleagues…'
                    : colleagues.length === 0
                      ? 'No colleagues found for this organisation.'
                      : filter.trim()
                        ? 'Nobody matches that.'
                        : 'Everyone is already in this room.'}
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
