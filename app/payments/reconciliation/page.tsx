'use client'

/**
 * Reconciliation: check payments Kastaem recorded against what actually reached the
 * bank or M-Pesa. Upload a statement and Kastaem matches what it can; anything left can
 * be matched by hand. Administrators only.
 *
 * New here: the list of payments not yet matched, and matching one by hand. Before, an
 * upload was the only way, and nothing showed what was still unmatched.
 */

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpTrayIcon, LinkIcon } from '@heroicons/react/16/solid'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { autoMatchStatements, getUnreconciledTransactions, reconcilePaymentTransaction, uploadStatement, type PaymentTransaction } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { message } from '../payments-ui'

const METHOD: Record<PaymentTransaction['paymentMethod'], string> = { mpesa: 'M-Pesa', flutterwave: 'Card', intasend: 'Card or bank', wallet: 'Wallet', manual: 'Recorded by hand' }
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })

export default function ReconciliationPage() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Reconciliation />}</DesktopPage>
}

function Reconciliation() {
    const qc = useQueryClient()
    const file = useRef<HTMLInputElement>(null)
    const [confidence, setConfidence] = useState('70')
    const [result, setResult] = useState<{ ok: boolean; text: string; details?: string[] } | null>(null)
    const [matching, setMatching] = useState<PaymentTransaction | null>(null)

    const unmatched = useQuery({ queryKey: ['unreconciled'], queryFn: () => getUnreconciledTransactions(200) })

    const upload = useMutation({
        mutationFn: async (f: File) => {
            if (!/\.csv$/i.test(f.name)) throw new Error('Choose a CSV file. Most banks and M-Pesa let you download statements as CSV.')
            if (f.size > 5_000_000) throw new Error('That file is over 5 MB. Download a shorter period.')
            const up = await uploadStatement(f.name, await f.text())
            if (!up.success) throw new Error(up.errors[0] || 'The statement couldn’t be read.')
            const match = await autoMatchStatements(up.statementReference, Number(confidence))
            return { up, match }
        },
        onSuccess: ({ up, match }) => {
            qc.invalidateQueries({ queryKey: ['unreconciled'] })
            setResult({
                ok: true,
                text: `Read ${up.importedRows} of ${up.totalRows} lines${up.skippedRows ? ` (${up.skippedRows} skipped)` : ''}. Matched ${match.reconciledCount} payments.`,
                details: [...up.errors, ...match.errors].slice(0, 5),
            })
        },
        onError: (e) => setResult({ ok: false, text: message(e, 'Couldn’t upload the statement.') }),
        onSettled: () => {
            if (file.current) file.current.value = ''
        },
    })

    const list = unmatched.data ?? []

    return (
        <div className="space-y-6">
            <BackButton href="/payments">Payments</BackButton>
            <PageHeader title="Reconciliation" description="Check that payments recorded in Kastaem really reached your bank or M-Pesa." />

            {result && (
                <Notice tone={result.ok ? 'success' : 'error'} onDismiss={() => setResult(null)}>
                    {result.text}
                    {!!result.details?.length && (
                        <ul className="mt-2 list-disc pl-5 text-sm">
                            {result.details.map((d) => (
                                <li key={d}>{d}</li>
                            ))}
                        </ul>
                    )}
                </Notice>
            )}

            <Panel title="Upload a statement">
                <div className="flex flex-col gap-6 lg:flex-row lg:items-end">
                    <div className="flex-1 text-sm text-ink-muted">
                        <p>Download a statement as CSV from your bank or the M-Pesa portal and upload it here. Kastaem matches each line to a payment by amount, date and reference.</p>
                        <p className="mt-2">M-Pesa statements, bank statements with debit and credit columns, and card settlement reports are recognised.</p>
                    </div>
                    <Field className="lg:w-56">
                        <Label>How sure before matching</Label>
                        <Select value={confidence} onChange={(e) => setConfidence(e.target.value)}>
                            <option value="90">Very sure (fewer matches)</option>
                            <option value="70">Fairly sure</option>
                            <option value="50">Somewhat sure (check them)</option>
                        </Select>
                    </Field>
                    <input
                        ref={file}
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f) upload.mutate(f)
                        }}
                    />
                    <Button className="btn-primary" disabled={upload.isPending} onClick={() => file.current?.click()}>
                        <ArrowUpTrayIcon data-slot="icon" className="size-4" />
                        {upload.isPending ? 'Reading and matching…' : 'Choose a CSV'}
                    </Button>
                </div>
            </Panel>

            <Panel title={list.length ? `Not matched yet (${list.length})` : 'Not matched yet'}>
                {unmatched.error ? (
                    <Notice tone="error">{message(unmatched.error, 'Couldn’t load the payments.')}</Notice>
                ) : unmatched.isLoading ? (
                    <LoadingRows />
                ) : !list.length ? (
                    <EmptyState icon={CheckCircleIcon} title="Everything is matched" text="Payments show here until a statement line confirms them." />
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Payment</TableHeader>
                                <TableHeader>How</TableHeader>
                                <TableHeader>When</TableHeader>
                                <TableHeader className="text-right">Amount</TableHeader>
                                <TableHeader />
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {list.map((t) => (
                                <TableRow key={t.id}>
                                    <TableCell>
                                        <p className="font-medium text-ink">{t.description || t.transactionReference}</p>
                                        <p className="text-xs text-ink-faint">{t.gatewayReference || t.transactionReference}</p>
                                    </TableCell>
                                    <TableCell>{METHOD[t.paymentMethod] ?? t.paymentMethod}</TableCell>
                                    <TableCell className="text-ink-muted">{when(t.completedAt ?? t.initiatedAt)}</TableCell>
                                    <TableCell className="text-right font-semibold tabular-nums">{formatCurrency(t.amountKes, 'KES')}</TableCell>
                                    <TableCell className="text-right">
                                        <Button plain onClick={() => setMatching(t)}>
                                            <LinkIcon data-slot="icon" className="size-4" />
                                            Match
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            {matching && (
                <MatchDialog
                    payment={matching}
                    onClose={() => setMatching(null)}
                    onDone={() => {
                        setMatching(null)
                        qc.invalidateQueries({ queryKey: ['unreconciled'] })
                        setResult({ ok: true, text: 'Payment matched.' })
                    }}
                />
            )}
        </div>
    )
}

function MatchDialog({ payment, onClose, onDone }: { payment: PaymentTransaction; onClose: () => void; onDone: () => void }) {
    const [reference, setReference] = useState('')
    const [notes, setNotes] = useState('')
    const save = useMutation({
        mutationFn: () => {
            if (!reference.trim()) throw new Error('Enter the reference from the statement line.')
            return reconcilePaymentTransaction(payment.id, reference.trim(), notes.trim() || undefined)
        },
        onSuccess: onDone,
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Match {formatCurrency(payment.amountKes, 'KES')} by hand</DialogTitle>
            <DialogDescription>Use this when you’ve found the payment on a statement yourself.</DialogDescription>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t match it.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field>
                        <Label>Statement reference</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. the M-Pesa receipt or bank reference" autoFocus />
                    </Field>
                    <Field>
                        <Label>Note (optional)</Label>
                        <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
                        <Description>Kept with the payment for your auditors.</Description>
                    </Field>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Matching…' : 'Match'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
