'use client'

/**
 * The bursar's fee accounts: every student's balance, and one student's statement with
 * what can be done on it (record a cash, bank or cheque payment; a credit or debit;
 * refund a payment made through Kastaem). Backend: src/education/fees.rs.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { BanknotesIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { schoolApi, METHOD_LABEL, relationshipLabel, type FeePayment, type FeeStatement } from '@/lib/school-api'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'
import { Field, Label } from '../components/fieldset'
import { Input, InputGroup } from '../components/input'
import { Select } from '../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { EmptyState, LoadingRows, Notice, Panel, Tabs } from '../components/kastaem-kit'

export const FEES_KEY = ['school-fees-rest'] as const
const msg = (e: unknown, fallback = 'Something went wrong. Try again.') => (e instanceof Error && e.message) || fallback
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

/** "KES 4,500 owed", "KES 300 in credit", "Paid up" */
export function BalanceText({ kes, className = '' }: { kes: number; className?: string }) {
    if (kes > 0) return <span className={'font-medium text-danger ' + className}>{formatCurrency(kes)}</span>
    if (kes < 0) return <span className={'font-medium text-success ' + className}>{formatCurrency(-kes)} credit</span>
    return <span className={'text-ink-muted ' + className}>Paid up</span>
}

export function FeeAccounts() {
    const [search, setSearch] = useState('')
    const [owing, setOwing] = useState(false)
    const [opened, setOpened] = useState<string | null>(null)
    const list = useQuery({
        queryKey: [...FEES_KEY, 'accounts', search.trim(), owing],
        queryFn: () => schoolApi.accounts({ q: search.trim(), owing }),
        placeholderData: (p) => p,
    })
    const rows = list.data ?? []
    return (
        <Panel
            title="Fee accounts"
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <InputGroup>
                        <MagnifyingGlassIcon data-slot="icon" />
                        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, admission or account no." aria-label="Search students" />
                    </InputGroup>
                    <Select value={owing ? 'owing' : 'all'} onChange={(e) => setOwing(e.target.value === 'owing')} aria-label="Which students" className="max-w-36">
                        <option value="all">Everyone</option>
                        <option value="owing">Owing only</option>
                    </Select>
                </div>
            }
        >
            {list.error ? (
                <Notice tone="error">{msg(list.error, 'Couldn’t load the fee accounts.')}</Notice>
            ) : list.isLoading ? (
                <LoadingRows />
            ) : rows.length === 0 ? (
                <EmptyState icon={BanknotesIcon} title={search || owing ? 'No students match' : 'No students yet'} text="Each student gets a fee account number the first time their fees are billed." />
            ) : (
                <Table className="[--gutter:--spacing(6)]" bleed dense>
                    <TableHead>
                        <TableRow>
                            <TableHeader>Student</TableHeader>
                            <TableHeader>Class</TableHeader>
                            <TableHeader>Account no.</TableHeader>
                            <TableHeader>Last paid</TableHeader>
                            <TableHeader className="text-right">Balance</TableHeader>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {rows.map((r) => (
                            <TableRow key={r.studentId} className="cursor-pointer hover:bg-surface-muted" onClick={() => setOpened(r.studentId)}>
                                <TableCell>
                                    <p className="font-medium text-ink">{r.name}</p>
                                    <p className="text-xs text-ink-faint">{r.admissionNo}</p>
                                </TableCell>
                                <TableCell>{[r.gradeLevel, r.classSection].filter(Boolean).join(' ') || '—'}</TableCell>
                                <TableCell className="font-mono tabular-nums">{r.accountNo ?? '—'}</TableCell>
                                <TableCell>{day(r.lastPaidAt) || '—'}</TableCell>
                                <TableCell className="text-right tabular-nums">
                                    <BalanceText kes={r.balanceKes} />
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
            {opened && <AccountDialog studentId={opened} onClose={() => setOpened(null)} />}
        </Panel>
    )
}

type Action = 'statement' | 'record' | 'adjust'

export function AccountDialog({ studentId, onClose }: { studentId: string; onClose: () => void }) {
    const qc = useQueryClient()
    const key = [...FEES_KEY, 'account', studentId]
    const q = useQuery({ queryKey: key, queryFn: () => schoolApi.account(studentId) })
    const [tab, setTab] = useState<Action>('statement')
    const [refunding, setRefunding] = useState<FeePayment | null>(null)
    const changed = (s?: FeeStatement) => {
        if (s) qc.setQueryData(key, (old: FeeStatement | undefined) => ({ ...old, ...s }))
        else qc.invalidateQueries({ queryKey: key })
        qc.invalidateQueries({ queryKey: [...FEES_KEY, 'accounts'] })
        qc.invalidateQueries({ queryKey: [...FEES_KEY, 'overview'] })
    }
    const s = q.data
    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{s ? s.name : 'Fee account'}</DialogTitle>
            <DialogBody className="space-y-5">
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {s && (
                    <>
                        <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg bg-surface-muted p-4">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-ink-faint">Balance</p>
                                <BalanceText kes={s.balanceKes} className="font-display text-2xl" />
                            </div>
                            <div className="text-right text-sm text-ink-muted">
                                <p>
                                    {s.admissionNo} · {[s.gradeLevel, s.classSection].filter(Boolean).join(' ')}
                                </p>
                                <p>
                                    Paybill <span className="font-mono text-ink">{s.paybill ?? '—'}</span> · Account <span className="font-mono text-ink">{s.accountNo}</span>
                                </p>
                            </div>
                        </div>
                        <Tabs
                            value={tab}
                            onChange={setTab}
                            tabs={[
                                { id: 'statement', label: 'Statement' },
                                { id: 'record', label: 'Record a payment' },
                                { id: 'adjust', label: 'Credit or debit' },
                            ]}
                        />
                        {tab === 'statement' && <StatementTab s={s} onRefund={setRefunding} />}
                        {tab === 'record' && (
                            <RecordTab
                                studentId={studentId}
                                onDone={() => {
                                    changed()
                                    setTab('statement')
                                }}
                            />
                        )}
                        {tab === 'adjust' && (
                            <AdjustTab
                                studentId={studentId}
                                onDone={(st) => {
                                    changed(st)
                                    setTab('statement')
                                }}
                            />
                        )}
                        {!!s.guardians?.length && (
                            <div>
                                <p className="mb-2 text-sm font-semibold text-ink">Guardians</p>
                                <ul className="space-y-1 text-sm text-ink-muted">
                                    {s.guardians.map((g) => (
                                        <li key={g.id}>
                                            {g.fullName} ({relationshipLabel(g.relationship)}) · {g.phone}
                                            {g.inviteStatus === 'accepted' ? (g.canPayFees ? ' · pays in the app' : ' · in the app, not paying fees') : g.inviteStatus === 'invited' ? ' · invited' : ''}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </>
                )}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
            {refunding && (
                <RefundDialog
                    payment={refunding}
                    onClose={() => setRefunding(null)}
                    onDone={(st) => {
                        changed(st)
                        setRefunding(null)
                    }}
                />
            )}
        </Dialog>
    )
}

function StatementTab({ s, onRefund }: { s: FeeStatement; onRefund: (p: FeePayment) => void }) {
    const payment = (id: string | null) => s.payments.find((p) => p.id === id)
    if (s.lines.length === 0) return <p className="text-sm text-ink-muted">Nothing on this account yet. Bill the term to put its fees here.</p>
    return (
        <Table dense className="[--gutter:--spacing(1)]">
            <TableHead>
                <TableRow>
                    <TableHeader>Date</TableHeader>
                    <TableHeader>Details</TableHeader>
                    <TableHeader className="text-right">Amount</TableHeader>
                    <TableHeader className="text-right">Balance</TableHeader>
                    <TableHeader />
                </TableRow>
            </TableHead>
            <TableBody>
                {s.lines.map((l) => {
                    const p = l.kind === 'payment' ? payment(l.paymentId) : undefined
                    return (
                        <TableRow key={l.id}>
                            <TableCell className="whitespace-nowrap">{day(l.at)}</TableCell>
                            <TableCell className="max-w-md whitespace-normal">
                                <span className="text-ink">{l.description}</span>
                                {l.kind === 'credit' && <Badge color="green" className="ml-2">Credit</Badge>}
                                {l.kind === 'debit' && <Badge color="amber" className="ml-2">Debit</Badge>}
                                {l.kind === 'refund' && <Badge color="zinc" className="ml-2">Refund</Badge>}
                                {p?.status === 'refunded' && <Badge color="zinc" className="ml-2">Refunded{p.refund === 'due' ? ' · to send' : ''}</Badge>}
                            </TableCell>
                            <TableCell className={'text-right tabular-nums ' + (l.owed ? 'text-ink' : 'text-success')}>
                                {l.owed ? '' : '− '}
                                {formatCurrency(l.amountKes)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-ink-muted">{formatCurrency(l.balanceKes)}</TableCell>
                            <TableCell className="text-right">
                                {p && p.status === 'paid' && p.throughKastaem && (
                                    <Button plain onClick={() => onRefund(p)}>
                                        Refund
                                    </Button>
                                )}
                            </TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}

function RecordTab({ studentId, onDone }: { studentId: string; onDone: () => void }) {
    const [amount, setAmount] = useState('')
    const [method, setMethod] = useState<'cash' | 'bank' | 'cheque'>('cash')
    const [reference, setReference] = useState('')
    const [payer, setPayer] = useState('')
    const [paidOn, setPaidOn] = useState(() => new Date().toISOString().slice(0, 10))
    const m = useMutation({
        mutationFn: () => schoolApi.record(studentId, { amountKes: Number(amount), method, reference: reference.trim() || undefined, paidOn, payerName: payer.trim() || undefined }),
        onSuccess: onDone,
    })
    return (
        <div className="space-y-4">
            <p className="text-sm text-ink-muted">For money the school took itself. Payments in the Spreang app and by paybill go on the account by themselves.</p>
            <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                    <Label>Amount (KES)</Label>
                    <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field>
                    <Label>How it was paid</Label>
                    <Select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                        <option value="cash">Cash</option>
                        <option value="bank">Bank deposit or transfer</option>
                        <option value="cheque">Cheque</option>
                    </Select>
                </Field>
                <Field>
                    <Label>{method === 'cash' ? 'Receipt book no. (optional)' : method === 'bank' ? 'Bank reference' : 'Cheque number'}</Label>
                    <Input value={reference} onChange={(e) => setReference(e.target.value)} />
                </Field>
                <Field>
                    <Label>Paid on</Label>
                    <Input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                </Field>
                <Field className="sm:col-span-2">
                    <Label>Paid by (optional)</Label>
                    <Input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="e.g. Mary Wanjiku" />
                </Field>
            </div>
            {m.error && <Notice tone="error">{msg(m.error)}</Notice>}
            <Button className="btn-primary" disabled={m.isPending || !(Number(amount) > 0)} onClick={() => m.mutate()}>
                {m.isPending ? 'Recording…' : `Record ${Number(amount) > 0 ? formatCurrency(Number(amount)) : 'payment'}`}
            </Button>
        </div>
    )
}

function AdjustTab({ studentId, onDone }: { studentId: string; onDone: (s: FeeStatement) => void }) {
    const [kind, setKind] = useState<'credit' | 'debit'>('credit')
    const [amount, setAmount] = useState('')
    const [what, setWhat] = useState('')
    const m = useMutation({ mutationFn: () => schoolApi.adjust(studentId, kind, Number(amount), what.trim()), onSuccess: onDone })
    return (
        <div className="space-y-4">
            <p className="text-sm text-ink-muted">A credit lowers what&apos;s owed (a bursary, a sibling discount, a fee waived after billing). A debit adds to it (a lost book, a trip). Parents see the description.</p>
            <div className="grid gap-4 sm:grid-cols-3">
                <Field>
                    <Label>Type</Label>
                    <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                        <option value="credit">Credit (less owed)</option>
                        <option value="debit">Debit (more owed)</option>
                    </Select>
                </Field>
                <Field>
                    <Label>Amount (KES)</Label>
                    <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field>
                    <Label>Description</Label>
                    <Input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. CDF bursary" />
                </Field>
            </div>
            {m.error && <Notice tone="error">{msg(m.error)}</Notice>}
            <Button className="btn-primary" disabled={m.isPending || !(Number(amount) > 0) || what.trim().length < 3} onClick={() => m.mutate()}>
                {m.isPending ? 'Saving…' : kind === 'credit' ? 'Add credit' : 'Add debit'}
            </Button>
        </div>
    )
}

function RefundDialog({ payment, onClose, onDone }: { payment: FeePayment; onClose: () => void; onDone: (s: FeeStatement) => void }) {
    const [reason, setReason] = useState('')
    const m = useMutation({ mutationFn: () => schoolApi.refund(payment.id, reason.trim()), onSuccess: onDone })
    const how =
        payment.method === 'wallet'
            ? 'It goes straight back to their Kastaem wallet, from the school’s wallet.'
            : payment.method === 'card'
              ? 'It goes back to the card they paid with.'
              : payment.method === 'mpesa'
                ? 'Kastaem sends it back by M-Pesa to the number that paid.'
                : 'Safaricom doesn’t share the number that paid by paybill: send it back yourselves, then mark it sent under Refunds to send.'
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>
                Refund {formatCurrency(payment.amountKes)} ({METHOD_LABEL[payment.method]})?
            </DialogTitle>
            <DialogBody className="space-y-3">
                <p className="text-sm text-ink-muted">
                    Receipt {payment.receiptNo}. {how} It goes back on the account as owed. Only payments Kastaem hasn&apos;t yet passed on to the school can be refunded here.
                </p>
                <Field>
                    <Label>Reason (the parent sees it)</Label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Paid twice" />
                </Field>
                {m.error && <Notice tone="error">{msg(m.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="red" disabled={m.isPending || reason.trim().length < 3} onClick={() => m.mutate()}>
                    {m.isPending ? 'Refunding…' : 'Refund'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

export function RefundsToSend({ refunds }: { refunds: { id: string; amountKes: number; reason: string; failure: string | null; studentName: string }[] }) {
    const qc = useQueryClient()
    const [open, setOpen] = useState<string | null>(null)
    const [method, setMethod] = useState<'mpesa' | 'bank' | 'cash'>('mpesa')
    const [ref, setRef] = useState('')
    const m = useMutation({
        mutationFn: () => schoolApi.refundSent(open!, method, ref.trim()),
        onSuccess: () => {
            setOpen(null)
            setRef('')
            qc.invalidateQueries({ queryKey: FEES_KEY })
        },
    })
    if (!refunds.length) return null
    return (
        <Panel title="Refunds to send">
            <ul className="divide-y divide-line">
                {refunds.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                            <p className="font-medium text-ink">
                                {formatCurrency(r.amountKes)} · {r.studentName}
                            </p>
                            <p className="text-xs text-ink-faint">
                                {r.reason}
                                {r.failure ? ` · ${r.failure}` : ''}
                            </p>
                        </div>
                        <Button outline onClick={() => setOpen(r.id)}>
                            Mark sent
                        </Button>
                    </li>
                ))}
            </ul>
            <Dialog open={!!open} onClose={() => setOpen(null)}>
                <DialogTitle>How was it sent?</DialogTitle>
                <DialogBody className="grid gap-4 sm:grid-cols-2">
                    <Field>
                        <Label>Method</Label>
                        <Select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                            <option value="mpesa">M-Pesa</option>
                            <option value="bank">Bank</option>
                            <option value="cash">Cash</option>
                        </Select>
                    </Field>
                    <Field>
                        <Label>Reference</Label>
                        <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. SLK4XY…" />
                    </Field>
                    {m.error && (
                        <Notice tone="error" className="sm:col-span-2">
                            {msg(m.error)}
                        </Notice>
                    )}
                </DialogBody>
                <DialogActions>
                    <Button plain onClick={() => setOpen(null)}>
                        Cancel
                    </Button>
                    <Button className="btn-primary" disabled={m.isPending || ref.trim().length < 3} onClick={() => m.mutate()}>
                        Mark sent
                    </Button>
                </DialogActions>
            </Dialog>
        </Panel>
    )
}
