'use client'

/**
 * One invoice: amounts, lines, dates, and recording money received by hand.
 *
 * Fixed here:
 *   - It loaded through queries the server doesn't have (invoice, not getInvoice), so it
 *     never opened.
 *   - "Cancel invoice" and "Send M-Pesa prompt" called mutations that don't exist on the
 *     server, so both always failed. They're gone; recipients pay from the Kastaem app,
 *     and there is no way to cancel an invoice yet.
 *   - Record a payment received outside Kastaem (cash, M-Pesa to your own paybill, bank,
 *     cheque, card), and see every payment on the invoice, in-app ones included.
 *   - confirm() and alert() popups, which the desktop window may not show, are gone.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useState, Suspense } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BanknotesIcon } from '@heroicons/react/16/solid'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { getInvoice, getInvoiceLineItems, getInvoicePayments, InvoiceStatus, recordInvoicePayment, type InvoicePayment, type InvoicePaymentMethod } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/table'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../../components/kastaem-kit'
import { day, daysLate, invoiceTypeLabel, InvoiceStatusBadge, isLate, message } from '../../payments-ui'

const kes = (v: string | number) => formatCurrency(String(v), 'KES')

function InvoicePageBody() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Invoice />}</DesktopPage>
}

function Invoice() {
    const id = useIdParam()
    const [recording, setRecording] = useState(false)
    const [notice, setNotice] = useState('')

    const invoice = useQuery({ queryKey: ['invoice', id], queryFn: () => getInvoice(id) })
    const lines = useQuery({ queryKey: ['invoice', id, 'lines'], queryFn: () => getInvoiceLineItems(id) })
    const payments = useQuery({ queryKey: ['invoice', id, 'payments'], queryFn: () => getInvoicePayments(id) })

    if (invoice.isLoading)
        return (
            <Panel>
                <LoadingRows rows={5} />
            </Panel>
        )
    const i = invoice.data
    if (invoice.error || !i)
        return (
            <div className="space-y-6">
                <BackButton href="/payments/invoices">Invoices</BackButton>
                <Panel>
                    <EmptyState icon={DocumentTextIcon} title="This invoice isn’t available" text={message(invoice.error, 'It may have been removed.')} />
                </Panel>
            </div>
        )

    const late = isLate(i)
    const open = Number(i.balanceKes) > 0 && i.status !== InvoiceStatus.Cancelled && i.status !== InvoiceStatus.Refunded

    return (
        <div className="space-y-6">
            <BackButton href="/payments/invoices">Invoices</BackButton>
            <PageHeader
                eyebrow={`${i.invoiceNumber} · ${invoiceTypeLabel(i.invoiceType)}`}
                title={i.title}
                description={i.description}
                actions={
                    <div className="flex items-center gap-3">
                        <InvoiceStatusBadge status={late ? 'overdue' : i.status} />
                        {open && (
                            <Button className="btn-primary" onClick={() => setRecording(true)}>
                                <BanknotesIcon data-slot="icon" className="size-4" />
                                Record a payment
                            </Button>
                        )}
                    </div>
                }
            />

            {notice && (
                <Notice tone="success" onDismiss={() => setNotice('')}>
                    {notice}
                </Notice>
            )}
            {late && <Notice tone="error">{daysLate(i.dueDate)} days past due, with {kes(i.balanceKes)} still owed.</Notice>}

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <Panel title="What’s billed">
                        {lines.isLoading ? (
                            <LoadingRows rows={3} />
                        ) : lines.data?.length ? (
                            <Table bleed className="[--gutter:--spacing(6)]">
                                <TableHead>
                                    <TableRow>
                                        <TableHeader>Item</TableHeader>
                                        <TableHeader className="text-right">Qty</TableHeader>
                                        <TableHeader className="text-right">Each</TableHeader>
                                        <TableHeader className="text-right">Total</TableHeader>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {lines.data.map((l) => (
                                        <TableRow key={l.id}>
                                            <TableCell className="text-ink">{l.description}</TableCell>
                                            <TableCell className="text-right tabular-nums">{Number(l.quantity)}</TableCell>
                                            <TableCell className="text-right tabular-nums">{kes(l.unitPriceKes)}</TableCell>
                                            <TableCell className="text-right font-medium tabular-nums">{kes(l.totalKes)}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        ) : (
                            <p className="text-sm text-ink-muted">{i.description || 'A single amount, with no itemised lines.'}</p>
                        )}
                        <dl className="mt-6 ml-auto max-w-xs space-y-2 text-sm">
                            {[
                                ['Subtotal', i.subtotalKes],
                                ...(Number(i.discountKes) ? [['Discount', `-${i.discountKes}`]] : []),
                                ...(Number(i.taxKes) ? [['Tax', i.taxKes]] : []),
                                ...(Number(i.lateFeeKes) ? [['Late fee', i.lateFeeKes]] : []),
                            ].map(([k, v]) => (
                                <div key={k} className="flex justify-between">
                                    <dt className="text-ink-muted">{k}</dt>
                                    <dd className="tabular-nums text-ink">{kes(v)}</dd>
                                </div>
                            ))}
                            <div className="flex justify-between border-t border-line pt-2 font-semibold">
                                <dt className="text-ink">Total</dt>
                                <dd className="tabular-nums text-ink">{kes(i.totalAmountKes)}</dd>
                            </div>
                        </dl>
                    </Panel>

                    <Panel title="Payments">
                        {payments.isLoading ? (
                            <LoadingRows rows={2} />
                        ) : payments.error ? (
                            <p className="text-sm text-danger">{message(payments.error, 'Couldn’t load the payments.')}</p>
                        ) : payments.data?.length ? (
                            <PaymentList payments={payments.data} />
                        ) : (
                            <p className="text-sm text-ink-muted">No payments yet.</p>
                        )}
                    </Panel>

                    {(i.notes || i.termsAndConditions) && (
                        <Panel title="Notes">
                            {i.notes && <p className="whitespace-pre-wrap text-sm text-ink">{i.notes}</p>}
                            {i.termsAndConditions && <p className="mt-3 whitespace-pre-wrap text-sm text-ink-muted">{i.termsAndConditions}</p>}
                        </Panel>
                    )}
                </div>

                <div className="space-y-6">
                    <Panel>
                        <p className="text-sm text-ink-muted">Still owed</p>
                        <p className={`mt-1 font-display text-3xl font-semibold tracking-tight tabular-nums ${late ? 'text-danger' : 'text-ink'}`}>{kes(i.balanceKes)}</p>
                        <p className="mt-1 text-sm text-ink-muted">
                            {kes(i.paidAmountKes)} paid of {kes(i.totalAmountKes)}
                        </p>
                        <dl className="mt-5 space-y-2 border-t border-line-soft pt-4 text-sm">
                            {[
                                ['Issued', day(i.issueDate)],
                                ['Due', day(i.dueDate)],
                                ...(i.paidAt ? [['Paid in full', day(i.paidAt)]] : []),
                                ...(i.lateFeePercentage ? [['Late fee', `${Number(i.lateFeePercentage)}%`]] : []),
                            ].map(([k, v]) => (
                                <div key={k} className="flex justify-between">
                                    <dt className="text-ink-faint">{k}</dt>
                                    <dd className="text-ink">{v}</dd>
                                </div>
                            ))}
                        </dl>
                    </Panel>
                    {open && <p className="text-sm text-ink-muted">The recipient can pay this from the Kastaem app by M-Pesa or from their wallet. It updates here when they do.</p>}
                </div>
            </div>

            {recording && (
                <RecordPayment
                    invoiceId={i.id}
                    owed={i.balanceKes}
                    onClose={() => setRecording(false)}
                    onDone={(amount) => {
                        setRecording(false)
                        setNotice(`${kes(amount)} recorded.`)
                    }}
                />
            )}
        </div>
    )
}

const METHODS: { value: InvoicePaymentMethod; label: string; reference: string; required: boolean }[] = [
    { value: 'cash', label: 'Cash', reference: 'Receipt number (optional)', required: false },
    { value: 'mpesa', label: 'M-Pesa (to your own paybill or till)', reference: 'M-Pesa code', required: true },
    { value: 'bank_transfer', label: 'Bank transfer or deposit', reference: 'Bank reference', required: true },
    { value: 'cheque', label: 'Cheque', reference: 'Cheque number', required: true },
    { value: 'card', label: 'Card terminal', reference: 'Terminal receipt (optional)', required: false },
    { value: 'other', label: 'Other', reference: 'Reference (optional)', required: false },
]

const methodLabel = (m: string) =>
    m === 'wallet' ? 'Kastaem wallet' : METHODS.find((x) => x.value === m)?.label.replace(/ \(.*\)$/, '') ?? m

function PaymentList({ payments }: { payments: InvoicePayment[] }) {
    return (
        <Table bleed className="[--gutter:--spacing(6)]">
            <TableHead>
                <TableRow>
                    <TableHeader>Received</TableHeader>
                    <TableHeader>How</TableHeader>
                    <TableHeader>Reference</TableHeader>
                    <TableHeader className="text-right">Amount</TableHeader>
                </TableRow>
            </TableHead>
            <TableBody>
                {payments.map((p) => (
                    <TableRow key={p.id}>
                        <TableCell>{day(p.receivedAt)}</TableCell>
                        <TableCell className="text-ink">
                            {methodLabel(p.method)}
                            {p.note && <div className="text-xs text-ink-muted">{p.note}</div>}
                        </TableCell>
                        <TableCell className="text-ink-muted">{p.reference || '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">
                            <span className="font-medium text-ink">{kes(p.amountKes)}</span>
                            {Number(p.feeKes) > 0 && <div className="text-xs text-ink-muted">Kastaem fee {kes(p.feeKes)}</div>}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    )
}

const today = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Money received outside Kastaem. */
function RecordPayment({ invoiceId, owed, onClose, onDone }: { invoiceId: string; owed: string; onClose: () => void; onDone: (amount: string) => void }) {
    const qc = useQueryClient()
    const [amount, setAmount] = useState(String(Number(owed)))
    const [method, setMethod] = useState<InvoicePaymentMethod>('cash')
    const [reference, setReference] = useState('')
    const [received, setReceived] = useState(today())
    const [note, setNote] = useState('')
    const m = METHODS.find((x) => x.value === method)!

    const save = useMutation({
        mutationFn: async () => {
            const value = Number(amount)
            if (!(value > 0)) throw new Error('Enter an amount above zero.')
            if (value > Number(owed)) throw new Error(`That’s more than the ${kes(owed)} still owed.`)
            if (m.required && !reference.trim()) throw new Error(`Enter the ${m.reference.toLowerCase()}.`)
            // The date picked, at midday local time, or now when it's today
            const receivedAt = received === today() ? undefined : new Date(`${received}T12:00:00`).toISOString()
            await recordInvoicePayment({
                invoiceId,
                amountKes: String(value),
                method,
                reference: reference.trim() || undefined,
                note: note.trim() || undefined,
                receivedAt,
            })
            return String(value)
        },
        onSuccess: (value) => {
            qc.invalidateQueries({ queryKey: ['invoice', invoiceId] })
            qc.invalidateQueries({ queryKey: ['invoices'] })
            onDone(value)
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Record a payment</DialogTitle>
            <DialogDescription>For money you received outside Kastaem. Payments made in the Kastaem app are recorded by themselves.</DialogDescription>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t record the payment.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field>
                        <Label>Amount (KES)</Label>
                        <Input type="number" inputMode="decimal" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
                        <Description>{kes(owed)} is still owed.</Description>
                    </Field>
                    <Field>
                        <Label>How it was paid</Label>
                        <Select value={method} onChange={(e) => setMethod(e.target.value as InvoicePaymentMethod)}>
                            {METHODS.map((x) => (
                                <option key={x.value} value={x.value}>
                                    {x.label}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>{m.reference}</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} />
                        <Description>The same reference can’t be recorded twice.</Description>
                    </Field>
                    <Field>
                        <Label>Date received</Label>
                        <Input type="date" max={today()} value={received} onChange={(e) => setReceived(e.target.value)} />
                    </Field>
                    <Field>
                        <Label>Note (optional)</Label>
                        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Paid at the office" />
                    </Field>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Record payment'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function InvoicePage() {
    return (
        <Suspense>
            <InvoicePageBody />
        </Suspense>
    )
}
