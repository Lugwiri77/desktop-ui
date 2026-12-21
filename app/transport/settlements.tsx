'use client'

/**
 * Owner settlements (backend src/transport/settle.rs; docs/public-transport.md). With it on,
 * a vehicle's app fares wait until its day is over. Then Kastaem settles the day: the sacco
 * takes its levy and any deductions first (a short day is carried to the next), the crew are
 * paid next, and the owner gets the rest, paid to them like any other earnings. A vehicle
 * with no owner account linked: the sacco keeps the owner's share and pays them itself.
 *
 * Who: the administrator, and staff with the "Owner settlements" permission.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import {
    type CrewPayKind,
    type DeductionInput,
    type DeductionKind,
    type LevyKind,
    type OwnerStatement,
    type PayRule,
    type PayRuleInput,
    type SettlementOverview,
    type SettlementVehicle,
    type SharePayment,
    type StatementStatus,
    kes,
    settlementsApi,
} from '@/lib/transport-api'
import { LoadingRows, Notice, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const isoDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const dateOnly = (d: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const }
const label = 'mb-1 block text-sm font-medium text-ink'
const KEY = ['transport', 'settlements']

const STATUS: Record<StatementStatus, { label: string; color: 'green' | 'amber' | 'zinc' | 'sky' }> = {
    paying: { label: 'Owner paid by Kastaem', color: 'green' },
    kept: { label: 'Sacco to pay the owner', color: 'amber' },
    settled_outside: { label: 'Paid by the sacco', color: 'sky' },
    nothing: { label: 'Nothing for the owner', color: 'zinc' },
}
const PAYMENT: Record<SharePayment, string> = { waiting: 'In the next payout', sending: 'Being sent', paid: 'Paid' }
const DEDUCTION_KIND: Record<DeductionKind, string> = { loan: 'Loan', savings: 'Savings', fine: 'Fine', insurance: 'Insurance', other: 'Other' }

type View = 'statements' | 'terms' | 'deductions'

export function Settlements() {
    const q = useQuery({ queryKey: KEY, queryFn: settlementsApi.overview, ...FRESH })
    const [view, setView] = useState<View>('statements')
    const [switching, setSwitching] = useState(false)
    const o = q.data
    if (q.isLoading) return <LoadingRows />
    if (q.error) return <Notice tone="error">{msg(q.error)}</Notice>
    if (!o) return null
    return (
        <div className="space-y-6">
            <Panel
                title="Owner settlements"
                actions={
                    <Button color={o.settleOwners ? 'zinc' : 'dark/zinc'} onClick={() => setSwitching(true)}>
                        {o.settleOwners ? 'Switch off' : 'Switch on'}
                    </Button>
                }
            >
                {o.settleOwners ? (
                    <p className="text-sm text-ink-muted">
                        On since {new Date(o.settleSince ?? '').toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}. Each vehicle&apos;s app
                        fares wait until its day is over. About {o.releaseAfterHours} hours after midnight Kastaem settles the day: your levy and deductions first, then the
                        crew&apos;s pay, and the owner gets the rest straight to their own M-Pesa. If a day doesn&apos;t cover the levy, the rest is carried to the next day.
                    </p>
                ) : (
                    <p className="text-sm text-ink-muted">
                        Off: all app fares are paid to the {o.operatorKind === 'sacco' ? 'sacco' : 'business'}, and you settle with owners and crew yourselves. Switch on to
                        have Kastaem take your levy and deductions from each vehicle&apos;s day, pay the crew, and pay each owner their share, with a daily statement for
                        each vehicle that the owner sees in the Spreang app.
                    </p>
                )}
            </Panel>
            <Tabs<View>
                tabs={[
                    { id: 'statements', label: 'Daily statements' },
                    { id: 'terms', label: 'Levy and crew pay' },
                    { id: 'deductions', label: 'Deductions', count: o.deductions.filter((d) => d.status === 'active').length || undefined },
                ]}
                value={view}
                onChange={setView}
            />
            {view === 'statements' && <Statements overview={o} />}
            {view === 'terms' && <Terms overview={o} />}
            {view === 'deductions' && <Deductions overview={o} />}
            {switching && <SwitchDialog on={!o.settleOwners} onClose={() => setSwitching(false)} />}
        </div>
    )
}

function SwitchDialog({ on, onClose }: { on: boolean; onClose: () => void }) {
    const qc = useQueryClient()
    const m = useMutation({
        mutationFn: () => settlementsApi.setOn(on),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['transport'] })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose} size="lg">
            <DialogTitle>{on ? 'Settle with owners through Kastaem' : 'Stop settling with owners'}</DialogTitle>
            <DialogBody className="space-y-3 text-sm text-ink-muted">
                {on ? (
                    <>
                        <p>From now on, app fares wait until each vehicle&apos;s day is over and are then shared out by your terms (Levy and crew pay). Set those first.</p>
                        <p>Owners with a Kastaem account linked to their vehicle are paid their share. For vehicles with none, the sacco keeps the share and pays the owner itself.</p>
                    </>
                ) : (
                    <p>Fares still waiting to be settled are released to the sacco now, and new fares go straight to the sacco. Days already settled stay as they are.</p>
                )}
                {m.error && <Notice tone="error">{msg(m.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color={on ? 'dark/zinc' : 'red'} disabled={m.isPending} onClick={() => m.mutate()}>
                    {on ? 'Switch on' : 'Switch off'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------------

function Statements({ overview }: { overview: SettlementOverview }) {
    const [from, setFrom] = useState(isoDay(new Date(Date.now() - 13 * 86_400_000)))
    const [to, setTo] = useState(isoDay(new Date()))
    const [vehicle, setVehicle] = useState('')
    const q = useQuery({ queryKey: [...KEY, 'statements', from, to, vehicle], queryFn: () => settlementsApi.statements(from, to, vehicle || undefined), ...FRESH })
    const [opened, setOpened] = useState<string | null>(null)
    const t = q.data?.totals
    return (
        <Panel title="Daily statements">
            <div className="mb-4 flex flex-wrap items-end gap-3">
                <div>
                    <label className={label}>From</label>
                    <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                    <label className={label}>To</label>
                    <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
                <div>
                    <label className={label}>Vehicle</label>
                    <Select value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
                        <option value="">All vehicles</option>
                        {overview.vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                                {v.plateShown}
                            </option>
                        ))}
                    </Select>
                </div>
            </div>
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {t && (
                <div className="mb-4">
                    <StatGrid
                        items={[
                            { label: 'App takings', value: kes(t.takingsKes), tone: 'primary' },
                            { label: 'Sacco levy and deductions', value: kes(t.saccoKes) },
                            { label: 'Crew pay', value: kes(t.crewPayKes), hint: t.crewCashKes ? `${kes(t.crewCashKes)} kept from cash` : undefined },
                            { label: 'Owners', value: kes(t.ownerKes) },
                        ]}
                    />
                </div>
            )}
            {q.isLoading && <LoadingRows />}
            {q.data?.statements.length === 0 && (
                <p className="text-sm text-ink-muted">
                    No statements for these days.{' '}
                    {overview.settleOwners ? 'A day is settled about ' + overview.releaseAfterHours + ' hours after it ends.' : 'Owner settlements are off.'}
                </p>
            )}
            {!!q.data?.statements.length && (
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="text-ink-muted">
                            <tr>
                                <th className="py-2 pr-3 font-medium">Day</th>
                                <th className="py-2 pr-3 font-medium">Vehicle</th>
                                <th className="py-2 pr-3 text-right font-medium">Takings</th>
                                <th className="py-2 pr-3 text-right font-medium">Sacco</th>
                                <th className="py-2 pr-3 text-right font-medium">Crew</th>
                                <th className="py-2 pr-3 text-right font-medium">Owner</th>
                                <th className="py-2 pr-3 text-right font-medium">Carried</th>
                                <th className="py-2 font-medium" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {q.data.statements.map((s) => (
                                <tr key={s.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setOpened(s.id)}>
                                    <td className="py-2 pr-3">{s.dayShown}</td>
                                    <td className="py-2 pr-3">
                                        <span className="font-medium text-ink">{s.plateShown}</span>
                                        {s.ownerName && <span className="ml-2 text-ink-muted">{s.ownerName}</span>}
                                    </td>
                                    <td className="py-2 pr-3 text-right">{kes(s.takingsKes)}</td>
                                    <td className="py-2 pr-3 text-right">{kes(s.saccoKes)}</td>
                                    <td className="py-2 pr-3 text-right">{kes(s.crewPayKes)}</td>
                                    <td className="py-2 pr-3 text-right font-medium text-ink">{kes(s.ownerKes)}</td>
                                    <td className="py-2 pr-3 text-right">{s.carriedOutKes ? kes(s.carriedOutKes) : ''}</td>
                                    <td className="py-2">
                                        <Badge color={STATUS[s.status].color}>{STATUS[s.status].label}</Badge>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {opened && <StatementDialog id={opened} onClose={() => setOpened(null)} />}
        </Panel>
    )
}

function StatementDialog({ id, onClose }: { id: string; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: [...KEY, 'statement', id], queryFn: () => settlementsApi.statement(id), ...FRESH })
    const [note, setNote] = useState('')
    const mark = useMutation({
        mutationFn: () => settlementsApi.markSettled(id, note.trim()),
        onSuccess: (s) => {
            qc.setQueryData([...KEY, 'statement', id], s)
            qc.invalidateQueries({ queryKey: [...KEY, 'statements'] })
        },
    })
    const s = q.data
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>{s ? `${s.plateShown} · ${s.dayShown}` : 'Statement'}</DialogTitle>
            <DialogBody className="space-y-4">
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {s && <StatementBody s={s} />}
                {s?.status === 'kept' && (
                    <div className="space-y-2 rounded-lg bg-accent-soft p-3">
                        <p className="text-sm text-accent-text">
                            No owner account is linked to this vehicle, so the sacco kept the owner&apos;s {kes(s.ownerKes)}. Once you&apos;ve paid the owner, mark it here.
                        </p>
                        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="How it was paid, e.g. M-Pesa to Mzee Juma, code SLK4…" />
                        {mark.error && <Notice tone="error">{msg(mark.error)}</Notice>}
                        <Button color="dark/zinc" disabled={mark.isPending} onClick={() => mark.mutate()}>
                            Mark paid by the sacco
                        </Button>
                    </div>
                )}
                {s?.status === 'settled_outside' && (
                    <p className="text-sm text-ink-muted">
                        Paid by the sacco{s.markedAt ? ` on ${new Date(s.markedAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}
                        {s.note ? `: ${s.note}` : '.'}
                    </p>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function StatementBody({ s }: { s: OwnerStatement }) {
    const row = (l: string, v: number, strong = false, minus = false) => (
        <div className={'flex justify-between py-1.5 text-sm ' + (strong ? 'font-semibold text-ink' : 'text-ink-muted')}>
            <span>{l}</span>
            <span>
                {minus && v ? '− ' : ''}
                {kes(v)}
            </span>
        </div>
    )
    return (
        <>
            <p className="text-sm text-ink-muted">
                {s.fares} app fare{s.fares === 1 ? '' : 's'} on {s.shifts} shift{s.shifts === 1 ? '' : 's'}
                {s.cashKes ? ` · the crew reported ${kes(s.cashKes)} in cash (not part of this statement)` : ''}.
            </p>
            <div className="divide-y divide-line rounded-lg border border-line px-3">
                {row('App takings (after Kastaem’s fee)', s.takingsKes, true)}
                {s.lines.map((l, i) => (
                    <div key={i} className="flex justify-between py-1.5 text-sm text-ink-muted">
                        <span>
                            {l.label}
                            {l.kind === 'crew' && l.cashKes ? ` · ${kes(l.cashKes)} short, kept from cash` : ''}
                        </span>
                        <span>− {kes(l.amountKes)}</span>
                    </div>
                ))}
                {row('Owner’s share', s.ownerKes, true)}
                {s.carriedOutKes > 0 && row('Still owed to the sacco (carried to the next day)', s.carriedOutKes)}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Badge color={STATUS[s.status].color}>{STATUS[s.status].label}</Badge>
                {s.ownerPayment && <span className="text-sm text-ink-muted">{PAYMENT[s.ownerPayment]}</span>}
                {s.ownerName && <span className="text-sm text-ink-muted">· {s.ownerName}</span>}
            </div>
            {!!s.crewPay?.length && (
                <div>
                    <p className={label}>Crew pay</p>
                    <ul className="divide-y divide-line text-sm">
                        {s.crewPay.map((c) => (
                            <li key={c.id} className="flex justify-between py-1.5">
                                <span>
                                    {c.name} <span className="text-ink-muted">({c.role})</span>
                                </span>
                                <span className="text-ink-muted">
                                    {kes(c.paidKes)} {c.paidKes > 0 ? `· ${PAYMENT[c.payment]}` : ''}
                                    {c.cashKes > 0 ? ` · ${kes(c.cashKes)} from cash` : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    )
}

// ---------------------------------------------------------------------------------
// Terms: levy and crew pay
// ---------------------------------------------------------------------------------

function Terms({ overview }: { overview: SettlementOverview }) {
    const [editing, setEditing] = useState<SettlementVehicle | 'default' | null>(null)
    return (
        <div className="space-y-6">
            <Panel
                title="Sacco terms"
                actions={
                    <Button color="dark/zinc" onClick={() => setEditing('default')}>
                        Change
                    </Button>
                }
            >
                <p className="text-sm text-ink">{overview.defaultRule.summary}</p>
                <p className="mt-1 text-sm text-ink-muted">
                    Every vehicle works under these unless it has its own. The owner sees their vehicle&apos;s terms in the app and is told when they change.
                </p>
            </Panel>
            <Panel title="Vehicles">
                {overview.vehicles.length === 0 && <p className="text-sm text-ink-muted">No vehicles yet.</p>}
                <ul className="divide-y divide-line">
                    {overview.vehicles.map((v) => (
                        <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <span className="min-w-0">
                                <span className="font-medium text-ink">{v.plateShown}</span>
                                {v.nickname && <span className="ml-2 text-sm text-ink-muted">{v.nickname}</span>}
                                <span className="block text-sm text-ink-muted">
                                    {v.ownerAccount ? `Owner ${v.ownerAccount} (paid by Kastaem)` : v.ownerName ? `Owner ${v.ownerName} · no account linked, the sacco pays them` : 'No owner set'}
                                </span>
                                <span className="block text-sm text-ink-muted">{v.rule.summary}</span>
                                {(v.owedKes > 0 || v.lastSettled) && (
                                    <span className="block text-sm text-ink-muted">
                                        {v.owedKes > 0 && <span className="text-accent-text">Owes the sacco {kes(v.owedKes)} · </span>}
                                        {v.lastSettled && `Last settled ${dateOnly(v.lastSettled)}`}
                                    </span>
                                )}
                            </span>
                            <span className="flex items-center gap-2">
                                {v.rule.own && <Badge color="sky">Own terms</Badge>}
                                <Button plain onClick={() => setEditing(v)}>
                                    {v.rule.own ? 'Change' : 'Set its own'}
                                </Button>
                            </span>
                        </li>
                    ))}
                </ul>
            </Panel>
            {editing && (
                <RuleDialog
                    vehicle={editing === 'default' ? null : editing}
                    rule={editing === 'default' ? overview.defaultRule : editing.rule}
                    onClose={() => setEditing(null)}
                />
            )}
        </div>
    )
}

function RuleDialog({ vehicle, rule, onClose }: { vehicle: SettlementVehicle | null; rule: PayRule; onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<PayRuleInput>({
        levyKind: rule.levyKind,
        levyAmount: rule.levyAmount,
        driverPayKind: rule.driverPayKind,
        driverPayAmount: rule.driverPayAmount,
        conductorPayKind: rule.conductorPayKind,
        conductorPayAmount: rule.conductorPayAmount,
    })
    const done = () => {
        qc.invalidateQueries({ queryKey: KEY })
        onClose()
    }
    const save = useMutation({ mutationFn: () => settlementsApi.saveRule({ ...f, vehicleId: vehicle?.id }), onSuccess: done })
    const drop = useMutation({ mutationFn: () => settlementsApi.dropRule(vehicle!.id), onSuccess: done })
    const amount = (kind: string, v: number, set: (n: number) => void) =>
        kind !== 'none' && (
            <div className="w-40">
                <Input type="number" min={0} max={kind === 'percent' ? 100 : undefined} value={v} onChange={(e) => set(Number(e.target.value))} />
            </div>
        )
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>{vehicle ? `${vehicle.plateShown}'s own terms` : 'Sacco terms'}</DialogTitle>
            <DialogBody className="space-y-5">
                <div>
                    <label className={label}>Sacco levy</label>
                    <div className="flex flex-wrap gap-3">
                        <Select value={f.levyKind} onChange={(e) => setF({ ...f, levyKind: e.target.value as LevyKind })}>
                            <option value="none">No levy</option>
                            <option value="per_day">A fixed amount (KES) for each day it works</option>
                            <option value="percent">A share (%) of its app takings</option>
                        </Select>
                        {amount(f.levyKind, f.levyAmount, (n) => setF({ ...f, levyAmount: n }))}
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">Taken first, with any deductions. A short day is carried to the next one.</p>
                </div>
                {(['driver', 'conductor'] as const).map((who) => {
                    const kindKey = `${who}PayKind` as const
                    const amountKey = `${who}PayAmount` as const
                    return (
                        <div key={who}>
                            <label className={label}>{who === 'driver' ? 'Driver' : 'Conductor'}&apos;s pay</label>
                            <div className="flex flex-wrap gap-3">
                                <Select value={f[kindKey]} onChange={(e) => setF({ ...f, [kindKey]: e.target.value as CrewPayKind })}>
                                    <option value="none">Not paid through Kastaem</option>
                                    <option value="per_shift">A fixed amount (KES) for each shift</option>
                                    <option value="percent">A share (%) of the shift&apos;s app takings</option>
                                </Select>
                                {amount(f[kindKey], f[amountKey], (n) => setF({ ...f, [amountKey]: n }))}
                            </div>
                        </div>
                    )
                })}
                <p className="text-sm text-ink-muted">
                    Crew are paid after the sacco, from what&apos;s left, straight to their own M-Pesa. If there isn&apos;t enough, their statement shows the rest to keep from the
                    cash they collected.
                </p>
                {(save.error || drop.error) && <Notice tone="error">{msg(save.error ?? drop.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                {vehicle?.rule.own && (
                    <Button plain disabled={drop.isPending} onClick={() => drop.mutate()}>
                        Use the sacco terms
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    Save
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Deductions
// ---------------------------------------------------------------------------------

function Deductions({ overview }: { overview: SettlementOverview }) {
    const qc = useQueryClient()
    const [adding, setAdding] = useState(false)
    const cancel = useMutation({ mutationFn: settlementsApi.cancelDeduction, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) })
    return (
        <Panel
            title="Deductions"
            actions={
                overview.vehicles.length > 0 && (
                    <Button color="dark/zinc" onClick={() => setAdding(true)}>
                        <PlusIcon data-slot="icon" />
                        Add a deduction
                    </Button>
                )
            }
        >
            <p className="mb-3 text-sm text-ink-muted">
                Loan repayments, savings, fines or insurance the sacco takes from a vehicle&apos;s day, with its levy, before the owner&apos;s share. The owner sees each one.
            </p>
            {cancel.error && <Notice tone="error">{msg(cancel.error)}</Notice>}
            {overview.deductions.length === 0 && <p className="text-sm text-ink-muted">No deductions.</p>}
            <ul className="divide-y divide-line">
                {overview.deductions.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <span>
                            <span className="font-medium text-ink">{d.plateShown}</span>
                            <span className="ml-2 text-sm text-ink">
                                {d.label} · {DEDUCTION_KIND[d.kind]}
                            </span>
                            <span className="block text-sm text-ink-muted">
                                {kes(d.amountKes)} {d.repeats ? 'a day' : 'once'}
                                {d.totalKes != null ? ` · ${kes(d.takenKes)} of ${kes(d.totalKes)} taken` : d.repeats ? ` · ${kes(d.takenKes)} taken so far` : ''}
                                {` · from ${dateOnly(d.startsOn)}`}
                                {d.endsOn ? ` to ${dateOnly(d.endsOn)}` : ''}
                            </span>
                        </span>
                        <span className="flex items-center gap-2">
                            {d.status === 'active' ? (
                                <Button plain disabled={cancel.isPending} onClick={() => cancel.mutate(d.id)}>
                                    Stop
                                </Button>
                            ) : (
                                <Badge color="zinc">{d.status === 'done' ? 'Done' : 'Stopped'}</Badge>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
            {adding && <DeductionDialog overview={overview} onClose={() => setAdding(false)} />}
        </Panel>
    )
}

function DeductionDialog({ overview, onClose }: { overview: SettlementOverview; onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<DeductionInput>({ vehicleId: overview.vehicles[0]?.id ?? '', kind: 'loan', label: '', amountKes: 0, repeats: true, totalKes: null, startsOn: isoDay(new Date()) })
    const add = useMutation({
        mutationFn: () => settlementsApi.addDeduction({ ...f, label: f.label.trim() || DEDUCTION_KIND[f.kind] }),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: KEY })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose} size="lg">
            <DialogTitle>Add a deduction</DialogTitle>
            <DialogBody className="grid gap-4">
                <div>
                    <label className={label}>Vehicle</label>
                    <Select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}>
                        {overview.vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                                {v.plateShown}
                                {v.ownerName || v.ownerAccount ? ` · ${v.ownerAccount ?? v.ownerName}` : ''}
                            </option>
                        ))}
                    </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>Kind</label>
                        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as DeductionKind })}>
                            {Object.entries(DEDUCTION_KIND).map(([k, v]) => (
                                <option key={k} value={k}>
                                    {v}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <label className={label}>What the owner sees</label>
                        <Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Loan repayment" />
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className={label}>Amount (KES)</label>
                        <Input type="number" min={1} value={f.amountKes || ''} onChange={(e) => setF({ ...f, amountKes: Number(e.target.value) })} />
                    </div>
                    <div>
                        <label className={label}>How often</label>
                        <Select value={f.repeats ? 'day' : 'once'} onChange={(e) => setF({ ...f, repeats: e.target.value === 'day', totalKes: e.target.value === 'day' ? f.totalKes : null })}>
                            <option value="day">Each day it works</option>
                            <option value="once">Once</option>
                        </Select>
                    </div>
                </div>
                {f.repeats && (
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={label}>Stop after a total of (KES, optional)</label>
                            <Input type="number" min={1} value={f.totalKes ?? ''} onChange={(e) => setF({ ...f, totalKes: e.target.value ? Number(e.target.value) : null })} />
                        </div>
                        <div>
                            <label className={label}>Or stop on (optional)</label>
                            <Input type="date" value={f.endsOn ?? ''} onChange={(e) => setF({ ...f, endsOn: e.target.value || null })} />
                        </div>
                    </div>
                )}
                <div>
                    <label className={label}>Starts</label>
                    <Input type="date" value={f.startsOn ?? ''} onChange={(e) => setF({ ...f, startsOn: e.target.value || null })} />
                </div>
                {add.error && <Notice tone="error">{msg(add.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={add.isPending || !f.vehicleId || f.amountKes <= 0} onClick={() => add.mutate()}>
                    Add
                </Button>
            </DialogActions>
        </Dialog>
    )
}
