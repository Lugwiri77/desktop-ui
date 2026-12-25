'use client'

/**
 * Members, households and groups (staff with Manage the congregation).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { type FaithGroup, type FaithMember, type MemberRole, faithApi, STATUS_LABEL } from '@/lib/faith-api'
import { EmptyState, LoadingRows, Notice, Panel } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'
import { date, Field, msg, OVERVIEW_KEY } from './ui'

const MEMBERS_KEY = ['faith', 'members']
const HOUSEHOLDS_KEY = ['faith', 'households']
const GROUPS_KEY = ['faith', 'groups']

const STATUS_COLOR: Record<string, 'green' | 'amber' | 'zinc' | 'sky' | 'red'> = {
    member: 'green',
    visitor: 'sky',
    pending: 'amber',
    invited: 'zinc',
    declined: 'red',
    left: 'zinc',
    removed: 'red',
}

const ROLE_LABEL: Record<MemberRole, string> = { member: 'Member', leader: 'Leader', clergy: 'Clergy' }

// ---------------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------------

export function Members() {
    const qc = useQueryClient()
    const [status, setStatus] = useState('')
    const [search, setSearch] = useState('')
    const [household, setHousehold] = useState('')
    const q = useQuery({
        queryKey: [...MEMBERS_KEY, status, search, household],
        queryFn: () => faithApi.members({ status, q: search.trim(), household }),
        refetchInterval: 30_000,
    })
    const households = useQuery({ queryKey: HOUSEHOLDS_KEY, queryFn: faithApi.households })
    const [adding, setAdding] = useState(false)
    const [open, setOpen] = useState<FaithMember | null>(null)
    const [ending, setEnding] = useState<{ m: FaithMember; how: 'decline' | 'remove' } | null>(null)
    const [error, setError] = useState<string | null>(null)
    const refresh = () => {
        qc.invalidateQueries({ queryKey: MEMBERS_KEY })
        qc.invalidateQueries({ queryKey: OVERVIEW_KEY })
        qc.invalidateQueries({ queryKey: HOUSEHOLDS_KEY })
    }
    const approve = useMutation({
        mutationFn: faithApi.approve,
        onMutate: () => setError(null),
        onSuccess: refresh,
        onError: (e) => setError(msg(e)),
    })
    const list = q.data ?? []
    return (
        <div className="space-y-6">
            <Panel
                title="Members"
                actions={
                    <Button color="dark/zinc" onClick={() => setAdding(true)}>
                        <PlusIcon /> Add someone
                    </Button>
                }
            >
                <div className="mb-4 flex flex-wrap gap-3">
                    <div className="w-64">
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search names, phones, titles" />
                    </div>
                    <div className="w-48">
                        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                            <option value="">Current</option>
                            <option value="pending">Asked to join</option>
                            <option value="invited">Invited</option>
                            <option value="member">Members</option>
                            <option value="visitor">Visitors</option>
                            <option value="left">Left</option>
                            <option value="removed">Removed</option>
                            <option value="declined">Declined</option>
                        </Select>
                    </div>
                    <div className="w-56">
                        <Select value={household} onChange={(e) => setHousehold(e.target.value)}>
                            <option value="">All households</option>
                            {(households.data ?? []).map((h) => (
                                <option key={h.id} value={h.id}>
                                    {h.name}
                                </option>
                            ))}
                        </Select>
                    </div>
                </div>
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {error && <Notice tone="error">{error}</Notice>}
                {!q.isLoading && list.length === 0 && (
                    <EmptyState
                        title={search || status || household ? 'Nobody matches' : 'No members yet'}
                        text="People join from your page in the Spreang app. You can also invite someone by their Kastaem phone number or username, or record someone without the app."
                    />
                )}
                {list.length > 0 && (
                    <table className="w-full text-left text-sm">
                        <thead className="text-xs text-zinc-500">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Name</th>
                                <th className="py-2 pr-4 font-medium">Role</th>
                                <th className="py-2 pr-4 font-medium">Household and groups</th>
                                <th className="py-2 pr-4 font-medium">Status</th>
                                <th className="py-2 font-medium" />
                            </tr>
                        </thead>
                        <tbody>
                            {list.map((m) => (
                                <tr key={m.id} className="border-t border-line align-top">
                                    <td className="py-2 pr-4">
                                        <button className="text-left font-medium text-ink hover:underline" onClick={() => setOpen(m)}>
                                            {m.name}
                                        </button>
                                        <p className="text-xs text-zinc-500">
                                            {m.phone ?? ''}
                                            {m.inTheApp ? ' · uses the app' : ' · recorded by the office'}
                                        </p>
                                    </td>
                                    <td className="py-2 pr-4">
                                        {ROLE_LABEL[m.role]}
                                        {m.title && <span className="text-zinc-500"> · {m.title}</span>}
                                    </td>
                                    <td className="py-2 pr-4 text-zinc-600 dark:text-zinc-300">{[m.household, ...m.groups].filter(Boolean).join(', ') || '—'}</td>
                                    <td className="py-2 pr-4">
                                        <Badge color={STATUS_COLOR[m.status]}>{STATUS_LABEL[m.status]}</Badge>
                                    </td>
                                    <td className="py-2 text-right">
                                        <div className="flex justify-end gap-1">
                                            {m.status === 'pending' && (
                                                <Button plain disabled={approve.isPending} onClick={() => approve.mutate(m.id)}>
                                                    Approve
                                                </Button>
                                            )}
                                            {(m.status === 'pending' || m.status === 'invited') && (
                                                <Button plain onClick={() => setEnding({ m, how: 'decline' })}>
                                                    {m.status === 'invited' ? 'Cancel invitation' : 'Decline'}
                                                </Button>
                                            )}
                                            {(m.status === 'member' || m.status === 'visitor') && (
                                                <Button plain onClick={() => setOpen(m)}>
                                                    Edit
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </Panel>
            <Households />
            {adding && <AddMember onClose={() => setAdding(false)} onDone={refresh} />}
            {open && <EditMember m={open} onClose={() => setOpen(null)} onDone={refresh} onRemove={() => (setEnding({ m: open, how: 'remove' }), setOpen(null))} />}
            {ending && <EndMembership {...ending} onClose={() => setEnding(null)} onDone={refresh} />}
        </div>
    )
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
    const households = useQuery({ queryKey: HOUSEHOLDS_KEY, queryFn: faithApi.households })
    const [how, setHow] = useState<'invite' | 'record'>('invite')
    const [f, setF] = useState({ who: '', firstName: '', lastName: '', phone: '', status: 'member' as 'member' | 'visitor', consent: false, householdId: '' })
    const [done, setDone] = useState<string | null>(null)
    const add = useMutation({
        mutationFn: () => (how === 'invite' ? faithApi.invite(f.who.trim(), f.householdId) : faithApi.record({ ...f })),
        onSuccess: (r) => {
            onDone()
            setDone(r.message)
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add someone</DialogTitle>
            <DialogBody>
                {done ? (
                    <p className="text-sm text-zinc-600 dark:text-zinc-300">{done}</p>
                ) : (
                    <div className="space-y-4">
                        <Select value={how} onChange={(e) => setHow(e.target.value as 'invite' | 'record')}>
                            <option value="invite">They use the Spreang app: invite them</option>
                            <option value="record">They don&apos;t use the app: record them</option>
                        </Select>
                        {how === 'invite' ? (
                            <>
                                <Field label="Their Kastaem phone number or username">
                                    <Input value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} placeholder="0712 345 678 or @wanjiru" autoFocus />
                                </Field>
                                <p className="text-xs text-zinc-500">They get an invitation in the app and become a member only when they accept it.</p>
                            </>
                        ) : (
                            <>
                                <div className="grid grid-cols-2 gap-4">
                                    <Field label="First name">
                                        <Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} autoFocus />
                                    </Field>
                                    <Field label="Last name">
                                        <Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
                                    </Field>
                                    <Field label="Phone" hint="If they join in the app later, this links them">
                                        <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0712 345 678" />
                                    </Field>
                                    <Field label="As">
                                        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as 'member' | 'visitor' })}>
                                            <option value="member">A member</option>
                                            <option value="visitor">A visitor to follow up</option>
                                        </Select>
                                    </Field>
                                </div>
                                <label className="flex items-start gap-2 text-sm">
                                    <input type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
                                    <span>They told me they agree to be in our member list. (Belonging to a congregation is sensitive information: record only people who agreed.)</span>
                                </label>
                            </>
                        )}
                        <Field label="Household" hint="Optional">
                            <Select value={f.householdId} onChange={(e) => setF({ ...f, householdId: e.target.value })}>
                                <option value="">None</option>
                                {(households.data ?? []).map((h) => (
                                    <option key={h.id} value={h.id}>
                                        {h.name}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        {add.error && <Notice tone="error">{msg(add.error)}</Notice>}
                    </div>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    {done ? 'Close' : 'Cancel'}
                </Button>
                {!done && (
                    <Button color="dark/zinc" disabled={add.isPending || (how === 'record' && !f.consent)} onClick={() => add.mutate()}>
                        {add.isPending ? 'Adding…' : how === 'invite' ? 'Invite' : 'Record'}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

function EditMember({ m, onClose, onDone, onRemove }: { m: FaithMember; onClose: () => void; onDone: () => void; onRemove: () => void }) {
    const households = useQuery({ queryKey: HOUSEHOLDS_KEY, queryFn: faithApi.households })
    const current = m.status === 'member' || m.status === 'visitor'
    const [f, setF] = useState({
        role: m.role,
        title: m.title ?? '',
        householdId: m.householdId ?? '',
        notes: m.notes ?? '',
        status: m.status,
        firstName: m.firstName,
        lastName: m.lastName,
        phone: m.phone ?? '',
    })
    const save = useMutation({
        mutationFn: () =>
            faithApi.editMember(m.id, {
                role: f.role,
                title: f.title || null,
                householdId: f.householdId || null,
                notes: f.notes || null,
                status: f.status,
                ...(m.inTheApp ? {} : { firstName: f.firstName, lastName: f.lastName, phone: f.phone || null }),
            }),
        onSuccess: () => {
            onDone()
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{m.name}</DialogTitle>
            <DialogBody>
                <p className="mb-4 text-xs text-zinc-500">
                    {STATUS_LABEL[m.status]} · {m.inTheApp ? 'Uses the app (they keep their own name)' : 'Recorded by the office'}
                    {m.joinedAt ? ` · since ${date(m.joinedAt)}` : ''}
                    {m.statusNote ? ` · ${m.statusNote}` : ''}
                </p>
                {current ? (
                    <div className="grid grid-cols-2 gap-4">
                        {!m.inTheApp && (
                            <>
                                <Field label="First name">
                                    <Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
                                </Field>
                                <Field label="Last name">
                                    <Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
                                </Field>
                                <Field label="Phone" wide>
                                    <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                                </Field>
                            </>
                        )}
                        <Field label="Role">
                            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as MemberRole })}>
                                {(Object.keys(ROLE_LABEL) as MemberRole[]).map((r) => (
                                    <option key={r} value={r}>
                                        {ROLE_LABEL[r]}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Title" hint="Like Pastor, Elder, Imam, Usher">
                            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
                        </Field>
                        <Field label="Member or visitor">
                            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as 'member' | 'visitor' })}>
                                <option value="member">Member</option>
                                <option value="visitor">Visitor</option>
                            </Select>
                        </Field>
                        <Field label="Household">
                            <Select value={f.householdId} onChange={(e) => setF({ ...f, householdId: e.target.value })}>
                                <option value="">None</option>
                                {(households.data ?? []).map((h) => (
                                    <option key={h.id} value={h.id}>
                                        {h.name}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Office notes" hint="Only your permitted staff see these; they're deleted if the person leaves" wide>
                            <Textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
                        </Field>
                    </div>
                ) : (
                    <p className="text-sm text-zinc-600">They aren&apos;t a current member.</p>
                )}
                {save.error && <Notice tone="error" className="mt-4">{msg(save.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                {current && (
                    <Button plain className="mr-auto" onClick={onRemove}>
                        Remove from the congregation
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                {current && (
                    <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                        {save.isPending ? 'Saving…' : 'Save'}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

function EndMembership({ m, how, onClose, onDone }: { m: FaithMember; how: 'decline' | 'remove'; onClose: () => void; onDone: () => void }) {
    const [reason, setReason] = useState('')
    const end = useMutation({
        mutationFn: () => (how === 'remove' ? faithApi.remove(m.id, reason) : faithApi.decline(m.id, reason)),
        onSuccess: () => {
            onDone()
            onClose()
        },
    })
    const title = how === 'remove' ? `Remove ${m.name}?` : m.status === 'invited' ? `Cancel ${m.name}'s invitation?` : `Decline ${m.name}?`
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogBody>
                {how === 'remove' && (
                    <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-300">
                        They&apos;re taken out of every group, their open prayer requests are closed, and your notes on them are deleted. Their past gifts stay in your giving records.
                    </p>
                )}
                <Field label="Why" hint="Optional; kept with the record">
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
                {end.error && <Notice tone="error" className="mt-4">{msg(end.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Keep them
                </Button>
                <Button color="red" disabled={end.isPending} onClick={() => end.mutate()}>
                    {how === 'remove' ? 'Remove' : 'Yes'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function Households() {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: HOUSEHOLDS_KEY, queryFn: faithApi.households })
    const [name, setName] = useState('')
    const add = useMutation({
        mutationFn: () => faithApi.addHousehold(name),
        onSuccess: () => {
            setName('')
            qc.invalidateQueries({ queryKey: HOUSEHOLDS_KEY })
        },
    })
    const remove = useMutation({
        mutationFn: faithApi.deleteHousehold,
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: HOUSEHOLDS_KEY })
            qc.invalidateQueries({ queryKey: MEMBERS_KEY })
        },
    })
    return (
        <Panel title="Households">
            <p className="-mt-3 mb-4 text-sm text-zinc-500">Keep a family together. Choose the household when you add or edit someone.</p>
            <div className="mb-4 flex gap-2">
                <div className="w-72">
                    <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="The Otieno family" />
                </div>
                <Button outline disabled={!name.trim() || add.isPending} onClick={() => add.mutate()}>
                    Add
                </Button>
            </div>
            {(add.error || remove.error) && <Notice tone="error">{msg(add.error || remove.error)}</Notice>}
            <div className="flex flex-wrap gap-2">
                {(q.data ?? []).map((h) => (
                    <span key={h.id} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-sm">
                        {h.name} <span className="text-zinc-500">{h.people}</span>
                        <button
                            className="text-zinc-400 hover:text-red-600"
                            title="Delete the household (the people stay)"
                            onClick={() => confirm(`Delete ${h.name}? The people in it stay members.`) && remove.mutate(h.id)}
                        >
                            ×
                        </button>
                    </span>
                ))}
            </div>
        </Panel>
    )
}

// ---------------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------------

export function Groups({ canEdit }: { canEdit: boolean }) {
    const q = useQuery({ queryKey: GROUPS_KEY, queryFn: faithApi.groups })
    const [editing, setEditing] = useState<FaithGroup | 'new' | null>(null)
    const [open, setOpen] = useState<FaithGroup | null>(null)
    const list = q.data ?? []
    return (
        <Panel
            title="Groups and ministries"
            actions={
                canEdit && (
                    <Button color="dark/zinc" onClick={() => setEditing('new')}>
                        <PlusIcon /> Add a group
                    </Button>
                )
            }
        >
            <p className="-mt-3 mb-4 text-sm text-zinc-500">Choir, youth, women&apos;s guild, cell groups, a madrasa class. Open groups show in the app for members to ask to join.</p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {!q.isLoading && list.length === 0 && <EmptyState title="No groups yet" />}
            <div className="grid gap-4 md:grid-cols-2">
                {list.map((g) => (
                    <div key={g.id} className={`rounded-lg border border-line p-4 ${g.active ? '' : 'opacity-50'}`}>
                        <div className="flex items-start justify-between gap-2">
                            <div>
                                <p className="font-medium text-ink">{g.name}</p>
                                <p className="text-xs text-zinc-500">
                                    {g.members} {g.members === 1 ? 'member' : 'members'}
                                    {g.meets ? ` · ${g.meets}` : ''}
                                    {g.openToJoin ? ' · open to join' : ' · closed'}
                                </p>
                            </div>
                            {g.waiting > 0 && <Badge color="amber">{g.waiting} waiting</Badge>}
                        </div>
                        {g.about && <p className="mt-2 text-sm text-ink-muted">{g.about}</p>}
                        {g.leaders.length > 0 && <p className="mt-2 text-xs text-zinc-500">Led by {g.leaders.join(', ')}</p>}
                        {canEdit && (
                            <div className="mt-3 flex gap-2">
                                <Button outline onClick={() => setOpen(g)}>
                                    People
                                </Button>
                                <Button plain onClick={() => setEditing(g)}>
                                    Edit
                                </Button>
                            </div>
                        )}
                    </div>
                ))}
            </div>
            {editing && <EditGroup g={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
            {open && <GroupPeople g={open} onClose={() => setOpen(null)} />}
        </Panel>
    )
}

function EditGroup({ g, onClose }: { g: FaithGroup | null; onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState({ name: g?.name ?? '', about: g?.about ?? '', meets: g?.meets ?? '', openToJoin: g?.openToJoin ?? true, active: g?.active ?? true })
    const save = useMutation({
        mutationFn: () => {
            const body = { name: f.name, about: f.about || null, meets: f.meets || null, openToJoin: f.openToJoin }
            return g ? faithApi.editGroup(g.id, { ...body, active: f.active }) : faithApi.addGroup(body)
        },
        onSuccess: (list) => {
            qc.setQueryData(GROUPS_KEY, list)
            qc.invalidateQueries({ queryKey: OVERVIEW_KEY })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{g ? `Edit ${g.name}` : 'Add a group'}</DialogTitle>
            <DialogBody>
                <div className="space-y-4">
                    <Field label="Name">
                        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Youth" autoFocus />
                    </Field>
                    <Field label="When it meets" hint="Optional">
                        <Input value={f.meets} onChange={(e) => setF({ ...f, meets: e.target.value })} placeholder="Saturdays at 4 pm, in the hall" />
                    </Field>
                    <Field label="About" hint="Optional">
                        <Textarea rows={3} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} />
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.openToJoin} onChange={(e) => setF({ ...f, openToJoin: e.target.checked })} />
                        Members can ask to join from the app
                    </label>
                    {g && (
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
                            The group is running
                        </label>
                    )}
                    {save.error && <Notice tone="error">{msg(save.error)}</Notice>}
                </div>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function GroupPeople({ g, onClose }: { g: FaithGroup; onClose: () => void }) {
    const qc = useQueryClient()
    const key = ['faith', 'group', g.id]
    const q = useQuery({ queryKey: key, queryFn: () => faithApi.groupMembers(g.id) })
    const everyone = useQuery({ queryKey: [...MEMBERS_KEY, 'member', '', ''], queryFn: () => faithApi.members({ status: 'member' }) })
    const [pick, setPick] = useState({ memberId: '', role: 'member' as 'member' | 'leader' })
    const act = useMutation({
        mutationFn: (fn: () => Promise<unknown>) => fn(),
        onSuccess: (list) => {
            qc.setQueryData(key, list)
            qc.invalidateQueries({ queryKey: GROUPS_KEY })
            qc.invalidateQueries({ queryKey: MEMBERS_KEY })
            setPick({ memberId: '', role: 'member' })
        },
    })
    const inIt = new Set((q.data ?? []).map((m) => m.memberId))
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>{g.name}</DialogTitle>
            <DialogBody>
                <div className="mb-4 flex gap-2">
                    <div className="flex-1">
                        <Select value={pick.memberId} onChange={(e) => setPick({ ...pick, memberId: e.target.value })}>
                            <option value="">Add a member…</option>
                            {(everyone.data ?? [])
                                .filter((m) => !inIt.has(m.id))
                                .map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.name}
                                    </option>
                                ))}
                        </Select>
                    </div>
                    <div className="w-36">
                        <Select value={pick.role} onChange={(e) => setPick({ ...pick, role: e.target.value as 'member' | 'leader' })}>
                            <option value="member">As a member</option>
                            <option value="leader">As a leader</option>
                        </Select>
                    </div>
                    <Button outline disabled={!pick.memberId || act.isPending} onClick={() => act.mutate(() => faithApi.addToGroup(g.id, pick.memberId, pick.role))}>
                        Add
                    </Button>
                </div>
                {act.error && <Notice tone="error">{msg(act.error)}</Notice>}
                {q.isLoading && <LoadingRows />}
                {!q.isLoading && (q.data ?? []).length === 0 && <p className="text-sm text-zinc-500">Nobody yet.</p>}
                <ul className="divide-y divide-line">
                    {(q.data ?? []).map((m) => (
                        <li key={m.memberId} className="flex items-center justify-between py-2 text-sm">
                            <span>
                                <span className="font-medium text-ink">{m.name}</span>
                                {m.role === 'leader' && <span className="text-zinc-500"> · leader</span>}
                                {m.phone && <span className="text-zinc-500"> · {m.phone}</span>}
                            </span>
                            <span className="flex gap-1">
                                {m.status === 'pending' && (
                                    <Button plain disabled={act.isPending} onClick={() => act.mutate(() => faithApi.approveInGroup(g.id, m.memberId))}>
                                        Let them in
                                    </Button>
                                )}
                                {m.status === 'active' && m.role === 'member' && (
                                    <Button plain disabled={act.isPending} onClick={() => act.mutate(() => faithApi.addToGroup(g.id, m.memberId, 'leader'))}>
                                        Make leader
                                    </Button>
                                )}
                                <Button plain disabled={act.isPending} onClick={() => act.mutate(() => faithApi.removeFromGroup(g.id, m.memberId))}>
                                    {m.status === 'pending' ? 'Decline' : 'Remove'}
                                </Button>
                            </span>
                        </li>
                    ))}
                </ul>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Done
                </Button>
            </DialogActions>
        </Dialog>
    )
}
