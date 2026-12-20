'use client'

/**
 * A chama's money on desktop: the Money tab of a group (app/groups/view). Ported from the
 * website's app/spreang/chama/[id]/page.tsx (backend src/chamas): members pay in, see their
 * statement and the books, ask for withdrawals and loans; officials approve (two of them),
 * record what they sent from the chama's account, set the merry-go-round, run meetings and
 * choose the chama's account. Keep the two in step.
 */
import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { ArrowDownIcon, ArrowUpIcon, CheckCircleIcon } from '@heroicons/react/16/solid'
import { Badge } from '@/app/components/badge'
import { Button } from '@/app/components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '@/app/components/dialog'
import { Description, Field, FieldGroup, Label } from '@/app/components/fieldset'
import { Input } from '@/app/components/input'
import { Select } from '@/app/components/select'
import { Switch } from '@/app/components/switch'
import { Textarea } from '@/app/components/textarea'
import { EmptyState, LoadingRows, Notice, Panel, Tabs } from '@/app/components/kastaem-kit'
import { KastaemFeeNote, PayMethodPicker, SavedNumbers } from '@/app/components/pay-method-picker'
import { cardChoiceReady, getPayOptions, openCheckout, PayMethod, PayOptions } from '@/lib/pay-options'
import {
    AccountInput,
    ApprovalItem,
    ChamaOverview,
    ChamaPayment,
    chamasApi,
    downloadChamaFile,
    kes,
    Ledger,
    Loan,
    Meeting,
    ROLE_LABEL,
    Rotation,
    STATUS_LABEL,
    Statement,
    WITHDRAWAL_KINDS,
} from '@/lib/chamas-api'
import { OfficialsTab } from './officials-tab'
import { DownloadButtons } from './download-buttons'

type Tab = 'me' | 'members' | 'requests' | 'loans' | 'rotation' | 'meetings' | 'officials' | 'books' | 'settings'

const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtTime = (s: string) => new Date(s).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })


const titleCase = (name: string) => name.replace(/\b\w/g, (c) => c.toUpperCase())
export function ChamaMoney({ id }: { id: string }) {
    const [ov, setOv] = useState<ChamaOverview | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [tab, setTab] = useState<Tab>('me')
    const reload = useCallback(() => chamasApi.overview(id).then(setOv).catch((e) => setError(e.message)), [id])
    useEffect(() => {
        reload()
    }, [reload])

    if (error && !ov) return <Notice tone="error">{error}</Notice>
    if (!ov) return <LoadingRows rows={5} />
    const official = ov.me.official
    const tabs: { id: Tab; label: string; count?: number }[] = [
        { id: 'me', label: 'My contributions' },
        { id: 'members', label: 'Statements' },
        { id: 'requests', label: 'Withdrawals', count: ov.waitingForOfficials || undefined },
        ...(ov.settings.allowLoans ? [{ id: 'loans' as Tab, label: 'Loans' }] : []),
        { id: 'rotation', label: 'Merry-go-round' },
        { id: 'meetings', label: 'Meetings' },
        { id: 'officials', label: 'Officials', count: ov.openElections || undefined },
        { id: 'books', label: 'Books' },
        { id: 'settings', label: official ? 'Account & settings' : 'Account' },
    ]

    return (
        <div>
            <p className="mb-4 text-sm text-ink-muted">
                {ROLE_LABEL[ov.me.role]} &middot;{' '}
                {ov.settings.contributionKes
                    ? `${kes(ov.settings.contributionKes)} ${ov.settings.frequency}${Number(ov.settings.lateFineKes) > 0 ? `, ${kes(ov.settings.lateFineKes)} fine for a missed period` : ''}.`
                    : 'The officials haven’t set a contribution yet.'}
            </p>
            <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <Stat label="In the books" value={kes(ov.balanceKes)} note="Held in the chama's own account" />
                <Stat
                    label="Merry-go-round"
                    value={ov.currentTurn ? titleCase(ov.currentTurn.name) : ov.nextTurn ? `Starts ${ov.nextTurn.label}` : 'Not running'}
                    note={ov.currentTurn ? `${ov.currentTurn.label}'s turn` : ov.nextTurn ? `${titleCase(ov.nextTurn.name)} first` : 'Officials set the order'}
                />
                <Stat
                    label="Next meeting"
                    value={ov.nextMeeting ? fmtTime(ov.nextMeeting.scheduledAt) : 'None planned'}
                    note={ov.nextMeeting?.title ?? ' '}
                />
            </div>
            {!ov.account && (
                <div className="mb-4">
                    <Notice tone="info">
                        {official
                            ? 'Choose the chama’s paybill, till or bank account under Account & settings. Until then payments wait with Kastaem.'
                            : 'The officials haven’t chosen the chama’s account yet. Payments wait with Kastaem until they do.'}
                    </Notice>
                </div>
            )}
            {!ov.enoughOfficials && official && (
                <div className="mb-4">
                    <Notice tone="info">Withdrawals, loans and the chama&rsquo;s account need two officials. Name a treasurer or secretary under Officials.</Notice>
                </div>
            )}
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            <div className="mt-6">
                {tab === 'me' && <MyTab g={id} ov={ov} onChange={reload} />}
                {tab === 'members' && <MembersTab g={id} ov={ov} onChange={reload} />}
                {tab === 'requests' && <RequestsTab g={id} ov={ov} onChange={reload} />}
                {tab === 'loans' && <LoansTab g={id} ov={ov} onChange={reload} />}
                {tab === 'rotation' && <RotationTab g={id} ov={ov} />}
                {tab === 'meetings' && <MeetingsTab g={id} ov={ov} />}
                {tab === 'officials' && <OfficialsTab g={id} ov={ov} onChange={reload} />}
                {tab === 'books' && <BooksTab g={id} />}
                {tab === 'settings' && <SettingsTab g={id} ov={ov} onChange={reload} />}
            </div>
        </div>
    )
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
    return (
        <div className="card p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{label}</p>
            <p className="mt-1 truncate text-lg font-semibold text-ink">{value}</p>
            <p className="truncate text-xs text-ink-muted">{note}</p>
        </div>
    )
}

function useAction() {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [done, setDone] = useState<string | null>(null)
    const run = async (f: () => Promise<unknown>, ok?: string) => {
        setBusy(true)
        setError(null)
        setDone(null)
        try {
            const r = await f()
            const msg = (r as { message?: string } | null)?.message
            setDone(msg ?? ok ?? null)
            return true
        } catch (e) {
            setError((e as Error).message)
            return false
        } finally {
            setBusy(false)
        }
    }
    return { busy, error, done, run, setError, setDone }
}

// ---------------------------------------------------------------------------------
// My contributions: statement and paying
// ---------------------------------------------------------------------------------

function MyTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const s = ov.statement
    const [paying, setPaying] = useState<null | { kind: ChamaPayment['kind']; loanId?: string; max?: number }>(null)
    return (
        <div className="grid gap-6 lg:grid-cols-5">
            <div className="space-y-6 lg:col-span-3">
                <Panel title={`Your statement · ${ov.settings.periodLabel}`} actions={<DownloadButtons g={g} what="statement" />}>
                    <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                        <Figure label="Owed" value={kes(s.arrearsKes)} warn={s.arrearsKes > 0} />
                        <Figure label="Fines due" value={kes(s.finesDueKes)} warn={s.finesDueKes > 0} />
                        <Figure label="Paid in, all time" value={kes(s.contributedKes)} />
                        <Figure label="Loans to repay" value={kes(s.loansOutstandingKes)} />
                    </dl>
                    {s.periodsMissed > 0 && (
                        <p className="mt-3 text-xs text-ink-muted">
                            {s.periodsMissed} period{s.periodsMissed === 1 ? '' : 's'} weren&rsquo;t paid in full on time: {kes(s.fineEachKes)} fine each.
                        </p>
                    )}
                </Panel>
                <Panel title="Period by period">
                    {s.periods.length === 0 ? (
                        <p className="p-5 text-sm text-ink-muted">Nothing due yet.</p>
                    ) : (
                        <table className="w-full text-sm">
                            <tbody className="divide-y divide-line-soft">
                                {s.periods.map((p) => (
                                    <tr key={p.periodStart}>
                                        <td className="px-5 py-2.5">{p.label}</td>
                                        <td className="px-5 py-2.5 text-right text-ink-muted">{kes(p.paidKes)} of {kes(p.dueKes)}</td>
                                        <td className="px-5 py-2.5 text-right">
                                            {p.shortKes > 0 ? <Badge color="amber">{kes(p.shortKes)} short</Badge> : <Badge color="green">Paid</Badge>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </Panel>
            </div>
            <div className="space-y-4 lg:col-span-2">
                <Panel title="Pay">
                    {ov.me.canPay === false ? (
                        <p className="text-sm text-ink-muted">
                            Pay your contributions from your personal Kastaem app, by M-Pesa or card. An official can record cash you hand over under Statements.
                        </p>
                    ) : (
                    <div className="space-y-3">
                        <Button className="btn-primary w-full" disabled={!ov.settings.contributionKes} onClick={() => setPaying({ kind: 'contribution' })}>
                            {s.arrearsKes > 0 ? `Pay what's owed` : 'Pay a contribution'}
                        </Button>
                        {s.finesDueKes > 0 && (
                            <Button outline className="w-full" onClick={() => setPaying({ kind: 'fine', max: s.finesDueKes })}>
                                Pay fines ({kes(s.finesDueKes)})
                            </Button>
                        )}
                        <p className="text-xs text-ink-muted">
                            Kastaem passes your payment straight to {ov.account ? ov.account.label : 'the chama’s account'}
                            {ov.currentTurn ? `, or to ${ov.currentTurn.name} for this period’s merry-go-round turn` : ''}. It&rsquo;s in the books at once.
                        </p>
                    </div>
                    )}
                </Panel>
            </div>
            {paying && (
                <PayDialog
                    g={g}
                    ov={ov}
                    kind={paying.kind}
                    loanId={paying.loanId}
                    max={paying.max}
                    onClose={() => setPaying(null)}
                    onPaid={() => {
                        onChange()
                    }}
                />
            )}
        </div>
    )
}

function Figure({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
    return (
        <div>
            <dt className="text-xs text-ink-faint">{label}</dt>
            <dd className={clsx('mt-0.5 font-semibold', warn ? 'text-danger-text' : 'text-ink')}>{value}</dd>
        </div>
    )
}

function PayDialog({
    g,
    ov,
    kind,
    loanId,
    max,
    onClose,
    onPaid,
}: {
    g: string
    ov: ChamaOverview
    kind: ChamaPayment['kind']
    loanId?: string
    max?: number
    onClose: () => void
    onPaid: () => void
}) {
    const each = Number(ov.settings.contributionKes ?? 0)
    const owedPeriods = ov.statement.periods.filter((p) => p.shortKes > 0)
    const [periods, setPeriods] = useState(Math.max(1, owedPeriods.length))
    const [amount, setAmount] = useState(max ? String(Math.ceil(max)) : '')
    const [phone, setPhone] = useState('')
    const [options, setOptions] = useState<PayOptions | null>(null)
    const [method, setMethod] = useState<PayMethod | null>(null)
    const [payment, setPayment] = useState<ChamaPayment | null>(null)
    const a = useAction()

    // What the server will charge: owed periods (oldest first, possibly part-paid), then whole ones
    const total =
        kind === 'contribution'
            ? owedPeriods.slice(0, periods).reduce((t, p) => t + Number(p.shortKes), 0) + Math.max(0, periods - owedPeriods.length) * each
            : Number(amount || 0)

    useEffect(() => {
        if (total <= 0) return
        let live = true
        getPayOptions('chama', total).then((o) => {
            if (!live) return
            setOptions(o)
            setMethod((m) => (m && o.methods.some((x) => x.method === m && x.available) ? m : o.default))
        })
        return () => {
            live = false
        }
    }, [total])

    // Waiting for M-Pesa or the card page
    useEffect(() => {
        if (!payment || payment.status !== 'pending') return
        const t = setInterval(() => {
            chamasApi.payment(g, payment.id).then((p) => {
                setPayment(p)
                if (p.status === 'paid') onPaid()
            })
        }, 4000)
        return () => clearInterval(t)
    }, [payment, g, onPaid])

    const pay = () =>
        a.run(async () => {
            if (method === 'card') await cardChoiceReady()
            const p = await chamasApi.pay(g, {
                kind,
                ...(kind === 'contribution' ? { periods } : { amountKes: Number(amount) }),
                ...(loanId ? { loanId } : {}),
                method: method ?? undefined,
                ...(method === 'mpesa' && phone.trim() ? { phoneNumber: phone.trim() } : {}),
            })
            setPayment(p)
            if (p.checkoutUrl) openCheckout(p.checkoutUrl)
            if (p.status === 'paid') onPaid()
            return null
        })

    const title = kind === 'contribution' ? 'Pay contributions' : kind === 'fine' ? 'Pay fines' : 'Repay loan'
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{ov.name}</DialogDescription>
            <DialogBody>
                {payment?.status === 'paid' ? (
                    <div className="flex flex-col items-center py-6 text-center">
                        <CheckCircleIcon className="size-12 text-success" />
                        <p className="mt-3 font-semibold text-ink">{kes(payment.amountKes)} paid</p>
                        <p className="text-sm text-ink-muted">It&rsquo;s in the chama&rsquo;s books{payment.receipt ? ` (${payment.receipt})` : ''}.</p>
                    </div>
                ) : payment?.status === 'pending' ? (
                    <div className="py-6 text-center">
                        <p className="font-medium text-ink">{payment.method === 'card' ? 'Finish on the card page' : 'Check your phone'}</p>
                        <p className="mt-1 text-sm text-ink-muted">
                            {payment.method === 'card' ? 'This updates once the payment goes through.' : `Enter your M-Pesa PIN to pay ${kes(payment.amountKes)}.`}
                        </p>
                    </div>
                ) : (
                    <FieldGroup>
                        {payment?.status === 'failed' && <Notice tone="error">{payment.failure ?? 'The payment didn’t go through. Try again.'}</Notice>}
                        {kind === 'contribution' ? (
                            <Field>
                                <Label>How many periods</Label>
                                <Select value={String(periods)} onChange={(e) => setPeriods(Number(e.target.value))}>
                                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                                        <option key={n} value={n}>
                                            {n} {n <= owedPeriods.length ? '(owed)' : n === owedPeriods.length + 1 ? '(this and ahead)' : ''}
                                        </option>
                                    ))}
                                </Select>
                                <Description>Oldest owed first, then the periods ahead.</Description>
                            </Field>
                        ) : (
                            <Field>
                                <Label>Amount (KES)</Label>
                                <Input type="number" min={10} max={max} value={amount} onChange={(e) => setAmount(e.target.value)} />
                                {max !== undefined && <Description>Up to {kes(max)}.</Description>}
                            </Field>
                        )}
                        <p className="text-sm">
                            Total: <span className="font-semibold">{kes(total)}</span>
                        </p>
                        {options && <PayMethodPicker methods={options.methods} value={method} onChange={setMethod} savedCards={options.saved_cards} />}
                        {options && <KastaemFeeNote fee={options.kastaem_fee} />}
                        {method === 'mpesa' && (
                            <Field>
                                <Label>M-Pesa number</Label>
                                <Input type="tel" inputMode="tel" placeholder="07XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} />
<SavedNumbers numbers={options?.mpesa_numbers} onPick={setPhone} />
                                <Description>Leave blank to use your account&rsquo;s number.</Description>
                            </Field>
                        )}
                        {a.error && <Notice tone="error">{a.error}</Notice>}
                    </FieldGroup>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    {payment?.status === 'paid' ? 'Done' : 'Close'}
                </Button>
                {(!payment || payment.status === 'failed') && (
                    <Button className="btn-primary" disabled={a.busy || total < 1 || !method} onClick={pay}>
                        Pay {kes(options?.kastaem_fee?.payerPays ? options.kastaem_fee.totalKes : total)}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Members: statements; officials record cash
// ---------------------------------------------------------------------------------

function MembersTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const [list, setList] = useState<Statement[] | null>(null)
    const [cashFor, setCashFor] = useState<Statement | null>(null)
    const load = useCallback(() => chamasApi.statements(g).then((r) => setList(r.statements)), [g])
    useEffect(() => {
        load()
    }, [load])
    if (!list) return <LoadingRows rows={4} />
    return (
        <Panel
            title={ov.me.official ? 'Everyone’s statement' : 'Your statement'}
            actions={
                ov.me.official ? (
                    <DownloadButtons g={g} what="statements" label="Everyone" />
                ) : (
                    <span className="text-xs text-ink-muted">Officials see every member&rsquo;s statement</span>
                )
            }
        >
            <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-left text-xs text-ink-faint">
                    <tr>
                        <th className="px-5 py-2 font-medium">Member</th>
                        <th className="px-5 py-2 text-right font-medium">Owed</th>
                        <th className="px-5 py-2 text-right font-medium">Fines</th>
                        <th className="px-5 py-2 text-right font-medium">Paid in</th>
                        <th className="px-5 py-2 text-right font-medium">Loans</th>
                        {ov.me.official && <th />}
                    </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                    {list.map((s) => (
                        <tr key={s.memberId}>
                            <td className="px-5 py-2.5">
                                <p className="font-medium capitalize text-ink">{s.name}</p>
                                <p className="text-xs text-ink-faint">{ROLE_LABEL[s.role]}</p>
                            </td>
                            <td className={clsx('px-5 py-2.5 text-right', s.arrearsKes > 0 && 'text-danger-text')}>{kes(s.arrearsKes)}</td>
                            <td className="px-5 py-2.5 text-right">{kes(s.finesDueKes)}</td>
                            <td className="px-5 py-2.5 text-right">{kes(s.contributedKes)}</td>
                            <td className="px-5 py-2.5 text-right">{kes(s.loansOutstandingKes)}</td>
                            {ov.me.official && (
                                <td className="px-5 py-2.5 text-right">
                                    <Button plain onClick={() => setCashFor(s)}>
                                        Record cash
                                    </Button>
                                    <Button plain onClick={() => downloadChamaFile(g, 'member', 'pdf', s.memberId).catch((e) => alert((e as Error).message))}>
                                        Statement
                                    </Button>
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
            {cashFor && (
                <CashDialog
                    g={g}
                    who={cashFor}
                    each={Number(ov.settings.contributionKes ?? 0)}
                    onClose={() => setCashFor(null)}
                    onDone={() => {
                        load()
                        onChange()
                    }}
                />
            )}
        </Panel>
    )
}

function CashDialog({ g, who, each, onClose, onDone }: { g: string; who: Statement; each: number; onClose: () => void; onDone: () => void }) {
    const [amount, setAmount] = useState(each ? String(each) : '')
    const [kind, setKind] = useState<'regular' | 'penalty' | 'additional'>('regular')
    const [reference, setReference] = useState('')
    const a = useAction()
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Record cash from <span className="capitalize">{who.name}</span></DialogTitle>
            <DialogDescription>For money handed to an official or paid straight into the chama&rsquo;s bank. It&rsquo;s marked as cash in the books.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field>
                            <Label>Amount (KES)</Label>
                            <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                        </Field>
                        <Field>
                            <Label>For</Label>
                            <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                                <option value="regular">Contribution (oldest owed period)</option>
                                <option value="penalty">Fine</option>
                                <option value="additional">Extra savings</option>
                            </Select>
                        </Field>
                    </div>
                    <Field>
                        <Label>Receipt or bank reference (optional)</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} />
                    </Field>
                    {a.error && <Notice tone="error">{a.error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || !(Number(amount) > 0)}
                    onClick={async () => {
                        if (await a.run(() => chamasApi.cashContribution(g, { memberId: who.memberId, amountKes: Number(amount), kind, reference: reference.trim() || undefined }))) {
                            onDone()
                            onClose()
                        }
                    }}
                >
                    Record
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Withdrawals and other requests needing two officials
// ---------------------------------------------------------------------------------

function ApprovalCard({ g, item, onChange }: { g: string; item: ApprovalItem; onChange: () => void }) {
    const [note, setNote] = useState('')
    const [reference, setReference] = useState('')
    const a = useAction()
    const color =
        item.status === 'pending' ? 'amber' : item.status === 'rejected' ? 'red' : item.status === 'approved' && item.kind !== 'account' && item.kind !== 'role' ? 'blue' : 'green'
    return (
        <div className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-semibold capitalize text-ink">
                        {item.title}
                        {item.amountKes != null && <span className="ml-2 normal-case text-ink">{kes(item.amountKes)}</span>}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-muted">{item.detail}</p>
                    <p className="mt-1 text-xs text-ink-faint">
                        {item.kind === 'loan' ? 'Loan' : item.kind === 'account' ? 'Account change' : item.kind === 'role' ? 'Role change' : 'Withdrawal'} · asked {fmtDate(item.createdAt)}
                    </p>
                </div>
                <Badge color={color}>{item.statusLabel ?? STATUS_LABEL[item.status] ?? item.status}</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {item.decisions.map((d) => (
                    <span key={d.memberId} className={clsx('rounded-full px-2 py-1', d.decision === 'approve' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger-text')}>
                        {d.decision === 'approve' ? '✓' : '✕'} <span className="capitalize">{d.name}</span>
                        {d.note ? `: “${d.note}”` : ''}
                    </span>
                ))}
                {item.status === 'pending' && (
                    <span className="rounded-full bg-zinc-100 px-2 py-1 text-ink-muted">
                        {item.approvals} of {item.needed} officials
                    </span>
                )}
            </div>
            {item.canDecide && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Input className="max-w-xs" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                    <Button className="btn-primary" disabled={a.busy} onClick={async () => (await a.run(() => chamasApi.decide(g, item.kind, item.id, 'approve', note))) && onChange()}>
                        Approve
                    </Button>
                    <Button outline disabled={a.busy} onClick={async () => (await a.run(() => chamasApi.decide(g, item.kind, item.id, 'reject', note))) && onChange()}>
                        Reject
                    </Button>
                </div>
            )}
            {item.autoPayout?.status === 'waiting' && (
                <div className="mt-4 rounded-lg bg-primary-soft p-3">
                    <p className="text-sm text-navy-800">
                        Kastaem pays {kes(item.amountKes)} from the chama&rsquo;s float {new Date(item.autoPayout.releaseAt) > new Date() ? `on ${fmtDate(item.autoPayout.releaseAt)}` : 'now'}, the way the member gets paid.
                    </p>
                    {item.autoPayout.canStop && (item.kind === 'withdrawal' || item.kind === 'loan') && (
                        <div className="mt-2">
                            <Button outline disabled={a.busy} onClick={async () => (await a.run(() => chamasApi.stopAutoPayout(g, item.kind as 'withdrawal' | 'loan', item.id))) && onChange()}>
                                Stop the automatic payout
                            </Button>
                        </div>
                    )}
                </div>
            )}
            {item.next && (
                <div className="mt-4 rounded-lg bg-primary-soft p-3">
                    <p className="text-sm text-navy-800">
                        Two officials approved. Send {kes(item.amountKes)} from the chama&rsquo;s account, then record the bank or M-Pesa reference here.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <Input className="max-w-xs" placeholder="Reference, e.g. QAB12345XY" value={reference} onChange={(e) => setReference(e.target.value)} />
                        <Button
                            className="btn-primary"
                            disabled={a.busy || reference.trim().length < 4}
                            onClick={async () =>
                                (await a.run(() => (item.next === 'send' ? chamasApi.completeWithdrawal(g, item.id, reference.trim()) : chamasApi.disburse(g, item.id, reference.trim())))) &&
                                onChange()
                            }
                        >
                            Record as sent
                        </Button>
                    </div>
                </div>
            )}
            {a.error && (
                <div className="mt-3">
                    <Notice tone="error">{a.error}</Notice>
                </div>
            )}
        </div>
    )
}

function RequestsTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const [items, setItems] = useState<ApprovalItem[] | null>(null)
    const [asking, setAsking] = useState(false)
    const load = useCallback(() => chamasApi.approvals(g).then((r) => setItems(r.items)), [g])
    useEffect(() => {
        load()
    }, [load])
    const changed = () => {
        load()
        onChange()
    }
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-ink-muted">
                    Money leaves the chama&rsquo;s account only after two officials approve, never including the person receiving it. One rejection stops a request.
                </p>
                <Button className="btn-primary" onClick={() => setAsking(true)}>
                    Ask for a withdrawal
                </Button>
            </div>
            {!items && <LoadingRows rows={3} />}
            {items && items.filter((i) => i.kind !== 'loan').length === 0 && (
                <div className="card">
                    <EmptyState title="No withdrawals" text={<>Requests and their approvals show here.</>} />
                </div>
            )}
            {items?.filter((i) => i.kind !== 'loan').map((i) => <ApprovalCard key={i.kind + i.id} g={g} item={i} onChange={changed} />)}
            {asking && <WithdrawalDialog g={g} ov={ov} onClose={() => setAsking(false)} onDone={changed} />}
        </div>
    )
}

function WithdrawalDialog({ g, ov, onClose, onDone }: { g: string; ov: ChamaOverview; onClose: () => void; onDone: () => void }) {
    const [amount, setAmount] = useState('')
    const [kind, setKind] = useState('emergency')
    const [reason, setReason] = useState('')
    const a = useAction()
    const kinds = WITHDRAWAL_KINDS.filter((k) => ov.me.official || k.value !== 'group_expense')
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Ask for a withdrawal</DialogTitle>
            <DialogDescription>The books show {kes(ov.balanceKes)} available. Two officials decide.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field>
                            <Label>Amount (KES)</Label>
                            <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                        </Field>
                        <Field>
                            <Label>Kind</Label>
                            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
                                {kinds.map((k) => (
                                    <option key={k.value} value={k.value}>
                                        {k.label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    <Field>
                        <Label>What it&rsquo;s for</Label>
                        <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
                    {a.error && <Notice tone="error">{a.error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || !(Number(amount) > 0) || reason.trim().length < 3}
                    onClick={async () => {
                        if (await a.run(() => chamasApi.requestWithdrawal(g, { amountKes: Number(amount), kind, reason: reason.trim() }))) {
                            onDone()
                            onClose()
                        }
                    }}
                >
                    Send request
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Loans
// ---------------------------------------------------------------------------------

function LoansTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const [loans, setLoans] = useState<Loan[] | null>(null)
    const [items, setItems] = useState<ApprovalItem[]>([])
    const [asking, setAsking] = useState(false)
    const [repay, setRepay] = useState<Loan | null>(null)
    const [cash, setCash] = useState<Loan | null>(null)
    const load = useCallback(() => {
        chamasApi.loans(g).then((r) => setLoans(r.loans))
        chamasApi.approvals(g).then((r) => setItems(r.items.filter((i) => i.kind === 'loan')))
    }, [g])
    useEffect(() => {
        load()
    }, [load])
    const changed = () => {
        load()
        onChange()
    }
    const open = items.filter((i) => i.status === 'pending' || i.status === 'approved')
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-muted">
                    {Number(ov.settings.loanInterestPercent) > 0 ? `${ov.settings.loanInterestPercent}% interest a month on the amount borrowed.` : 'No interest on loans.'} Two
                    officials approve each loan.
                </p>
                <Button className="btn-primary" onClick={() => setAsking(true)}>
                    Ask for a loan
                </Button>
            </div>
            {open.map((i) => (
                <ApprovalCard key={i.id} g={g} item={i} onChange={changed} />
            ))}
            {!loans && <LoadingRows rows={3} />}
            {loans && (
                <Panel title={ov.me.official ? 'All loans' : 'Your loans'}>
                    {loans.length === 0 ? (
                        <p className="p-5 text-sm text-ink-muted">No loans yet.</p>
                    ) : (
                        <table className="w-full text-sm">
                            <tbody className="divide-y divide-line-soft">
                                {loans.map((l) => (
                                    <tr key={l.id}>
                                        <td className="px-5 py-3">
                                            <p className="font-medium capitalize text-ink">{l.borrower}</p>
                                            <p className="text-xs text-ink-faint">
                                                {kes(l.amountKes)} over {l.termMonths} months · {l.purpose}
                                            </p>
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            <p>{kes(l.outstandingKes)} left</p>
                                            <p className="text-xs text-ink-faint">of {kes(l.totalKes)}</p>
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            <Badge color={l.status === 'paid' ? 'green' : l.status === 'rejected' ? 'red' : l.status === 'active' || l.status === 'disbursed' ? 'blue' : 'amber'}>
                                                {STATUS_LABEL[l.status] ?? l.status}
                                            </Badge>
                                        </td>
                                        <td className="px-5 py-3 text-right">
                                            {['disbursed', 'active', 'defaulted'].includes(l.status) && l.mine && (
                                                <Button className="btn-primary" onClick={() => setRepay(l)}>
                                                    Repay
                                                </Button>
                                            )}
                                            {['disbursed', 'active', 'defaulted'].includes(l.status) && ov.me.official && !l.mine && (
                                                <Button plain onClick={() => setCash(l)}>
                                                    Record cash
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </Panel>
            )}
            {asking && <LoanDialog g={g} ov={ov} onClose={() => setAsking(false)} onDone={changed} />}
            {repay && <PayDialog g={g} ov={ov} kind="loan_repayment" loanId={repay.id} max={Number(repay.outstandingKes)} onClose={() => setRepay(null)} onPaid={changed} />}
            {cash && <LoanCashDialog g={g} loan={cash} onClose={() => setCash(null)} onDone={changed} />}
        </div>
    )
}

function LoanDialog({ g, ov, onClose, onDone }: { g: string; ov: ChamaOverview; onClose: () => void; onDone: () => void }) {
    const [amount, setAmount] = useState('')
    const [months, setMonths] = useState(3)
    const [purpose, setPurpose] = useState('')
    const a = useAction()
    const n = Number(amount) || 0
    const interest = Math.round((n * Number(ov.settings.loanInterestPercent) * months) / 100)
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Ask for a loan</DialogTitle>
            <DialogDescription>The chama has {kes(ov.balanceKes)} to lend. Two officials other than you decide.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field>
                            <Label>Amount (KES)</Label>
                            <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                        </Field>
                        <Field>
                            <Label>Repay over</Label>
                            <Select value={String(months)} onChange={(e) => setMonths(Number(e.target.value))}>
                                {[1, 2, 3, 4, 6, 9, 12, 18, 24, 36].map((m) => (
                                    <option key={m} value={m}>
                                        {m} month{m === 1 ? '' : 's'}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    <Field>
                        <Label>What it&rsquo;s for</Label>
                        <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} />
                    </Field>
                    {n > 0 && (
                        <p className="text-sm text-ink-muted">
                            You&rsquo;d repay {kes(n + interest)} in all ({kes(interest)} interest), about {kes(Math.ceil((n + interest) / months))} a month.
                        </p>
                    )}
                    {a.error && <Notice tone="error">{a.error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || n <= 0 || purpose.trim().length < 3}
                    onClick={async () => {
                        if (await a.run(() => chamasApi.requestLoan(g, { amountKes: n, termMonths: months, purpose: purpose.trim() }))) {
                            onDone()
                            onClose()
                        }
                    }}
                >
                    Send request
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function LoanCashDialog({ g, loan, onClose, onDone }: { g: string; loan: Loan; onClose: () => void; onDone: () => void }) {
    const [amount, setAmount] = useState(String(Math.ceil(Number(loan.outstandingKes))))
    const [reference, setReference] = useState('')
    const a = useAction()
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Record a cash repayment</DialogTitle>
            <DialogDescription>
                <span className="capitalize">{loan.borrower}</span> has {kes(loan.outstandingKes)} left to repay.
            </DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>Amount (KES)</Label>
                        <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Receipt or bank reference (optional)</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} />
                    </Field>
                    {a.error && <Notice tone="error">{a.error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || !(Number(amount) > 0)}
                    onClick={async () => {
                        if (await a.run(() => chamasApi.cashRepayment(g, loan.id, Number(amount), reference.trim() || undefined))) {
                            onDone()
                            onClose()
                        }
                    }}
                >
                    Record
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Merry-go-round
// ---------------------------------------------------------------------------------

function RotationTab({ g, ov }: { g: string; ov: ChamaOverview }) {
    const [r, setR] = useState<Rotation | null>(null)
    const [setting, setSetting] = useState(false)
    const a = useAction()
    const load = useCallback(() => chamasApi.rotation(g).then(setR), [g])
    useEffect(() => {
        load()
    }, [load])
    if (!r) return <LoadingRows rows={4} />
    const scheduled = r.rounds.filter((x) => x.status === 'scheduled')
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-2xl text-sm text-ink-muted">
                    Each {r.frequency.replace('ly', '')}&rsquo;s contributions go straight to that turn&rsquo;s member, paid out by Kastaem.
                    {r.expectedPerTurnKes ? ` Each turn brings about ${kes(r.expectedPerTurnKes)} from the other members.` : ''}
                </p>
                {ov.me.official &&
                    (r.running ? (
                        <Button outline disabled={a.busy} onClick={async () => (await a.run(() => chamasApi.stopRotation(g))) && load()}>
                            Stop after this turn
                        </Button>
                    ) : (
                        <Button className="btn-primary" onClick={() => setSetting(true)}>
                            Set the order
                        </Button>
                    ))}
            </div>
            {a.error && <Notice tone="error">{a.error}</Notice>}
            {a.done && <Notice tone="success">{a.done}</Notice>}
            {scheduled.length === 0 ? (
                <div className="card">
                    <EmptyState title="No merry-go-round" text={<>{ov.me.official ? 'Set the order of turns agreed at your meeting.' : 'The officials haven’t set one.'}</>} />
                </div>
            ) : (
                <ol className="card divide-y divide-line-soft">
                    {scheduled.map((x) => (
                        <li key={x.id} className={clsx('flex items-center justify-between gap-3 px-5 py-3', x.when === 'now' && 'bg-primary-soft')}>
                            <div className="flex items-center gap-3">
                                <span className="flex size-7 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold">{x.position}</span>
                                <div>
                                    <p className="font-medium capitalize text-ink">
                                        {x.name}
                                        {x.mine && <span className="ml-2 text-xs font-normal text-primary">You</span>}
                                    </p>
                                    <p className="text-xs text-ink-faint">{x.label}</p>
                                </div>
                            </div>
                            <div className="text-right text-sm">
                                {x.when === 'upcoming' && Number(x.collectedKes) === 0 ? (
                                    <span className="text-ink-faint">Upcoming</span>
                                ) : (
                                    <>
                                        <p>{kes(x.collectedKes)} collected</p>
                                        <p className="text-xs text-ink-faint">{kes(x.sentKes)} sent</p>
                                    </>
                                )}
                            </div>
                        </li>
                    ))}
                </ol>
            )}
            {setting && (
                <RotationDialog
                    g={g}
                    adviceAbove={r.adviceAbove}
                    onClose={() => setSetting(false)}
                    onDone={(res) => {
                        setR(res)
                        if (res.warning) a.setDone(res.warning)
                    }}
                />
            )}
        </div>
    )
}

function RotationDialog({ g, adviceAbove, onClose, onDone }: { g: string; adviceAbove: number; onClose: () => void; onDone: (r: Rotation) => void }) {
    const [order, setOrder] = useState<Statement[] | null>(null)
    const [start, setStart] = useState<'now' | 'next'>('next')
    const a = useAction()
    useEffect(() => {
        chamasApi.statements(g).then((r) => setOrder(r.statements))
    }, [g])
    const move = (i: number, d: number) =>
        setOrder((o) => {
            if (!o) return o
            const n = [...o]
            const j = i + d
            if (j < 0 || j >= n.length) return o
            ;[n[i], n[j]] = [n[j], n[i]]
            return n
        })
    const today = new Date()
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1)
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>Merry-go-round order</DialogTitle>
            <DialogDescription>
                One turn each, in this order. Everyone is told. {order && order.length > adviceAbove && `With ${order.length} turns the last member waits a long time: ${adviceAbove} or fewer work best.`}
            </DialogDescription>
            <DialogBody>
                {!order ? (
                    <LoadingRows rows={4} />
                ) : (
                    <ol className="divide-y divide-line-soft rounded-lg ring-1 ring-line-soft">
                        {order.map((m, i) => (
                            <li key={m.memberId} className="flex items-center justify-between px-3 py-2 text-sm">
                                <span className="capitalize">
                                    {i + 1}. {m.name}
                                </span>
                                <span className="flex gap-1">
                                    <Button plain aria-label="Earlier" onClick={() => move(i, -1)}>
                                        <ArrowUpIcon />
                                    </Button>
                                    <Button plain aria-label="Later" onClick={() => move(i, 1)}>
                                        <ArrowDownIcon />
                                    </Button>
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
                <Field className="mt-4">
                    <Label>First turn</Label>
                    <Select value={start} onChange={(e) => setStart(e.target.value as 'now' | 'next')}>
                        <option value="now">This period</option>
                        <option value="next">Next period</option>
                    </Select>
                </Field>
                {a.error && (
                    <div className="mt-3">
                        <Notice tone="error">{a.error}</Notice>
                    </div>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || !order || order.length < 2}
                    onClick={async () => {
                        let res: Rotation | null = null
                        const ok = await a.run(async () => {
                            res = await chamasApi.startRotation(
                                g,
                                order!.map((m) => m.memberId),
                                start === 'next' ? iso(next) : undefined,
                            )
                            return null
                        })
                        if (ok && res) {
                            onDone(res)
                            onClose()
                        }
                    }}
                >
                    Start
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------------

function MeetingsTab({ g, ov }: { g: string; ov: ChamaOverview }) {
    const [data, setData] = useState<Awaited<ReturnType<typeof chamasApi.meetings>> | null>(null)
    const [creating, setCreating] = useState(false)
    const [open, setOpen] = useState<string | null>(null)
    const load = useCallback(() => chamasApi.meetings(g).then(setData), [g])
    useEffect(() => {
        load()
    }, [load])
    if (!data) return <LoadingRows rows={3} />
    const row = (m: Meeting) => (
        <li key={m.id}>
            <button type="button" onClick={() => setOpen(m.id)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-zinc-50">
                <div>
                    <p className="font-medium text-ink">{m.title}</p>
                    <p className="text-xs text-ink-faint">
                        {fmtTime(m.scheduledAt)}
                        {m.location ? ` · ${m.location}` : m.link ? ' · Online' : ''}
                    </p>
                </div>
                <div className="text-right text-xs">
                    <Badge color={m.status === 'cancelled' ? 'red' : m.status === 'completed' ? 'green' : 'blue'}>
                        {m.status === 'in_progress' ? 'Under way' : m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                    </Badge>
                    {m.myAttendance && <p className="mt-1 capitalize text-ink-faint">You: {m.myAttendance}</p>}
                </div>
            </button>
        </li>
    )
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-ink-muted">
                    You&rsquo;ve attended {data.myAttendance.attended} of {data.myAttendance.held} meetings with attendance taken.
                </p>
                {ov.me.official && (
                    <Button className="btn-primary" onClick={() => setCreating(true)}>
                        Plan a meeting
                    </Button>
                )}
            </div>
            <Panel title="Coming up">
                {data.upcoming.length === 0 ? <p className="p-5 text-sm text-ink-muted">Nothing planned.</p> : <ul className="divide-y divide-line-soft">{data.upcoming.map(row)}</ul>}
            </Panel>
            {data.past.length > 0 && (
                <Panel title="Earlier">
                    <ul className="divide-y divide-line-soft">{data.past.map(row)}</ul>
                </Panel>
            )}
            {creating && <NewMeetingDialog g={g} onClose={() => setCreating(false)} onDone={load} />}
            {open && <MeetingDialog g={g} id={open} onClose={() => setOpen(null)} onChange={load} />}
        </div>
    )
}

function NewMeetingDialog({ g, onClose, onDone }: { g: string; onClose: () => void; onDone: () => void }) {
    const [title, setTitle] = useState('')
    const [when, setWhen] = useState('')
    const [place, setPlace] = useState('')
    const [link, setLink] = useState('')
    const [agenda, setAgenda] = useState('')
    const a = useAction()
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Plan a meeting</DialogTitle>
            <DialogDescription>Every member is told.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>Title</Label>
                        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Monthly meeting" />
                    </Field>
                    <Field>
                        <Label>When</Label>
                        <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field>
                            <Label>Where</Label>
                            <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Community hall" />
                        </Field>
                        <Field>
                            <Label>Or online link</Label>
                            <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
                        </Field>
                    </div>
                    <Field>
                        <Label>Agenda</Label>
                        <Textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
                    </Field>
                    {a.error && <Notice tone="error">{a.error}</Notice>}
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    className="btn-primary"
                    disabled={a.busy || title.trim().length < 3 || !when}
                    onClick={async () => {
                        const ok = await a.run(() =>
                            chamasApi.newMeeting(g, {
                                title: title.trim(),
                                scheduledAt: new Date(when).toISOString(),
                                location: place.trim() || undefined,
                                link: link.trim() || undefined,
                                agenda: agenda.trim() || undefined,
                            }),
                        )
                        if (ok) {
                            onDone()
                            onClose()
                        }
                    }}
                >
                    Plan it
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function MeetingDialog({ g, id, onClose, onChange }: { g: string; id: string; onClose: () => void; onChange: () => void }) {
    const [m, setM] = useState<Meeting | null>(null)
    const [marks, setMarks] = useState<Record<string, string>>({})
    const [minutes, setMinutes] = useState('')
    const a = useAction()
    useEffect(() => {
        chamasApi.meeting(g, id).then((x) => {
            setM(x)
            setMarks(Object.fromEntries((x.attendance ?? []).map((r) => [r.memberId, r.status])))
            setMinutes(x.minutes ?? '')
        })
    }, [g, id])
    const started = m ? new Date(m.scheduledAt).getTime() <= Date.now() + 3600_000 : false
    const editable = !!m?.official && m.status !== 'cancelled' && started
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>{m?.title ?? 'Meeting'}</DialogTitle>
            {m && (
                <DialogDescription>
                    {fmtTime(m.scheduledAt)}
                    {m.location ? ` · ${m.location}` : ''}
                    {m.link && (
                        <>
                            {' · '}
                            <a className="underline" href={m.link} target="_blank" rel="noreferrer">
                                Join online
                            </a>
                        </>
                    )}
                </DialogDescription>
            )}
            <DialogBody>
                {!m ? (
                    <LoadingRows rows={4} />
                ) : (
                    <div className="space-y-5">
                        {m.agenda && (
                            <div>
                                <p className="text-sm font-semibold text-ink">Agenda</p>
                                <p className="whitespace-pre-line text-sm text-ink-muted">{m.agenda}</p>
                            </div>
                        )}
                        <div>
                            <p className="text-sm font-semibold text-ink">Attendance</p>
                            {!started && <p className="text-sm text-ink-muted">Taken at the meeting.</p>}
                            {started && (
                                <ul className="mt-2 divide-y divide-line-soft rounded-lg ring-1 ring-line-soft">
                                    {(m.attendance ?? []).map((r) => (
                                        <li key={r.memberId} className="flex items-center justify-between px-3 py-2 text-sm">
                                            <span className="capitalize">{r.name}</span>
                                            {editable ? (
                                                <Select className="max-w-36" value={marks[r.memberId] ?? 'unmarked'} onChange={(e) => setMarks({ ...marks, [r.memberId]: e.target.value })}>
                                                    <option value="unmarked" disabled>
                                                        Not marked
                                                    </option>
                                                    <option value="present">Present</option>
                                                    <option value="late">Late</option>
                                                    <option value="excused">Excused</option>
                                                    <option value="absent">Absent</option>
                                                </Select>
                                            ) : (
                                                <span className="capitalize text-ink-muted">{r.status === 'unmarked' ? 'Not marked' : r.status}</span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-ink">Minutes</p>
                            {editable ? (
                                <Textarea rows={5} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="What was agreed" />
                            ) : (
                                <p className="whitespace-pre-line text-sm text-ink-muted">{m.minutes || 'None yet.'}</p>
                            )}
                        </div>
                        {a.error && <Notice tone="error">{a.error}</Notice>}
                        {a.done && <Notice tone="success">{a.done}</Notice>}
                    </div>
                )}
            </DialogBody>
            <DialogActions>
                {m?.official && m.status === 'scheduled' && (
                    <Button
                        outline
                        disabled={a.busy}
                        onClick={async () => {
                            if (await a.run(() => chamasApi.cancelMeeting(g, id))) {
                                onChange()
                                onClose()
                            }
                        }}
                    >
                        Cancel meeting
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Close
                </Button>
                {editable && (
                    <>
                        <Button
                            outline
                            disabled={a.busy}
                            onClick={async () => {
                                const list = Object.entries(marks)
                                    .filter(([, s]) => s !== 'unmarked')
                                    .map(([memberId, status]) => ({ memberId, status }))
                                let x: Meeting | null = null
                                if (await a.run(async () => {
                                    x = await chamasApi.markAttendance(g, id, list)
                                    return null
                                }, 'Attendance saved.')) {
                                    if (x) setM(x)
                                    onChange()
                                }
                            }}
                        >
                            Save attendance
                        </Button>
                        <Button
                            className="btn-primary"
                            disabled={a.busy || !minutes.trim()}
                            onClick={async () => {
                                let x: Meeting | null = null
                                if (await a.run(async () => {
                                    x = await chamasApi.saveMinutes(g, id, minutes.trim(), [])
                                    return null
                                }, 'Minutes saved; the meeting is closed.')) {
                                    if (x) setM(x)
                                    onChange()
                                }
                            }}
                        >
                            Save minutes
                        </Button>
                    </>
                )}
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Books
// ---------------------------------------------------------------------------------

const KIND_LABEL: Record<string, string> = {
    regular: 'Contribution',
    penalty: 'Fine',
    additional: 'Extra savings',
    interest: 'Interest',
    loan_repayment: 'Loan repayment',
    loan: 'Loan sent',
    emergency: 'Emergency withdrawal',
    share_payout: 'Share payout',
    group_expense: 'Chama expense',
    dissolution: 'Closing payout',
}

function BooksTab({ g }: { g: string }) {
    const [l, setL] = useState<Ledger | null>(null)
    useEffect(() => {
        chamasApi.ledger(g).then(setL)
    }, [g])
    if (!l) return <LoadingRows rows={5} />
    return (
        <div className="space-y-6">
            <Panel title="Money in and out" actions={<DownloadButtons g={g} what="books" label="Last 12 months" />}>
                {l.entries.length === 0 ? (
                    <p className="p-5 text-sm text-ink-muted">Nothing yet.</p>
                ) : (
                    <table className="w-full text-sm">
                        <tbody className="divide-y divide-line-soft">
                            {l.entries.map((e) => (
                                <tr key={e.direction + e.id}>
                                    <td className="px-5 py-2.5 text-ink-faint">{fmtDate(e.at)}</td>
                                    <td className="px-5 py-2.5">
                                        <p className="capitalize text-ink">{e.who}</p>
                                        <p className="text-xs text-ink-faint">
                                            {KIND_LABEL[e.kind] ?? e.kind}
                                            {e.method ? ` · ${e.method === 'mpesa' ? 'M-Pesa' : e.method}` : ''}
                                            {e.reference ? ` · ${e.reference}` : ''}
                                        </p>
                                    </td>
                                    <td className={clsx('px-5 py-2.5 text-right font-medium', e.direction === 'in' ? 'text-success' : 'text-ink')}>
                                        {e.direction === 'in' ? '+' : '−'}
                                        {kes(e.amountKes)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </Panel>
            <Panel title="Sent on to the chama's account by Kastaem">
                {Number(l.onTheWayKes) > 0 && <p className="border-b border-line-soft px-5 py-2.5 text-sm text-ink-muted">{kes(l.onTheWayKes)} on its way with the next payout.</p>}
                {l.toAccount.length === 0 ? (
                    <p className="p-5 text-sm text-ink-muted">Nothing sent yet.</p>
                ) : (
                    <table className="w-full text-sm">
                        <tbody className="divide-y divide-line-soft">
                            {l.toAccount.map((p) => (
                                <tr key={p.id}>
                                    <td className="px-5 py-2.5 text-ink-faint">{fmtDate(p.at)}</td>
                                    <td className="px-5 py-2.5">{p.to ?? p.method}</td>
                                    <td className="px-5 py-2.5 text-right">{kes(p.amountKes)}</td>
                                    <td className="px-5 py-2.5 text-right">
                                        <Badge color={p.status === 'sent' ? 'green' : p.status === 'failed' ? 'red' : 'amber'}>{p.status}</Badge>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </Panel>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// The chama's account, and settings
// ---------------------------------------------------------------------------------

function SettingsTab({ g, ov, onChange }: { g: string; ov: ChamaOverview; onChange: () => void }) {
    const [acc, setAcc] = useState<Awaited<ReturnType<typeof chamasApi.account>> | null>(null)
    const load = useCallback(() => chamasApi.account(g).then(setAcc), [g])
    useEffect(() => {
        load()
    }, [load])
    return (
        <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="The chama's account">
                {!acc ? (
                    <LoadingRows rows={2} />
                ) : (
                    <div className="space-y-4">
                        {acc.account ? (
                            <div>
                                <p className="font-medium text-ink">{acc.account.label}</p>
                                <p className="text-sm text-ink-muted">
                                    {acc.account.waiting ? `Changed: money goes here from ${fmtTime(acc.account.usableFrom)}.` : 'Kastaem sends the chama’s money here.'}
                                </p>
                                {acc.account.failure && <Notice tone="error">The last payout failed: {acc.account.failure}</Notice>}
                            </div>
                        ) : (
                            <p className="text-sm text-ink-muted">Not chosen yet. Two officials agree on the chama&rsquo;s paybill, till or bank account.</p>
                        )}
                        {acc.proposal && (
                            <ApprovalCard
                                g={g}
                                item={acc.proposal}
                                onChange={() => {
                                    load()
                                    onChange()
                                }}
                            />
                        )}
                        {acc.official && <AccountForm g={g} wallet={!!acc.walletOffered} onDone={load} />}
                    </div>
                )}
            </Panel>
            {ov.me.official ? (
                <SettingsForm g={g} ov={ov} onDone={onChange} />
            ) : (
                <Panel title="How the chama runs">
                    <dl className="space-y-2 text-sm">
                        <div className="flex justify-between">
                            <dt className="text-ink-muted">Contribution</dt>
                            <dd>{ov.settings.contributionKes ? `${kes(ov.settings.contributionKes)} ${ov.settings.frequency}` : 'Not set'}</dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-ink-muted">Fine for a missed period</dt>
                            <dd>{kes(ov.settings.lateFineKes)}</dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-ink-muted">Loans</dt>
                            <dd>{ov.settings.allowLoans ? `Yes, ${ov.settings.loanInterestPercent}% a month` : 'No'}</dd>
                        </div>
                        <div className="flex justify-between">
                            <dt className="text-ink-muted">Officials</dt>
                            <dd className="text-right capitalize">{ov.officials.map((o) => `${o.name} (${ROLE_LABEL[o.role]})`).join(', ')}</dd>
                        </div>
                    </dl>
                </Panel>
            )}
        </div>
    )
}

function AccountForm({ g, wallet, onDone }: { g: string; wallet: boolean; onDone: () => void }) {
    const [method, setMethod] = useState<AccountInput['method']>('paybill')
    const [number, setNumber] = useState('')
    const [account, setAccount] = useState('')
    const [bank, setBank] = useState({ bank_name: '', branch: '', account_name: '', account_number: '' })
    const a = useAction()
    const body = (): AccountInput =>
        method === 'paybill'
            ? { method, paybill: number.trim(), account: account.trim() }
            : method === 'till'
              ? { method, till: number.trim() }
              : method === 'wallet'
                ? { method }
                : { method, bank: { ...bank, branch: bank.branch || undefined } }
    return (
        <div className="space-y-3 border-t border-line-soft pt-4">
            <p className="text-sm font-semibold text-ink">Propose an account</p>
            <Select value={method} onChange={(e) => setMethod(e.target.value as AccountInput['method'])}>
                <option value="paybill">Paybill</option>
                <option value="till">Till (Buy Goods)</option>
                <option value="bank">Bank account</option>
                {wallet && <option value="wallet">Kastaem wallet (Kastaem pays approved withdrawals and loans)</option>}
            </Select>
            {method === 'wallet' ? (
                <p className="text-sm text-ink-muted">
                    Members pay into the chama&rsquo;s Kastaem wallet. Once two officials approve a withdrawal or loan, Kastaem pays the member from it: at once
                    up to KES 50,000, larger amounts after a day, and any official can stop it before then.
                </p>
            ) : method !== 'bank' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                    <Input placeholder={method === 'paybill' ? 'Paybill number' : 'Till number'} value={number} onChange={(e) => setNumber(e.target.value)} />
                    {method === 'paybill' && <Input placeholder="Account number" value={account} onChange={(e) => setAccount(e.target.value)} />}
                </div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                    <Input placeholder="Bank" value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} />
                    <Input placeholder="Branch (optional)" value={bank.branch} onChange={(e) => setBank({ ...bank, branch: e.target.value })} />
                    <Input placeholder="Account name" value={bank.account_name} onChange={(e) => setBank({ ...bank, account_name: e.target.value })} />
                    <Input placeholder="Account number" value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value })} />
                </div>
            )}
            <p className="text-xs text-ink-muted">Another official must approve it. A change takes effect a day after it&rsquo;s approved.</p>
            {a.error && <Notice tone="error">{a.error}</Notice>}
            {a.done && <Notice tone="success">{a.done}</Notice>}
            <Button className="btn-primary" disabled={a.busy} onClick={async () => (await a.run(() => chamasApi.proposeAccount(g, body()))) && onDone()}>
                Propose
            </Button>
        </div>
    )
}

function SettingsForm({ g, ov, onDone }: { g: string; ov: ChamaOverview; onDone: () => void }) {
    const s = ov.settings
    const [amount, setAmount] = useState(s.contributionKes ? String(Math.round(Number(s.contributionKes))) : '')
    const [frequency, setFrequency] = useState(s.frequency)
    const [fine, setFine] = useState(String(Math.round(Number(s.lateFineKes))))
    const [max, setMax] = useState(String(s.maxMembers))
    const [loans, setLoans] = useState(s.allowLoans)
    const [rate, setRate] = useState(String(s.loanInterestPercent))
    const a = useAction()
    return (
        <Panel title="Settings">
            <FieldGroup>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                        <Label>Contribution (KES)</Label>
                        <Input type="number" min={10} value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>How often</Label>
                        <Select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}>
                            <option value="weekly">Weekly</option>
                            <option value="monthly">Monthly</option>
                            <option value="quarterly">Quarterly</option>
                            <option value="daily">Daily</option>
                        </Select>
                    </Field>
                    <Field>
                        <Label>Fine for a missed period (KES)</Label>
                        <Input type="number" min={0} value={fine} onChange={(e) => setFine(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Most members</Label>
                        <Input type="number" min={2} max={ov.maxMembersAllowed} value={max} onChange={(e) => setMax(e.target.value)} />
                        <Description>Up to {ov.maxMembersAllowed}. Most chamas run well with 10 to 30.</Description>
                    </Field>
                </div>
                <Field className="flex items-center justify-between gap-4">
                    <Label>Members can borrow</Label>
                    <Switch checked={loans} onChange={setLoans} />
                </Field>
                {loans && (
                    <Field>
                        <Label>Interest a month (%)</Label>
                        <Input type="number" min={0} max={30} step="0.5" value={rate} onChange={(e) => setRate(e.target.value)} />
                    </Field>
                )}
                {a.error && <Notice tone="error">{a.error}</Notice>}
                {a.done && <Notice tone="success">{a.done}</Notice>}
                <div>
                    <Button
                        className="btn-primary"
                        disabled={a.busy}
                        onClick={async () =>
                            (await a.run(
                                () =>
                                    chamasApi.settings(g, {
                                        ...(amount ? { contributionKes: Number(amount) } : {}),
                                        frequency,
                                        lateFineKes: Number(fine || 0),
                                        maxMembers: Number(max),
                                        allowLoans: loans,
                                        loanInterestPercent: Number(rate || 0),
                                    }),
                                'Saved.',
                            )) && onDone()
                        }
                    >
                        Save
                    </Button>
                </div>
            </FieldGroup>
        </Panel>
    )
}
