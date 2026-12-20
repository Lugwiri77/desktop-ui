'use client'

/**
 * A chama's officials: who holds which office, changing a role (two officials agree), and
 * elections where every member votes (backend src/chamas/roles.rs).
 */
import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/app/components/badge'
import { Button } from '@/app/components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '@/app/components/dialog'
import { Checkbox, CheckboxField } from '@/app/components/checkbox'
import { Description, Field, FieldGroup, Label } from '@/app/components/fieldset'
import { Select } from '@/app/components/select'
import { EmptyState, LoadingRows, Notice, Panel } from '@/app/components/kastaem-kit'
import { ChamaOverview, chamasApi, Election, Role, ROLE_LABEL, Statement } from '@/lib/chamas-api'

const ROLES: Role[] = ['chairperson', 'treasurer', 'secretary', 'admin', 'member']
const ELECTED: Role[] = ['chairperson', 'treasurer', 'secretary']
const fmtTime = (s: string) => new Date(s).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function OfficialsTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const official = ov.me.official
    const [people, setPeople] = useState<Statement[] | null>(null)
    const [elections, setElections] = useState<Election[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [said, setSaid] = useState<string | null>(null)
    const [changing, setChanging] = useState<Statement | null>(null)
    const [opening, setOpening] = useState(false)

    const load = useCallback(() => {
        chamasApi.elections(g).then((r) => setElections(r.items)).catch((e) => setError(e.message))
        if (official) chamasApi.statements(g).then((r) => setPeople(r.statements)).catch((e) => setError(e.message))
    }, [g, official])
    useEffect(load, [load])
    const refresh = (message?: string) => {
        if (message) setSaid(message)
        load()
        onChange()
    }

    return (
        <div className="space-y-6">
            {ov.officialsAdvice && <Notice tone="info">{ov.officialsAdvice}</Notice>}
            {said && <Notice tone="success">{said}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}

            <Panel title="Elections" actions={official ? <Button className="btn-primary" onClick={() => setOpening(true)}>Hold an election</Button> : undefined}>
                {!elections && <LoadingRows rows={2} />}
                {elections?.length === 0 && (
                    <EmptyState title="No elections" text={<>{official ? 'Let the members choose a chairperson, treasurer or secretary by secret vote.' : 'When the officials hold an election, you vote here.'}</>} />
                )}
                <div className="space-y-4">
                    {elections?.map((e) => <ElectionCard key={e.id} g={g} e={e} onDone={refresh} />)}
                </div>
            </Panel>

            <Panel title="Officials">
                <p className="mb-3 text-sm text-ink-muted">
                    Changing someone&rsquo;s role needs two officials: one proposes it, another approves it under Withdrawals, never the person it changes.
                    Everyone in the chama is told.
                </p>
                <ul className="divide-y divide-line-soft">
                    {(people ?? ov.officials.map((o) => ({ memberId: o.memberId, name: o.name, role: o.role }) as Statement))
                        .filter((p) => official || p.role !== 'member')
                        .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
                        .map((p) => (
                            <li key={p.memberId} className="flex items-center justify-between gap-3 py-2.5">
                                <span className="capitalize text-ink">{p.name}</span>
                                <span className="flex items-center gap-3">
                                    <Badge color={p.role === 'member' ? 'zinc' : 'blue'}>{ROLE_LABEL[p.role]}</Badge>
                                    {official && (
                                        <Button plain onClick={() => setChanging(p)}>
                                            Change
                                        </Button>
                                    )}
                                </span>
                            </li>
                        ))}
                </ul>
            </Panel>

            {changing && <RoleDialog g={g} who={changing} onClose={() => setChanging(null)} onDone={(m) => (setChanging(null), refresh(m))} />}
            {opening && people && <ElectionDialog g={g} people={people} onClose={() => setOpening(false)} onDone={(m) => (setOpening(false), refresh(m))} />}
        </div>
    )
}

