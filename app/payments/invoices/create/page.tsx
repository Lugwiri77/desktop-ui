'use client'

/**
 * Bill someone. Administrators only.
 *
 * Fixed here:
 *   - It sent fields the server's invoice input doesn't have (recipientAccountType,
 *     recipientName, amount, currency…), so no invoice could be created.
 *   - The recipient was a raw ID typed by hand. Now it's their Kastaem account number,
 *     looked up so you see whose it is before sending.
 *   - Dates are this computer's calendar dates, not UTC's.
 */

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { formatCurrency } from '@/lib/formatting-utils'
import { createInvoiceWithItems, getPaymentAccountsByOwner, lookupAccountByNumber, type AccountLookup, type InvoiceType } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { DatePicker } from '../../../components/DatePicker'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Select } from '../../../components/select'
import { Textarea } from '../../../components/textarea'
import { DesktopPage } from '../../../components/desktop-page'
import { Notice, PageHeader, Panel } from '../../../components/kastaem-kit'
import { addDays, INVOICE_TYPE_LABEL, localDate, message } from '../../payments-ui'

type Line = { description: string; quantity: string; unitPrice: string }
const kes = (n: number) => formatCurrency(String(n), 'KES')

export default function CreateInvoicePage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)} elsewhere="/payments">
            {() => (
                // useSearchParams needs a Suspense boundary in the static export
                <Suspense>
                    <CreateInvoice />
                </Suspense>
            )}
        </DesktopPage>
    )
}

