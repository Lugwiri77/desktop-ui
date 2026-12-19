'use client'

/**
 * Payouts: where Kastaem pays what it owes you (stays hosted, event tickets sold; for a
 * person, paid chats and trips), what's owed, and what's been paid.
 *
 * Kastaem pays once a day, by itself, to the place chosen here: an M-Pesa number, a
 * paybill or till, a bank account (sent by Kastaem's team), or the Kastaem wallet once
 * Kastaem offers it. A change applies after a day and everyone is emailed, so someone who
 * got into the account can't quietly send the money elsewhere.
 *
 * Organisations: administrators only. Backed by /api/payouts (src/services/earnings_payouts.rs).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BanknotesIcon } from '@heroicons/react/24/outline'
import { toast } from 'sonner'
import { getPayouts, METHOD_LABEL, SOURCE_LABEL, setPayoutDestination, type DestinationInput, type PayoutMethod, type Payouts } from '@/lib/payouts-api'
import { isAdministrator } from '@/lib/roles'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { Field, FieldGroup, Label, Description } from '../components/fieldset'
import { Input } from '../components/input'
import { Select } from '../components/select'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'

const kes = (n: number | null | undefined) =>
    `KES ${Number(n ?? 0).toLocaleString('en-KE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

const STATUS = {
    sending: { label: 'Sending', color: 'blue' },
    due: { label: 'Being sent by bank', color: 'amber' },
    sent: { label: 'Paid', color: 'green' },
    failed: { label: 'Didn’t go through', color: 'red' },
} as const

export default function PayoutsPage() {
    return (
        <DesktopPage allow={(u) => u.accountType === 'Personal' || isAdministrator(u.userRole)}>{() => <PayoutsView />}</DesktopPage>
    )
}

function PayoutsView() {
    const q = useQuery({ queryKey: ['payouts'], queryFn: getPayouts })
    const [changing, setChanging] = useState(false)
    const d = q.data
    const payable = d?.owed.reduce((n, o) => n + o.payable, 0) ?? 0
    const held = d?.owed.reduce((n, o) => n + o.held, 0) ?? 0
    const paid = d?.payouts.filter((p) => p.status === 'sent').reduce((n, p) => n + p.amount, 0) ?? 0

    return (
        <div className="space-y-6">
            <PageHeader title="Payouts" description="Where Kastaem sends what it owes you, and what it has paid." />
            {q.error && <Notice tone="error">{message(q.error, 'Couldn’t load your payouts.')}</Notice>}
            {q.isLoading && (
                <Panel>
                    <LoadingRows />
                </Panel>
            )}
            {d && (
                <>
                    <StatGrid
                        items={[
                            { label: 'Payable now', value: kes(payable), hint: 'Sent at the next daily payout', tone: 'success' },
                            { label: 'Not payable yet', value: kes(held), hint: 'Held until the stay, event, chat or trip is over' },
                            { label: 'Paid to you (recent)', value: kes(paid) },
                        ]}
                    />

                    <Panel
                        title="Where you’re paid"
                        actions={
                            !changing && (
                                <Button outline onClick={() => setChanging(true)}>
                                    {d.destination?.chosen ? 'Change' : 'Choose'}
                                </Button>
                            )
                        }
                    >
                        {changing ? (
                            <DestinationForm data={d} onDone={() => setChanging(false)} />
                        ) : d.destination ? (
                            <div className="space-y-3">
                                <p className="font-medium text-ink">{d.destination.label}</p>
                                {d.destination.failure ? (
                                    <Notice tone="error">
                                        Kastaem couldn’t pay you there: {d.destination.failure} Choose another way to be paid; what you’re owed is kept until you do.
                                    </Notice>
                                ) : d.destination.waiting ? (
                                    <Notice tone="attention">
                                        Payouts go here from {when(d.destination.usable_from)}. A change waits a day so nobody can quietly send your money elsewhere; until
                                        then nothing is paid out.
                                    </Notice>
                                ) : (
                                    <p className="text-sm text-ink-muted">
                                        {d.automatic
                                            ? 'Kastaem sends what’s payable here once a day, and tells you each time.'
                                            : 'Kastaem sends what’s payable here and tells you each time.'}
                                        {d.destination.method === 'bank' && ' Bank transfers are sent by Kastaem’s team and take a day or two.'}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <Notice tone="attention">Choose where Kastaem should pay you. Nothing is paid out until you do.</Notice>
                        )}
                    </Panel>

                    {d.owed.length > 0 && (
                        <Panel title="Owed to you">
                            <table className="w-full text-left text-sm">
                                <thead className="text-xs text-ink-muted">
                                    <tr>
                                        <th className="py-2 font-medium">For</th>
                                        <th className="py-2 font-medium">Payable now</th>
                                        <th className="py-2 font-medium">Not payable yet</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line-soft">
                                    {d.owed.map((o) => (
                                        <tr key={o.source}>
                                            <td className="py-2">{SOURCE_LABEL[o.source] ?? o.source}</td>
                                            <td className="py-2 tabular-nums">{kes(o.payable)}</td>
                                            <td className="py-2 tabular-nums">{kes(o.held)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </Panel>
                    )}

                    <Panel title="Payouts">
                        {d.payouts.length === 0 ? (
                            <EmptyState icon={BanknotesIcon} title="No payouts yet" text="Each payment Kastaem sends you shows here." />
                        ) : (
                            <table className="w-full text-left text-sm">
                                <tbody className="divide-y divide-line-soft">
                                    {d.payouts.map((p) => (
                                        <tr key={p.id}>
                                            <td className="py-2">
                                                {SOURCE_LABEL[p.source] ?? p.source}
                                                <div className="text-xs text-ink-faint">{when(p.sent_at ?? p.created_at)}</div>
                                            </td>
                                            <td className="py-2 tabular-nums font-medium">{kes(p.amount)}</td>
                                            <td className="py-2 text-ink-muted">
                                                {p.destination ?? p.method}
                                                {p.reference && <div className="text-xs">Ref {p.reference}</div>}
                                            </td>
                                            <td className="py-2 text-right">
                                                <Badge color={STATUS[p.status].color}>{STATUS[p.status].label}</Badge>
                                                {p.status === 'failed' && p.failure && <div className="mt-1 text-xs text-danger-text">{p.failure}. It’s owed to you again.</div>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </Panel>
                </>
            )}
        </div>
    )
}

function DestinationForm({ data, onDone }: { data: Payouts; onDone: () => void }) {
    const qc = useQueryClient()
    const [method, setMethod] = useState<PayoutMethod>(data.destination?.chosen ? data.destination.method : data.methods.includes('paybill') ? 'paybill' : 'mpesa')
    const [phone, setPhone] = useState('')
    const [paybill, setPaybill] = useState('')
    const [account, setAccount] = useState('')
    const [till, setTill] = useState('')
    const [bank, setBank] = useState({ bank_name: '', branch: '', account_name: '', account_number: '' })
    const save = useMutation({
        mutationFn: () => {
            const input: DestinationInput = { method }
            if (method === 'mpesa') input.phone = phone
            if (method === 'paybill') Object.assign(input, { paybill, account })
            if (method === 'till') input.till = till
            if (method === 'bank') input.bank = bank
            return setPayoutDestination(input)
        },
        onSuccess: (r) => {
            toast.success(r.destination.waiting ? 'Saved. Payouts go there from tomorrow; everyone has been told.' : 'Saved')
            qc.invalidateQueries({ queryKey: ['payouts'] })
            onDone()
        },
        onError: (e: Error) => toast.error(e.message),
    })
    const change = data.destination != null

    return (
        <form
            className="space-y-5"
            onSubmit={(e) => {
                e.preventDefault()
                save.mutate()
            }}
        >
            <FieldGroup>
                <Field>
                    <Label>Pay to</Label>
                    <Select value={method} onChange={(e) => setMethod(e.target.value as PayoutMethod)}>
                        {data.methods.map((m) => (
                            <option key={m} value={m}>
                                {METHOD_LABEL[m]}
                            </option>
                        ))}
                    </Select>
                </Field>
                {method === 'mpesa' && (
                    <Field>
                        <Label>M-Pesa number</Label>
                        <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
                    </Field>
                )}
                {method === 'paybill' && (
                    <>
                        <Field>
                            <Label>Paybill number</Label>
                            <Input inputMode="numeric" value={paybill} onChange={(e) => setPaybill(e.target.value)} placeholder="247247" />
                        </Field>
                        <Field>
                            <Label>Account number</Label>
                            <Description>The account to pay into at that paybill (up to 13 characters).</Description>
                            <Input value={account} maxLength={13} onChange={(e) => setAccount(e.target.value)} />
                        </Field>
                    </>
                )}
                {method === 'till' && (
                    <Field>
                        <Label>Till number</Label>
                        <Input inputMode="numeric" value={till} onChange={(e) => setTill(e.target.value)} />
                    </Field>
                )}
                {method === 'bank' && (
                    <>
                        <Field>
                            <Label>Bank</Label>
                            <Input value={bank.bank_name} onChange={(e) => setBank({ ...bank, bank_name: e.target.value })} placeholder="e.g. KCB" />
                        </Field>
                        <Field>
                            <Label>Branch (optional)</Label>
                            <Input value={bank.branch} onChange={(e) => setBank({ ...bank, branch: e.target.value })} />
                        </Field>
                        <Field>
                            <Label>Name on the account</Label>
                            <Input value={bank.account_name} onChange={(e) => setBank({ ...bank, account_name: e.target.value })} />
                        </Field>
                        <Field>
                            <Label>Account number</Label>
                            <Input value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value })} />
                        </Field>
                    </>
                )}
                {method === 'wallet' && <p className="text-sm text-ink-muted">What you’re owed goes into your Kastaem wallet once a day.</p>}
            </FieldGroup>
            {change && (
                <Notice tone="attention">
                    For your safety a change applies after a day, and everyone who manages this account is told. Until then nothing is paid out.
                </Notice>
            )}
            <div className="flex gap-3">
                <Button type="submit" className="btn-primary" disabled={save.isPending}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
                <Button plain onClick={onDone}>
                    Cancel
                </Button>
            </div>
        </form>
    )
}