function ElectionCard({ g, e, onDone }: { g: string; e: Election; onDone: (m: string) => void }) {
    const [choice, setChoice] = useState<string>('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const run = async (f: () => Promise<{ message: string }>) => {
        setBusy(true)
        setError(null)
        try {
            onDone((await f()).message)
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }
    const open = e.status === 'open'
    const top = Math.max(0, ...e.candidates.map((c) => c.votes ?? 0))
    return (
        <div className="rounded-xl p-4 ring-1 ring-line-soft">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="font-semibold text-ink">Election for {e.roleLabel.toLowerCase()}</p>
                    <p className="text-xs text-ink-faint">
                        {open ? `Closes ${fmtTime(e.closesAt)}` : e.status === 'cancelled' ? 'Cancelled' : 'Closed'} · {e.voted} of {e.members} members voted
                    </p>
                </div>
                <Badge color={open ? 'amber' : e.status === 'closed' ? 'green' : 'zinc'}>{open ? 'Voting' : e.status === 'closed' ? 'Decided' : 'Cancelled'}</Badge>
            </div>
            <ul className="mt-3 space-y-1.5">
                {e.candidates.map((c) => (
                    <li key={c.memberId} className="flex items-center justify-between gap-3 text-sm">
                        {e.canVote ? (
                            <label className="flex items-center gap-2">
                                <input type="radio" name={`vote-${e.id}`} checked={choice === c.memberId} onChange={() => setChoice(c.memberId)} />
                                <span className="capitalize">{c.name}</span>
                            </label>
                        ) : (
                            <span className="capitalize">
                                {c.name}
                                {e.myVote === c.memberId && <span className="ml-2 text-xs text-ink-faint">your vote</span>}
                            </span>
                        )}
                        {c.votes != null && <span className={c.votes === top && top > 0 ? 'font-semibold text-ink' : 'text-ink-muted'}>{c.votes} votes</span>}
                    </li>
                ))}
            </ul>
            {e.result && <p className="mt-3 text-sm text-ink-muted">{e.result}</p>}
            {open && !e.canVote && <p className="mt-3 text-xs text-ink-faint">You&rsquo;ve voted. Votes are secret; totals show once voting closes.</p>}
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
                {e.canVote && (
                    <Button className="btn-primary" disabled={busy || !choice} onClick={() => run(() => chamasApi.vote(g, e.id, choice))}>
                        Vote
                    </Button>
                )}
                {e.canCancel && (
                    <Button outline disabled={busy} onClick={() => run(() => chamasApi.cancelElection(g, e.id))}>
                        Cancel election
                    </Button>
                )}
            </div>
        </div>
    )
}

function RoleDialog({ g, who, onClose, onDone }: { g: string; who: Statement; onClose: () => void; onDone: (m: string) => void }) {
    const [role, setRole] = useState<Role>(who.role === 'member' ? 'treasurer' : 'member')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Change {who.name}&rsquo;s role</DialogTitle>
            <DialogDescription>Now {ROLE_LABEL[who.role].toLowerCase()}. Another official approves the change; then everyone is told.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>New role</Label>
                        <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                            {ROLES.filter((r) => r !== who.role).map((r) => (
                                <option key={r} value={r}>
                                    {ROLE_LABEL[r]}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    {error && <Notice tone="error">{error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true)
                        setError(null)
                        try {
                            onDone((await chamasApi.setRole(g, who.memberId, role)).message)
                        } catch (e) {
                            setError((e as Error).message)
                        } finally {
                            setBusy(false)
                        }
                    }}
                >
                    Propose
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ElectionDialog({ g, people, onClose, onDone }: { g: string; people: Statement[]; onClose: () => void; onDone: (m: string) => void }) {
    const [role, setRole] = useState<Role>('chairperson')
    const [picked, setPicked] = useState<string[]>([])
    const [days, setDays] = useState(3)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const toggle = (id: string, on: boolean) => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)))
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Hold an election</DialogTitle>
            <DialogDescription>
                Every member votes once, in secret. The most votes wins if at least half the members vote; the winner takes the office at once.
            </DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>Office</Label>
                        <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                            {ELECTED.map((r) => (
                                <option key={r} value={r}>
                                    {ROLE_LABEL[r]}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Candidates</Label>
                        <Description>Choose two or more.</Description>
                        <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                            {people.map((p) => (
                                <CheckboxField key={p.memberId}>
                                    <Checkbox checked={picked.includes(p.memberId)} onChange={(on) => toggle(p.memberId, on)} />
                                    <Label className="capitalize">
                                        {p.name} <span className="text-xs text-ink-faint normal-case">({ROLE_LABEL[p.role]})</span>
                                    </Label>
                                </CheckboxField>
                            ))}
                        </div>
                    </Field>
                    <Field>
                        <Label>Voting stays open</Label>
                        <Select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                            {[1, 2, 3, 5, 7, 14].map((d) => (
                                <option key={d} value={d}>
                                    {d} day{d === 1 ? '' : 's'}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    {error && <Notice tone="error">{error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={busy || picked.length < 2}
                    onClick={async () => {
                        setBusy(true)
                        setError(null)
                        try {
                            onDone((await chamasApi.openElection(g, { role, candidates: picked, days })).message)
                        } catch (e) {
                            setError((e as Error).message)
                        } finally {
                            setBusy(false)
                        }
                    }}
                >
                    Open voting
                </Button>
            </DialogActions>
        </Dialog>
    )
}
