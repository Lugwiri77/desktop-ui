'use client'

/**
 * Add a paybill, till or bank account. Administrators only.
 *
 * Fixed here: it went through a mutation built for a different input shape, so nothing
 * could be added. Cards are no longer offered: the server refuses card numbers here, and
 * they're added through the payment provider's own secure form.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { createPaymentAccount, PaymentMethodType, type NewPaymentAccount } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { Checkbox, CheckboxField } from '../../../components/checkbox'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Textarea } from '../../../components/textarea'
import { DesktopPage } from '../../../components/desktop-page'
import { Notice, PageHeader, Panel, Tabs } from '../../../components/kastaem-kit'
import { message } from '../../payments-ui'

type Kind = 'paybill' | 'till' | 'bank'

export default function CreatePaymentAccountPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)} elsewhere="/payments">
            {() => <CreateAccount />}
        </DesktopPage>
    )
}

function CreateAccount() {
    const router = useRouter()
    const qc = useQueryClient()
    const [kind, setKind] = useState<Kind>('paybill')
    const [f, setF] = useState({ accountName: '', number: '', reference: '', bankName: '', bankAccountNumber: '', bankBranch: '', bankSwiftCode: '', accountHolderName: '', notes: '', isDefault: false })
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const text = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!f.accountName.trim()) return setError('Give the account a name you’ll recognise.')
        const input: NewPaymentAccount = {
            accountName: f.accountName.trim(),
            paymentMethodType: kind === 'bank' ? PaymentMethodType.BankAccount : PaymentMethodType.Mpesa,
            isDefault: f.isDefault,
            notes: f.notes.trim() || undefined,
        }
        if (kind === 'bank') {
            if (!f.bankName.trim() || !f.bankAccountNumber.trim()) return setError('Enter the bank and the account number.')
            Object.assign(input, {
                bankName: f.bankName.trim(),
                bankAccountNumber: f.bankAccountNumber.replace(/\s/g, ''),
                bankBranch: f.bankBranch.trim() || undefined,
                bankSwiftCode: f.bankSwiftCode.trim() || undefined,
                accountHolderName: f.accountHolderName.trim() || undefined,
            })
        } else {
            const n = f.number.replace(/\s/g, '')
            if (!/^\d{5,7}$/.test(n)) return setError(`A ${kind} number is 5 to 7 digits.`)
            if (kind === 'paybill') Object.assign(input, { mpesaPaybill: n, mpesaAccountName: f.reference.trim() || undefined })
            else input.mpesaShortcode = n
        }

        setSaving(true)
        try {
            const account = await createPaymentAccount(input)
            qc.invalidateQueries({ queryKey: ['payment-accounts'] })
            router.push(`/payments/accounts/view?id=${account.id}`)
        } catch (err) {
            setError(message(err, 'Couldn’t add the account. Try again.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="max-w-2xl space-y-6">
            <BackButton href="/payments/accounts">Where you’re paid</BackButton>
            <PageHeader title="Add an account" description="Kastaem checks new accounts before money is paid into them." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <Tabs
                value={kind}
                onChange={setKind}
                tabs={[
                    { id: 'paybill', label: 'M-Pesa paybill' },
                    { id: 'till', label: 'M-Pesa till' },
                    { id: 'bank', label: 'Bank account' },
                ]}
            />

            <form onSubmit={submit} className="space-y-6">
                <Panel>
                    <FieldGroup>
                        <Field>
                            <Label>Name</Label>
                            <Input value={f.accountName} onChange={text('accountName')} placeholder={kind === 'bank' ? 'e.g. Main operating account' : 'e.g. School fees paybill'} maxLength={200} />
                        </Field>

                        {kind === 'bank' ? (
                            <>
                                <div className="grid gap-6 sm:grid-cols-2">
                                    <Field>
                                        <Label>Bank</Label>
                                        <Input value={f.bankName} onChange={text('bankName')} placeholder="e.g. Equity Bank" />
                                    </Field>
                                    <Field>
                                        <Label>Branch (optional)</Label>
                                        <Input value={f.bankBranch} onChange={text('bankBranch')} />
                                    </Field>
                                </div>
                                <Field>
                                    <Label>Account number</Label>
                                    <Input value={f.bankAccountNumber} onChange={text('bankAccountNumber')} inputMode="numeric" autoComplete="off" />
                                    <Description>Stored encrypted. Only the last four digits are shown afterwards.</Description>
                                </Field>
                                <div className="grid gap-6 sm:grid-cols-2">
                                    <Field>
                                        <Label>Name on the account (optional)</Label>
                                        <Input value={f.accountHolderName} onChange={text('accountHolderName')} />
                                    </Field>
                                    <Field>
                                        <Label>SWIFT code (optional)</Label>
                                        <Input value={f.bankSwiftCode} onChange={text('bankSwiftCode')} placeholder="For payments from abroad" />
                                    </Field>
                                </div>
                            </>
                        ) : (
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>{kind === 'paybill' ? 'Paybill number' : 'Till number'}</Label>
                                    <Input value={f.number} onChange={text('number')} inputMode="numeric" placeholder={kind === 'paybill' ? 'e.g. 400200' : 'e.g. 5123456'} />
                                </Field>
                                {kind === 'paybill' && (
                                    <Field>
                                        <Label>Account number to quote (optional)</Label>
                                        <Input value={f.reference} onChange={text('reference')} />
                                        <Description>What payers type in “Account no.”, if it’s always the same.</Description>
                                    </Field>
                                )}
                            </div>
                        )}

                        <Field>
                            <Label>Note (optional)</Label>
                            <Textarea rows={2} value={f.notes} onChange={text('notes')} />
                        </Field>
                        <CheckboxField>
                            <Checkbox checked={f.isDefault} onChange={(v) => setF((x) => ({ ...x, isDefault: v }))} />
                            <Label>Make this the default</Label>
                            <Description>New invoices are paid here unless you pick another.</Description>
                        </CheckboxField>
                    </FieldGroup>
                </Panel>
                <div className="flex justify-end gap-3">
                    <Button plain href="/payments/accounts">
                        Cancel
                    </Button>
                    <Button type="submit" className="btn-primary" disabled={saving}>
                        {saving ? 'Adding…' : 'Add account'}
                    </Button>
                </div>
            </form>
        </div>
    )
}
