'use client'

/**
 * Prayer requests (Pastoral care) and appeals and pledges (administrators).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type AppealFund, type PrayerRequest, faithApi, kes } from '@/lib/faith-api'
import { EmptyState, LoadingRows, Notice, Panel, StatGrid } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'
import { date, Field, msg, OVERVIEW_KEY, when } from './ui'

const PRAYER_COLOR = { open: 'amber', praying: 'sky', answered: 'green', closed: 'zinc' } as const
const PRAYER_LABEL = { open: 'New', praying: 'Praying', answered: 'Answered', closed: 'Closed' }

export function Prayer() {
    const qc = useQueryClient()
    const [status, setStatus] = useState('')
    const key = ['faith', 'prayer', status]
    const q = useQuery({ queryKey: key, queryFn: () => faithApi.prayers(status), refetchInterval: 30_000 })
    const [answering, setAnswering] = useState<PrayerRequest | null>(null)
    const list = q.data ?? []
    return (
        <Panel
            title="Prayer requests"
            actions={
                <div className="w-44">
                    <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                        <option value="">Still open</option>
                        <option value="open">New</option>
                        <option value="praying">Praying</option>
                        <option value="answered">Answered</option>
                        <option value="closed">Closed</option>
                        <option value="all">All</option>
                    </Select>
                </div>
            }
        >
            <p className="-mt-3 mb-4 text-sm text-zinc-500">
                You always see who asked, so you can pray for them and reach them. “Anonymous” hides the name only from the congregation. You see a phone number only when
                they ask to be contacted.
            </p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {!q.isLoading && list.length === 0 && <EmptyState title="No prayer requests here" />}
            <ul className="divide-y divide-line">
                {list.map((r) => (
                    <li key={r.id} className="py-3">
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="text-sm whitespace-pre-line text-ink">{r.body}</p>
                                <p className="mt-1 text-xs text-zinc-500">
                                    {r.name}
                                    {r.phone ? ` · ${r.phone} (wants a call)` : ''} · {when(r.at)} ·{' '}
                                    {r.sharedWith === 'congregation' ? (r.anonymous ? 'Shared anonymously' : 'Shared with the congregation') : 'Private to you'}
                                </p>
                                {r.reply && (
                                    <p className="mt-2 rounded-md bg-zinc-50 p-2 text-sm text-ink-muted dark:bg-white/5">
                                        {r.repliedBy ?? 'You'}: {r.reply}
                                    </p>
                                )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <Badge color={PRAYER_COLOR[r.status]}>{PRAYER_LABEL[r.status]}</Badge>
                                {r.status !== 'answered' && r.status !== 'closed' && (
                                    <Button plain onClick={() => setAnswering(r)}>
                                        Reply
                                    </Button>
                                )}
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
            {answering && (
                <Answer
                    r={answering}
                    onClose={() => setAnswering(null)}
                    onDone={(list) => {
                        qc.setQueryData(key, list)
                        qc.invalidateQueries({ queryKey: ['faith', 'prayer'] })
                        qc.invalidateQueries({ queryKey: OVERVIEW_KEY })
                        setAnswering(null)
                    }}
                />
            )}
        </Panel>
    )
}

function Answer({ r, onClose, onDone }: { r: PrayerRequest; onClose: () => void; onDone: (l: PrayerRequest[]) => void }) {
    const [status, setStatus] = useState<'open' | 'praying' | 'closed'>(r.status === 'open' ? 'praying' : (r.status as 'praying'))
    const [reply, setReply] = useState('')
    const save = useMutation({ mutationFn: () => faithApi.answerPrayer(r.id, status, reply), onSuccess: onDone })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Reply to {r.name}</DialogTitle>
            <DialogBody>
                <p className="mb-4 rounded-md bg-zinc-50 p-3 text-sm whitespace-pre-line dark:bg-white/5">{r.body}</p>
                <div className="space-y-4">
                    <Field label="Message to them" hint="Optional. They see it in the app and get an alert">
                        <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="We're praying with you." />
                    </Field>
                    <Field label="Mark it">
                        <Select value={status} onChange={(e) => setStatus(e.target.value as 'open' | 'praying' | 'closed')}>
                            <option value="praying">Praying</option>
                            <option value="open">New</option>
                            <option value="closed">Closed</option>
                        </Select>
                    </Field>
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

// ---------------------------------------------------------------------------------
// Appeals and pledges
// ---------------------------------------------------------------------------------

const FUNDS_KEY = ['faith', 'funds']

export function Appeals() {
    const funds = useQuery({ queryKey: FUNDS_KEY, queryFn: faithApi.funds })
    const [fundId, setFundId] = useState('')
    const pledges = useQuery({ queryKey: ['faith', 'pledges', fundId], queryFn: () => faithApi.pledges(fundId), refetchInterval: 60_000 })
    const [editing, setEditing] = useState<AppealFund | null>(null)
    const list = pledges.data?.pledges ?? []
    return (
        <div className="space-y-6">
            <Panel title="Appeals">
                <p className="-mt-3 mb-4 text-sm text-zinc-500">
                    Give a fund a target and an end date to make it an appeal: members then see how much has been raised and can pledge towards it. Funds without a target
                    show no totals to members. Add funds in Giving funds and QR.
                </p>
                {funds.isLoading && <LoadingRows />}
                {funds.error && <Notice tone="error">{msg(funds.error)}</Notice>}
                {!funds.isLoading && (funds.data ?? []).length === 0 && <EmptyState title="No giving funds yet" text="Set up giving first (Money → Giving)." />}
                <div className="grid gap-4 md:grid-cols-2">
                    {(funds.data ?? []).map((f) => (
                        <div key={f.id} className="rounded-lg border border-line p-4">
                            <div className="flex items-start justify-between">
                                <p className="font-medium text-ink">{f.name}</p>
                                <Button plain onClick={() => setEditing(f)}>
                                    {f.targetKes ? 'Change' : 'Make it an appeal'}
                                </Button>
                            </div>
                            {f.targetKes ? (
                                <>
                                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10">
                                        <div className="h-full bg-primary" style={{ width: `${f.percent ?? 0}%` }} />
                                    </div>
                                    <p className="mt-2 text-xs text-zinc-500">
                                        {kes(f.raisedKes)} of {kes(f.targetKes)} ({f.percent ?? 0}%) · {f.pledges ?? 0} pledged
                                        {f.endsOn ? ` · by ${date(f.endsOn)}` : ''}
                                    </p>
                                </>
                            ) : (
                                <p className="mt-1 text-xs text-zinc-500">A regular fund</p>
                            )}
                        </div>
                    ))}
                </div>
            </Panel>
            <Panel
                title="Pledges"
                actions={
                    <div className="w-56">
                        <Select value={fundId} onChange={(e) => setFundId(e.target.value)}>
                            <option value="">All funds</option>
                            {(funds.data ?? []).map((f) => (
                                <option key={f.id} value={f.id}>
                                    {f.name}
                                </option>
                            ))}
                        </Select>
                    </div>
                }
            >
                <p className="-mt-3 mb-4 text-sm text-zinc-500">
                    A pledge is a promise, not a debt: members can cancel it, and it counts their gifts to the fund since pledging. Anonymous pledges show only the amount.
                </p>
                {pledges.data && (
                    <div className="mb-4">
                        <StatGrid
                            items={[
                                { label: 'Pledged', value: kes(pledges.data.pledgedKes) },
                                { label: 'Given towards pledges', value: kes(pledges.data.givenKes), tone: 'success' },
                                { label: 'Pledges', value: list.length },
                            ]}
                        />
                    </div>
                )}
                {pledges.isLoading && <LoadingRows />}
                {pledges.error && <Notice tone="error">{msg(pledges.error)}</Notice>}
                {!pledges.isLoading && list.length === 0 && <EmptyState title="No pledges yet" />}
                {list.length > 0 && (
                    <table className="w-full text-left text-sm">
                        <thead className="text-xs text-zinc-500">
                            <tr>
                                <th className="py-2 pr-4 font-medium">Who</th>
                                <th className="py-2 pr-4 font-medium">Fund</th>
                                <th className="py-2 pr-4 font-medium">Pledged</th>
                                <th className="py-2 pr-4 font-medium">Given</th>
                                <th className="py-2 pr-4 font-medium">By</th>
                                <th className="py-2 font-medium" />
                            </tr>
                        </thead>
                        <tbody>
                            {list.map((p) => (
                                <tr key={p.id} className="border-t border-line">
                                    <td className="py-2 pr-4">
                                        {p.giver ?? <span className="text-zinc-500">Anonymous</span>}
                                        {p.phone && <p className="text-xs text-zinc-500">{p.phone}</p>}
                                    </td>
                                    <td className="py-2 pr-4">{p.fundName}</td>
                                    <td className="py-2 pr-4">{kes(p.amountKes)}</td>
                                    <td className="py-2 pr-4">
                                        {kes(p.givenKes)} <span className="text-zinc-500">({p.percent}%)</span>
                                    </td>
                                    <td className="py-2 pr-4">{date(p.dueBy)}</td>
                                    <td className="py-2 text-right">
                                        <Badge color={p.status === 'fulfilled' ? 'green' : 'amber'}>{p.status === 'fulfilled' ? 'Given' : 'Open'}</Badge>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </Panel>
            {editing && <EditAppeal f={editing} onClose={() => setEditing(null)} />}
        </div>
    )
}

function EditAppeal({ f, onClose }: { f: AppealFund; onClose: () => void }) {
    const qc = useQueryClient()
    const [target, setTarget] = useState(f.targetKes ? String(Math.round(f.targetKes)) : '')
    const [endsOn, setEndsOn] = useState(f.endsOn ?? '')
    const save = useMutation({
        mutationFn: (stop: boolean) => faithApi.setAppeal(f.id, stop ? null : Number(target.replace(/[, ]/g, '')), stop ? null : endsOn || null),
        onSuccess: (list) => {
            qc.setQueryData(FUNDS_KEY, list)
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{f.name}: appeal</DialogTitle>
            <DialogBody>
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Target (KES)">
                        <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="5,000,000" autoFocus />
                    </Field>
                    <Field label="Ends on" hint="Optional">
                        <Input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
                    </Field>
                </div>
                {save.error && <Notice tone="error" className="mt-4">{msg(save.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                {f.targetKes && (
                    <Button plain className="mr-auto" disabled={save.isPending} onClick={() => save.mutate(true)}>
                        Stop the appeal
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending || !target} onClick={() => save.mutate(false)}>
                    Save
                </Button>
            </DialogActions>
        </Dialog>
    )
}
