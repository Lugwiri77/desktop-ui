/**
 * Who is in a room, and (for whoever manages it) adding, removing and giving room rights.
 *
 * The colleague list is fetched fresh each time it opens: it is saved between visits, and
 * a stale copy left out somebody registered minutes ago with no way to refresh it.
 *
 * No 'use client': only RoomView imports it.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, ShieldCheckIcon, UserMinusIcon, UserPlusIcon, XMarkIcon } from '@heroicons/react/16/solid'
import { addOrgMember, colleagueName, listColleagues, listOrgMembers, OrgMember, removeOrgMember } from '@/lib/org-chat-api'
import { LoadingRows, Notice } from '../../components/kastaem-kit'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { Button } from '../../components/button'
import { Input, InputGroup } from '../../components/input'

interface Props {
  roomId: string
  /** The room's creator, who can't be removed. */
  createdBy: string
  currentUserId: string
  /** Whether this person may change the membership. */
  canManage: boolean
  onClose: () => void
}

export default function MembersPanel({ roomId, createdBy, currentUserId, canManage, onClose }: Props) {
  const qc = useQueryClient()
  const [filter, setFilter] = useState('')
  const [removing, setRemoving] = useState<OrgMember | null>(null)

  const { data: members = [], isLoading } = useQuery({ queryKey: ['orgMembers', roomId], queryFn: () => listOrgMembers(roomId) })

  // Only for people who can act on it; others see the roster, not the directory
  const { data: colleagues = [], isFetching: loadingColleagues } = useQuery({
    queryKey: ['colleagues'],
    queryFn: listColleagues,
    enabled: canManage,
    staleTime: 0,
    refetchOnMount: 'always',
  })

  const memberIds = useMemo(() => new Set(members.map((m) => m.user_id)), [members])
  const addable = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return colleagues
        .filter((c) => !memberIds.has(c.id))
        .filter(
            (c) =>
                !q ||
                colleagueName(c).toLowerCase().includes(q) ||
                (c.username ?? '').toLowerCase().includes(q) ||
                (c.department ?? '').toLowerCase().includes(q) ||
                (c.designation ?? '').toLowerCase().includes(q),
        )
        .sort((a, b) => colleagueName(a).localeCompare(colleagueName(b)))
  }, [colleagues, memberIds, filter])

  const updated = (list: OrgMember[]) => {
    qc.setQueryData(['orgMembers', roomId], list)
    // The roster turns sender ids into names in the conversation
    qc.invalidateQueries({ queryKey: ['orgMessages', roomId] })
    qc.invalidateQueries({ queryKey: ['orgRooms'] })
  }

  const add = useMutation({
    mutationFn: (userId: string) => addOrgMember(roomId, userId),
    onSuccess: (list) => {
      setFilter('')
      updated(list)
    },
  })
  const remove = useMutation({
    mutationFn: (userId: string) => removeOrgMember(roomId, userId),
    onSuccess: (list) => {
      setRemoving(null)
      updated(list)
    },
  })
  // Adding again with is_admin changes their rights in place
  const promote = useMutation({
    mutationFn: ({ userId, isAdmin }: { userId: string; isAdmin: boolean }) => addOrgMember(roomId, userId, isAdmin),
    onSuccess: updated,
  })

  const failure = add.error ?? remove.error ?? promote.error
  const nameOf = (m: OrgMember) => m.name || m.username || m.user_id.slice(0, 8)

  return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold text-ink">
            Members {members.length > 0 && <span className="font-normal text-ink-faint">({members.length})</span>}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-ink-faint hover:bg-line-soft hover:text-ink">
            <XMarkIcon className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          {failure && <Notice tone="error" className="mb-3">{(failure as Error).message}</Notice>}
          {isLoading && <LoadingRows rows={3} />}

          <ul className="space-y-0.5">
            {members.map((m) => {
              const isCreator = m.user_id === createdBy
              return (
                  <li key={m.user_id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-canvas">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink">
                        {nameOf(m)}
                        {m.user_id === currentUserId && <span className="text-ink-faint"> · you</span>}
                      </p>
                      <p className="truncate text-xs text-ink-faint">
                        {[m.staff_type === 'administrator' ? 'Administrator' : 'Staff', m.department, isCreator ? 'created this room' : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>

                    {m.is_admin && (
                        <span title="Manages this room" className="shrink-0 text-accent-text">
                    <ShieldCheckIcon className="size-4" />
                  </span>
                    )}

                    {canManage && !isCreator && (
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                              type="button"
                              onClick={() => promote.mutate({ userId: m.user_id, isAdmin: !m.is_admin })}
                              disabled={promote.isPending}
                              title={m.is_admin ? 'Stop them managing this room' : 'Let them manage this room'}
                              className="rounded p-1 text-ink-faint hover:bg-primary-soft hover:text-primary disabled:opacity-40"
                          >
                            <ShieldCheckIcon className="size-4" />
                          </button>
                          <button
                              type="button"
                              onClick={() => setRemoving(m)}
                              title="Remove from this room"
                              className="rounded p-1 text-ink-faint hover:bg-danger-soft hover:text-danger"
                          >
                            <UserMinusIcon className="size-4" />
                          </button>
                        </div>
                    )}
                  </li>
              )
            })}
          </ul>

          {canManage && (
              <div className="mt-5 border-t border-line pt-4">
                <p className="mb-2 text-xs font-semibold tracking-wide text-ink-faint uppercase">Add a colleague</p>
                <InputGroup>
                  <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                  <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Name, username or department" aria-label="Search colleagues" />
                </InputGroup>

                <ul className="mt-2 max-h-64 space-y-0.5 overflow-y-auto">
                  {addable.map((c) => (
                      <li key={c.id}>
                        <button
                            type="button"
                            onClick={() => add.mutate(c.id)}
                            disabled={add.isPending}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-primary-soft disabled:opacity-40"
                        >
                          <UserPlusIcon className="size-4 shrink-0 text-primary" />
                          <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{colleagueName(c)}</span>
                      <span className="block truncate text-xs text-ink-faint">
                        {[c.staff_type === 'administrator' ? 'Administrator' : 'Staff', c.department, c.designation].filter(Boolean).join(' · ') || c.username}
                      </span>
                    </span>
                        </button>
                      </li>
                  ))}
                  {addable.length === 0 && (
                      <li className="px-2 py-1.5 text-sm text-ink-faint">
                        {loadingColleagues
                            ? 'Loading colleagues…'
                            : colleagues.length === 0
                                ? 'No colleagues found.'
                                : filter.trim()
                                    ? 'Nobody matches that.'
                                    : 'Everyone is already in this room.'}
                      </li>
                  )}
                </ul>
              </div>
          )}
        </div>

        <Alert open={!!removing} onClose={() => setRemoving(null)}>
          <AlertTitle>Remove {removing ? nameOf(removing) : ''} from this room?</AlertTitle>
          <AlertDescription>They stop seeing it and its meetings. What they wrote stays.</AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setRemoving(null)}>
              Keep them
            </Button>
            <Button className="btn-danger" onClick={() => removing && remove.mutate(removing.user_id)} disabled={remove.isPending}>
              Remove
            </Button>
          </AlertActions>
        </Alert>
      </aside>
  )
}


