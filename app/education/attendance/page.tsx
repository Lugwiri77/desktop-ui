'use client'

/**
 * Attendance and the gate, for the office (backend src/education/gate.rs, docs/education.md).
 *
 * Today: who is in school, day scholars still in after pickup closed (their guardians were
 * told), children who came through the gate but the class register says are absent, today's
 * pickup passes and the open leave-outs. Class register: teachers mark a class; a child
 * marked absent who came through the gate is flagged. Leave-outs: a boarder leaves only
 * when both the school and a guardian agree; the school can ask, and a guardian answers in
 * the app.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, PlusIcon } from '@heroicons/react/16/solid'
import { gateApi, LEAVE_STATUS, type GateSearchRow, type LeaveOut, type Mark, type RegisterRow, type SmallKid } from '@/lib/gate-api'
import { isEducationInstitution } from '@/lib/roles'
import { Avatar } from '../../components/avatar'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Field, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../components/kastaem-kit'

type Tab = 'today' | 'register' | 'leave'
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const initials = (name: string) =>
    name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0])
        .join('')

export default function AttendancePage() {
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{() => <Attendance />}</DesktopPage>
}

function Attendance() {
    const [tab, setTab] = useState<Tab>('today')
    const today = useQuery({ queryKey: ['gate-today'], queryFn: gateApi.today, refetchInterval: 60_000 })
    const t = today.data
    const open = t?.leaveOuts.filter((l) => l.status === 'requested').length ?? 0

    return (
        <div className="space-y-6">
            <PageHeader
                title="Attendance"
                description={t ? `${t.dayText}. The gate, the class register and boarders' leave-outs.` : 'The gate, the class register and boarders’ leave-outs.'}
                actions={
                    <Button outline onClick={() => today.refetch()}>
                        <ArrowPathIcon data-slot="icon" />
                        Refresh
                    </Button>
                }
            />
            <Tabs<Tab>
                tabs={[
                    { id: 'today', label: 'Today', count: (t?.latePickups.length ?? 0) + (t?.notInClass.length ?? 0) },
                    { id: 'register', label: 'Class register' },
                    { id: 'leave', label: 'Leave-outs', count: open },
                ]}
                value={tab}
                onChange={setTab}
            />
            {today.error && <Notice tone="error">{msg(today.error, 'Couldn’t load today at the gate.')}</Notice>}
            {tab === 'today' && <Today />}
            {tab === 'register' && <Register />}
            {tab === 'leave' && <LeaveOuts />}
        </div>
    )
}

function KidList({ kids, empty, note }: { kids: SmallKid[]; empty: string; note?: (k: SmallKid) => string }) {
    if (kids.length === 0) return <p className="py-4 text-sm text-ink-muted">{empty}</p>
    return (
        <ul className="divide-y divide-line">
            {kids.map((k) => (
                <li key={k.studentId} className="flex items-center gap-3 py-2.5">
                    <Avatar src={k.photoUrl ?? undefined} initials={initials(k.name)} className="size-9" />
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">{k.name}</p>
                        <p className="text-xs text-ink-faint">
                            {k.class}
                            {note ? ` · ${note(k)}` : ''}
                        </p>
                    </div>
                </li>
            ))}
        </ul>
    )
}

function Today() {
    const today = useQuery({ queryKey: ['gate-today'], queryFn: gateApi.today })
    if (today.isLoading) return <LoadingRows rows={4} />
    const t = today.data
    if (!t) return null
    const w = t.pickupWindow
    return (
        <div className="space-y-6">
            <StatGrid
                items={[
                    { label: 'In school now', value: t.inSchool, hint: `of ${t.students} students`, tone: 'primary' },
                    { label: 'Left today', value: t.leftToday },
                    { label: 'Boarders', value: t.boarders },
                    { label: 'Late pickups', value: t.latePickups.length, tone: t.latePickups.length ? 'warning' : 'default', hint: w.end ? `Pickup ends ${w.end}` : 'No pickup window set' },
                ]}
            />
            <div className="grid gap-6 lg:grid-cols-2">
                <Panel title="Still in after pickup">
                    <KidList
                        kids={t.latePickups}
                        empty={w.end ? 'Nobody waiting.' : 'Set the pickup time in school settings to see late pickups.'}
                        note={(k) => (k.inAt ? `in since ${k.inAt}` : 'in')}
                    />
                    {t.latePickups.length > 0 && <p className="mt-2 text-xs text-ink-faint">Their guardians were sent a reminder 15 minutes after pickup closed.</p>}
                </Panel>
                <Panel title="Came in but marked absent">
                    <KidList kids={t.notInClass} empty="No one: every child through the gate is in class." note={(k) => (k.inAt ? `gate ${k.inAt}` : 'came in')} />
                </Panel>
            </div>
            <Panel title="Pickup passes for today">
                {t.passes.length === 0 ? (
                    <p className="text-sm text-ink-muted">No passes today. Guardians send them from the app when someone else is collecting.</p>
                ) : (
                    <Table dense>
                        <TableHead>
                            <TableRow>
                                <TableHeader>Child</TableHeader>
                                <TableHeader>Collected by</TableHeader>
                                <TableHeader>Sent by</TableHeader>
                                <TableHeader>Status</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {t.passes.map((p) => (
                                <TableRow key={p.id}>
                                    <TableCell className="font-medium text-ink">{p.childName}</TableCell>
                                    <TableCell>
                                        {p.collectorName}
                                        {p.relationship ? <span className="text-ink-faint"> · {p.relationship}</span> : null}
                                    </TableCell>
                                    <TableCell>{p.issuedBy}</TableCell>
                                    <TableCell>
                                        <Badge color={p.status === 'active' ? 'sky' : p.status === 'used' ? 'green' : 'zinc'}>{p.status === 'used' ? `Used ${p.usedAt ?? ''}` : p.status}</Badge>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>
            <Panel title="Leave-outs now">
                <LeaveTable rows={t.leaveOuts} canAnswer={t.permissions.pickups} empty="No boarders out or waiting." />
            </Panel>
        </div>
    )
}

function leaveBadge(l: LeaveOut) {
    const color = l.status === 'approved' ? 'green' : l.status === 'out' ? (l.late ? 'red' : 'amber') : l.status === 'requested' ? 'sky' : l.status === 'returned' ? 'emerald' : 'zinc'
    return <Badge color={color}>{l.late && l.status === 'out' ? 'Overdue' : LEAVE_STATUS[l.status]}</Badge>
}

function LeaveTable({ rows, canAnswer, empty }: { rows: LeaveOut[]; canAnswer: boolean; empty: string }) {
    const qc = useQueryClient()
    const [error, setError] = useState<string | null>(null)
    const answer = useMutation({
        mutationFn: ({ id, a }: { id: string; a: 'approve' | 'decline' | 'cancel' }) => gateApi.answerLeaveOut(id, a),
        onSuccess: () => {
            setError(null)
            qc.invalidateQueries({ queryKey: ['gate-today'] })
            qc.invalidateQueries({ queryKey: ['leave-outs'] })
        },
        onError: (e) => setError(msg(e, 'Couldn’t update the leave-out.')),
    })
    if (rows.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>
    return (
        <div className="space-y-3">
            {error && (
                <Notice tone="error" onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}
            <Table dense>
                <TableHead>
                    <TableRow>
                        <TableHeader>Boarder</TableHeader>
                        <TableHeader>When</TableHeader>
                        <TableHeader>Reason</TableHeader>
                        <TableHeader>School</TableHeader>
                        <TableHeader>Guardian</TableHeader>
                        <TableHeader>Status</TableHeader>
                        <TableHeader />
                    </TableRow>
                </TableHead>
                <TableBody>
                    {rows.map((l) => (
                        <TableRow key={l.id}>
                            <TableCell>
                                <p className="font-medium text-ink">{l.studentName}</p>
                                <p className="text-xs text-ink-faint">{l.class ?? ''}</p>
                            </TableCell>
                            <TableCell className="text-sm">
                                {l.leavesText}
                                <span className="text-ink-faint"> → </span>
                                {l.returnsText}
                            </TableCell>
                            <TableCell className="max-w-56 truncate text-sm">
                                {l.reason}
                                {l.collectorName ? <span className="block text-xs text-ink-faint">With {l.collectorName}</span> : null}
                            </TableCell>
                            <TableCell className="text-sm capitalize">{l.schoolStatus}</TableCell>
                            <TableCell className="text-sm">
                                <span className="capitalize">{l.guardianStatus}</span>
                                {l.guardianName ? <span className="block text-xs text-ink-faint">{l.guardianName}</span> : null}
                            </TableCell>
                            <TableCell>{leaveBadge(l)}</TableCell>
                            <TableCell>
                                {canAnswer && (
                                    <div className="flex justify-end gap-1">
                                        {l.status === 'requested' && l.schoolStatus === 'pending' && (
                                            <>
                                                <Button disabled={answer.isPending} onClick={() => answer.mutate({ id: l.id, a: 'approve' })}>
                                                    Approve
                                                </Button>
                                                <Button outline disabled={answer.isPending} onClick={() => answer.mutate({ id: l.id, a: 'decline' })}>
                                                    Decline
                                                </Button>
                                            </>
                                        )}
                                        {(l.status === 'requested' || l.status === 'approved') && (
                                            <Button plain disabled={answer.isPending} onClick={() => answer.mutate({ id: l.id, a: 'cancel' })}>
                                                Cancel
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </div>
    )
}

const MARKS: { id: Mark; label: string }[] = [
    { id: 'present', label: 'Present' },
    { id: 'absent', label: 'Absent' },
    { id: 'late', label: 'Late' },
    { id: 'excused', label: 'Excused' },
]

function Register() {
    const qc = useQueryClient()
    const today = useQuery({ queryKey: ['gate-today'], queryFn: gateApi.today })
    const classes = today.data?.classes ?? []
    const [pick, setPick] = useState('')
    const [marks, setMarks] = useState<Record<string, Mark>>({})
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
    const [grade, section] = pick ? (JSON.parse(pick) as [string, string | null]) : ['', null]

    const reg = useQuery({
        queryKey: ['register', grade, section],
        enabled: !!grade,
        queryFn: () => gateApi.register(grade, section ?? undefined),
    })
    const rows = reg.data?.students ?? []
    const current = (r: RegisterRow): Mark | null => marks[r.studentId] ?? r.mark

    const save = useMutation({
        mutationFn: () =>
            gateApi.mark(
                rows.filter((r) => current(r)).map((r) => ({ studentId: r.studentId, status: current(r)! })),
            ),
        onSuccess: (r) => {
            setMarks({})
            setNotice({
                ok: r.notInClass.length === 0,
                text: r.notInClass.length
                    ? `Saved ${r.marked}. Came through the gate but marked absent: ${r.notInClass.map((k) => k.name).join(', ')}.`
                    : `Saved ${r.marked}.`,
            })
            qc.invalidateQueries({ queryKey: ['register'] })
            qc.invalidateQueries({ queryKey: ['gate-today'] })
        },
        onError: (e) => setNotice({ ok: false, text: msg(e, 'Couldn’t save the register.') }),
    })

    const allPresent = () => setMarks(Object.fromEntries(rows.filter((r) => !current(r)).map((r) => [r.studentId, 'present' as Mark])))

    return (
        <Panel
            title={reg.data ? `Register · ${reg.data.dayText}` : 'Class register'}
            actions={
                <Select value={pick} onChange={(e) => (setPick(e.target.value), setMarks({}), setNotice(null))} className="w-56">
                    <option value="">Choose a class</option>
                    {classes.map((c) => (
                        <option key={`${c.gradeLevel}|${c.classSection ?? ''}`} value={JSON.stringify([c.gradeLevel, c.classSection])}>
                            {c.gradeLevel}
                            {c.classSection ? ` ${c.classSection}` : ''}
                        </option>
                    ))}
                </Select>
            }
        >
            {notice && (
                <Notice tone={notice.ok ? 'success' : 'attention'} onDismiss={() => setNotice(null)} className="mb-4">
                    {notice.text}
                </Notice>
            )}
            {!grade ? (
                <EmptyState title="Pick a class" text={classes.length ? 'The register shows who came through the gate today beside each name.' : 'Students need a grade to show here.'} />
            ) : reg.isLoading ? (
                <LoadingRows rows={5} />
            ) : reg.error ? (
                <Notice tone="error">{msg(reg.error, 'Couldn’t load the register.')}</Notice>
            ) : rows.length === 0 ? (
                <EmptyState title="No students in this class" />
            ) : (
                <div className="space-y-4">
                    {!reg.data?.canMark && <Notice tone="attention">You can see this register, but only the class teacher or staff who manage students or grades can mark it.</Notice>}
                    <Table dense>
                        <TableHead>
                            <TableRow>
                                <TableHeader>Student</TableHeader>
                                <TableHeader>Gate</TableHeader>
                                <TableHeader>Mark</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {rows.map((r) => (
                                <TableRow key={r.studentId}>
                                    <TableCell>
                                        <div className="flex items-center gap-3">
                                            <Avatar src={r.photoUrl ?? undefined} initials={initials(r.name)} className="size-8" />
                                            <div>
                                                <p className="font-medium text-ink">{r.name}</p>
                                                <p className="text-xs text-ink-faint">
                                                    {r.admissionNo}
                                                    {r.isBoarder ? ' · boarder' : ''}
                                                </p>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-sm">
                                        {r.gateIn ? `In ${r.gateIn}` : <span className="text-ink-faint">{r.isBoarder ? 'Boarder' : 'Not through the gate'}</span>}
                                        {r.gateOut ? <span className="text-ink-faint"> · out {r.gateOut}</span> : null}
                                        {r.flag ? <p className="text-xs font-medium text-danger">{r.flag}</p> : null}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex gap-1">
                                            {MARKS.map((m) => (
                                                <button
                                                    key={m.id}
                                                    type="button"
                                                    disabled={!reg.data?.canMark}
                                                    onClick={() => setMarks((s) => ({ ...s, [r.studentId]: m.id }))}
                                                    className={
                                                        'rounded-md px-2.5 py-1 text-xs font-medium ring-1 transition-colors disabled:opacity-50 ' +
                                                        (current(r) === m.id
                                                            ? m.id === 'absent'
                                                                ? 'bg-danger text-white ring-danger'
                                                                : m.id === 'present'
                                                                  ? 'bg-success text-white ring-success'
                                                                  : 'bg-primary text-white ring-primary'
                                                            : 'text-ink-muted ring-line hover:bg-line-soft')
                                                    }
                                                >
                                                    {m.label}
                                                </button>
                                            ))}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    {reg.data?.canMark && (
                        <div className="flex gap-2">
                            <Button disabled={save.isPending || Object.keys(marks).length === 0} onClick={() => save.mutate()}>
                                {save.isPending ? 'Saving…' : 'Save register'}
                            </Button>
                            <Button outline onClick={allPresent}>
                                Mark the rest present
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </Panel>
    )
}

function LeaveOuts() {
    const [all, setAll] = useState(false)
    const [creating, setCreating] = useState(false)
    const today = useQuery({ queryKey: ['gate-today'], queryFn: gateApi.today })
    const list = useQuery({ queryKey: ['leave-outs', all], queryFn: () => gateApi.leaveOuts(all) })
    const canAnswer = today.data?.permissions.pickups ?? false
    return (
        <Panel
            title="Boarders' leave-outs"
            actions={
                <div className="flex gap-2">
                    <Select value={all ? 'all' : 'open'} onChange={(e) => setAll(e.target.value === 'all')} className="w-40">
                        <option value="open">Open</option>
                        <option value="all">All</option>
                    </Select>
                    {canAnswer && (
                        <Button onClick={() => setCreating(true)}>
                            <PlusIcon data-slot="icon" />
                            New leave-out
                        </Button>
                    )}
                </div>
            }
        >
            <p className="mb-4 text-sm text-ink-muted">
                A boarder leaves only when the school and a guardian have both agreed. A guardian&apos;s request waits for you here; one the school makes is sent to the guardians to agree in the app.
            </p>
            {list.isLoading ? (
                <LoadingRows rows={4} />
            ) : list.error ? (
                <Notice tone="error">{msg(list.error, 'Couldn’t load leave-outs.')}</Notice>
            ) : (
                <LeaveTable rows={list.data ?? []} canAnswer={canAnswer} empty={all ? 'No leave-outs yet.' : 'Nothing open.'} />
            )}
            {creating && <NewLeaveOut onClose={() => setCreating(false)} />}
        </Panel>
    )
}

const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

function NewLeaveOut({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const [search, setSearch] = useState('')
    const [student, setStudent] = useState<GateSearchRow | null>(null)
    const [reason, setReason] = useState('')
    const [collector, setCollector] = useState('')
    const start = new Date()
    start.setMinutes(0, 0, 0)
    start.setHours(start.getHours() + 1)
    const [leaves, setLeaves] = useState(localInput(start))
    const [returns, setReturns] = useState(localInput(new Date(start.getTime() + 2 * 86_400_000)))
    const [error, setError] = useState<string | null>(null)

    const found = useQuery({
        queryKey: ['gate-search', search],
        enabled: search.trim().length >= 2 && !student,
        queryFn: () => gateApi.search(search.trim()),
    })
    const boarders = (found.data ?? []).filter((s) => s.isBoarder)

    const create = useMutation({
        mutationFn: () =>
            gateApi.newLeaveOut({
                studentId: student!.studentId,
                reason: reason.trim(),
                leavesAt: new Date(leaves).toISOString(),
                returnsAt: new Date(returns).toISOString(),
                collectorName: collector.trim() || undefined,
            }),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['leave-outs'] })
            qc.invalidateQueries({ queryKey: ['gate-today'] })
            onClose()
        },
        onError: (e) => setError(msg(e, 'Couldn’t create the leave-out.')),
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>New leave-out</DialogTitle>
            <DialogDescription>The guardians are asked in the app. The boarder can leave once one of them agrees.</DialogDescription>
            <DialogBody className="space-y-4">
                {error && <Notice tone="error">{error}</Notice>}
                <Field>
                    <Label>Boarder</Label>
                    {student ? (
                        <div className="mt-2 flex items-center justify-between rounded-lg border border-line px-3 py-2 text-sm">
                            <span>
                                <span className="font-medium text-ink">{student.name}</span> <span className="text-ink-faint">{student.class}</span>
                            </span>
                            <Button plain onClick={() => setStudent(null)}>
                                Change
                            </Button>
                        </div>
                    ) : (
                        <>
                            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or admission number" autoFocus />
                            {search.trim().length >= 2 && (
                                <ul className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                                    {found.isLoading ? (
                                        <li className="px-3 py-2 text-sm text-ink-muted">Searching…</li>
                                    ) : boarders.length === 0 ? (
                                        <li className="px-3 py-2 text-sm text-ink-muted">No boarders match. Mark a student as a boarder in their guardians dialog.</li>
                                    ) : (
                                        boarders.map((s) => (
                                            <li key={s.studentId}>
                                                <button type="button" onClick={() => setStudent(s)} className="w-full px-3 py-2 text-left text-sm hover:bg-line-soft">
                                                    <span className="font-medium text-ink">{s.name}</span> <span className="text-ink-faint">{s.class} · {s.admissionNo}</span>
                                                </button>
                                            </li>
                                        ))
                                    )}
                                </ul>
                            )}
                        </>
                    )}
                </Field>
                <Field>
                    <Label>Reason</Label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Mid-term break, hospital visit" />
                </Field>
                <div className="grid grid-cols-2 gap-4">
                    <Field>
                        <Label>Leaves</Label>
                        <Input type="datetime-local" value={leaves} onChange={(e) => setLeaves(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Back by</Label>
                        <Input type="datetime-local" value={returns} onChange={(e) => setReturns(e.target.value)} />
                    </Field>
                </div>
                <Field>
                    <Label>Collected by (optional)</Label>
                    <Input value={collector} onChange={(e) => setCollector(e.target.value)} placeholder="Name" />
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button disabled={!student || !reason.trim() || create.isPending} onClick={() => create.mutate()}>
                    {create.isPending ? 'Sending…' : 'Ask the guardians'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