function CreateInvoice() {
    const router = useRouter()
    const params = useSearchParams()
    const qc = useQueryClient()
    const typeFromLink = params.get('type')

    const [number, setNumber] = useState('')
    const [recipient, setRecipient] = useState<AccountLookup | null>(null)
    const [looking, setLooking] = useState(false)
    const [type, setType] = useState<InvoiceType>(typeFromLink && typeFromLink in INVOICE_TYPE_LABEL ? (typeFromLink as InvoiceType) : 'service')
    const [title, setTitle] = useState('')
    const [lines, setLines] = useState<Line[]>([{ description: '', quantity: '1', unitPrice: '' }])
    const [discount, setDiscount] = useState('')
    const [dueDate, setDueDate] = useState(addDays(14))
    const [lateFee, setLateFee] = useState('')
    const [accountId, setAccountId] = useState('')
    const [notes, setNotes] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    const accounts = useQuery({ queryKey: ['payment-accounts'], queryFn: getPaymentAccountsByOwner })
    const usable = (accounts.data ?? []).filter((a) => a.status === 'active')

    const subtotal = lines.reduce((n, l) => n + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0)
    const total = Math.max(0, subtotal - (Number(discount) || 0))
    const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))

    const lookUp = async () => {
        const n = number.trim()
        if (!n) return
        setLooking(true)
        setError('')
        setRecipient(null)
        try {
            const r = await lookupAccountByNumber(n)
            if (!r.found || !r.accountId || !r.accountType) setError(`No Kastaem account has the number ${n}.`)
            else setRecipient(r)
        } catch (e) {
            setError(message(e, 'Couldn’t look that number up.'))
        } finally {
            setLooking(false)
        }
    }

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!recipient?.accountId || !recipient.accountType) return setError('Find who you’re billing first.')
        if (!title.trim()) return setError('Give the invoice a title.')
        const filled = lines.filter((l) => l.description.trim() || l.unitPrice)
        if (!filled.length) return setError('Add at least one item.')
        for (const l of filled) {
            if (!l.description.trim()) return setError('Every item needs a description.')
            if (!(Number(l.quantity) > 0)) return setError(`Enter a quantity for “${l.description.trim()}”.`)
            if (!(Number(l.unitPrice) > 0)) return setError(`Enter a price for “${l.description.trim()}”.`)
        }
        if (!(total > 0)) return setError('The total must be above zero.')
        if (dueDate < localDate()) return setError('The due date can’t be in the past.')
        if (lateFee && !(Number(lateFee) >= 0 && Number(lateFee) <= 100)) return setError('The late fee is a percentage from 0 to 100.')

        setSaving(true)
        try {
            const invoice = await createInvoiceWithItems({
                recipientType: recipient.accountType,
                recipientId: recipient.accountId,
                invoiceType: type,
                title: title.trim(),
                lineItems: filled.map((l) => ({ description: l.description.trim(), quantity: String(Number(l.quantity)), unitPriceKes: String(Number(l.unitPrice)) })),
                discountKes: Number(discount) > 0 ? String(Number(discount)) : undefined,
                lateFeePercentage: Number(lateFee) > 0 ? String(Number(lateFee)) : undefined,
                issueDate: localDate(),
                dueDate,
                paymentAccountId: accountId || undefined,
                notes: notes.trim() || undefined,
            })
            qc.invalidateQueries({ queryKey: ['invoices'] })
            router.push(`/payments/invoices/view?id=${invoice.id}`)
        } catch (err) {
            setError(message(err, 'Couldn’t create the invoice. Try again.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="max-w-3xl space-y-6">
            <BackButton href="/payments/invoices">Invoices</BackButton>
            <PageHeader title="New invoice" description="They’re told in the Kastaem app and can pay by M-Pesa or from their wallet." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <form onSubmit={submit} className="space-y-6">
                <Panel title="Who you’re billing">
                    {recipient ? (
                        <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-canvas p-4">
                            <div className="flex items-center gap-3">
                                <CheckCircleIcon className="size-5 text-success" />
                                <div>
                                    <p className="font-medium text-ink">{recipient.accountName}</p>
                                    <p className="text-xs text-ink-faint">Account {recipient.accountNumber}</p>
                                </div>
                            </div>
                            <Button plain onClick={() => setRecipient(null)}>
                                Change
                            </Button>
                        </div>
                    ) : (
                        <Field>
                            <Label>Their Kastaem account number</Label>
                            <div className="mt-3 flex gap-3">
                                <Input
                                    value={number}
                                    onChange={(e) => setNumber(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault()
                                            lookUp()
                                        }
                                    }}
                                    placeholder="It’s on their profile in the Kastaem app"
                                />
                                <Button outline type="button" disabled={looking || !number.trim()} onClick={lookUp}>
                                    {looking ? 'Looking…' : 'Find'}
                                </Button>
                            </div>
                        </Field>
                    )}
                </Panel>

                <Panel title="What for">
                    <FieldGroup>
                        <div className="grid gap-6 sm:grid-cols-3">
                            <Field className="sm:col-span-2">
                                <Label>Title</Label>
                                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. March cleaning service" />
                            </Field>
                            <Field>
                                <Label>Kind</Label>
                                <Select value={type} onChange={(e) => setType(e.target.value as InvoiceType)}>
                                    {Object.entries(INVOICE_TYPE_LABEL).map(([v, l]) => (
                                        <option key={v} value={v}>
                                            {l}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                        </div>

                        <div className="space-y-3">
                            <div className="grid grid-cols-[1fr_5rem_8rem_2.25rem] gap-3 text-sm font-medium text-ink">
                                <span>Item</span>
                                <span>Qty</span>
                                <span>Price (KES)</span>
                                <span />
                            </div>
                            {lines.map((l, i) => (
                                <div key={i} className="grid grid-cols-[1fr_5rem_8rem_2.25rem] items-center gap-3">
                                    <Input aria-label="Item" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="What it is" />
                                    <Input aria-label="Quantity" type="number" min="1" step="any" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                                    <Input aria-label="Price" type="number" min="0" step="0.01" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} />
                                    <Button plain aria-label="Remove item" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                                        <TrashIcon data-slot="icon" className="size-4" />
                                    </Button>
                                </div>
                            ))}
                            <Button plain onClick={() => setLines((ls) => [...ls, { description: '', quantity: '1', unitPrice: '' }])}>
                                <PlusIcon data-slot="icon" className="size-4" />
                                Add an item
                            </Button>
                        </div>

                        <div className="ml-auto w-full max-w-xs space-y-3">
                            <Field>
                                <Label>Discount (KES, optional)</Label>
                                <Input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                            </Field>
                            <div className="flex justify-between border-t border-line pt-3 font-semibold text-ink">
                                <span>Total</span>
                                <span className="tabular-nums">{kes(total)}</span>
                            </div>
                        </div>
                    </FieldGroup>
                </Panel>

                <Panel title="Payment terms">
                    <FieldGroup>
                        <div className="grid gap-6 sm:grid-cols-2">
                            <DatePicker label="Due" name="dueDate" value={dueDate} onChange={(e) => setDueDate(e.target.value)} minDate={localDate()} required />
                            <Field>
                                <Label>Late fee (%, optional)</Label>
                                <Input type="number" min="0" max="100" step="0.1" value={lateFee} onChange={(e) => setLateFee(e.target.value)} placeholder="0" />
                                <Description>Added once, if it isn’t paid by the due date.</Description>
                            </Field>
                        </div>
                        <Field>
                            <Label>Paid into</Label>
                            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                                <option value="">Your default account</option>
                                {usable.map((a) => (
                                    <option key={a.id} value={a.id}>
                                        {a.accountName}
                                        {a.isDefault ? ' (default)' : ''}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field>
                            <Label>Note to them (optional)</Label>
                            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
                        </Field>
                    </FieldGroup>
                </Panel>

                <div className="flex justify-end gap-3">
                    <Button plain href="/payments/invoices">
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={saving}>
                        {saving ? 'Sending…' : total > 0 ? `Send invoice for ${kes(total)}` : 'Send invoice'}
                    </Button>
                </div>
            </form>
        </div>
    )
}
