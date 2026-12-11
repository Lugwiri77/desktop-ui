'use client'

/**
 * One payment account: its details, the invoices paid into it, renaming, making it the
 * default, switching it off, and removing it.
 *
 * Fixed here: it loaded through queries the server doesn't have, so it never opened; the
 * links to "all transactions" and "all invoices" for the account led nowhere; deleting
 * asked through confirm(), which the desktop window may not show.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useState, Suspense } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PencilIcon, TrashIcon } from '@heroicons/react/16/solid'
import { BanknotesIcon } from '@heroicons/react/24/outline'
import { deletePaymentAccount, getInvoicesByIssuer, getPaymentAccount, PaymentAccountStatus, updatePaymentAccount, type PaymentAccount } from '@/lib/payments-api'
import { isAdministrator } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../../components/alert'
import { BackButton } from '../../../components/back-button'
import { Button } from '../../../components/button'
import { Checkbox, CheckboxField } from '../../../components/checkbox'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../../components/fieldset'
import { Input } from '../../../components/input'
import { Textarea } from '../../../components/textarea'
import { DesktopPage } from '../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../../components/kastaem-kit'
import { InvoiceTable } from '../../invoice-table'
import { day, message } from '../../payments-ui'
import { AccountBadges, accountDetail } from '../account-ui'

function PaymentAccountPageBody() {
    return <DesktopPage allow={(u) => isAdministrator(u.userRole)}>{() => <Account />}</DesktopPage>
}

function Account() {
    const id = useIdParam()
    const router = useRouter()
    const qc = useQueryClient()
    const [editing, setEditing] = useState(false)
    const [removing, setRemoving] = useState(false)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    const account = useQuery({ queryKey: ['payment-account', id], queryFn: () => getPaymentAccount(id) })
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => getInvoicesByIssuer() })
    const paidHere = (invoices.data ?? []).filter((i) => i.paymentAccountId === id)

    const refresh = () => {
        qc.invalidateQueries({ queryKey: ['payment-account', id] })
        qc.invalidateQueries({ queryKey: ['payment-accounts'] })
    }
    const toggle = useMutation({
        mutationFn: (status: PaymentAccountStatus) => updatePaymentAccount({ accountId: id, status }),
        onSuccess: (_, status) => {
            refresh()
            setNotice({ ok: true, text: status === PaymentAccountStatus.Active ? 'Switched back on.' : 'Switched off. New invoices can’t be paid into it.' })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t change the account.') }),
    })
    const remove = useMutation({
        mutationFn: async () => {
            const r = await deletePaymentAccount(id)
            if (!r.success) throw new Error(r.message)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['payment-accounts'] })
            router.push('/payments/accounts')
        },
        onError: (e) => {
            setRemoving(false)
            setNotice({ ok: false, text: message(e, 'Couldn’t remove the account.') })
        },
    })

    if (account.isLoading)
        return (
            <Panel>
                <LoadingRows rows={4} />
            </Panel>
        )
    const a = account.data
    if (account.error || !a)
        return (
            <div className="space-y-6">
                <BackButton href="/payments/accounts">Where you’re paid</BackButton>
                <Panel>
                    <EmptyState icon={BanknotesIcon} title="This account isn’t available" text={message(account.error, 'It may have been removed.')} />
                </Panel>
            </div>
        )

    const on = a.status === PaymentAccountStatus.Active
    const rows: [string, string | undefined][] =
        a.paymentMethodType === 'mpesa'
            ? [
                  [a.mpesaPaybill ? 'Paybill' : 'Till', a.mpesaPaybill ?? 'On file'],
                  ['Account number to quote', a.mpesaAccountName],
              ]
            : [
                  ['Bank', a.bankName],
                  ['Branch', a.bankBranch],
                  ['Account number', a.bankAccountNumber ? `••••${a.bankAccountNumber.slice(-4)}` : undefined],
                  ['Name on the account', a.accountHolderName],
              ]

    return (
        <div className="space-y-6">
            <BackButton href="/payments/accounts">Where you’re paid</BackButton>
            <PageHeader
                title={a.accountName}
                description={accountDetail(a)}
                actions={
                    <>
                        <Button outline onClick={() => setEditing(true)}>
                            <PencilIcon data-slot="icon" className="size-4" />
                            Edit
                        </Button>
                        <Button outline disabled={toggle.isPending} onClick={() => toggle.mutate(on ? PaymentAccountStatus.Inactive : PaymentAccountStatus.Active)}>
                            {on ? 'Switch off' : 'Switch on'}
                        </Button>
                        <Button plain onClick={() => setRemoving(true)}>
                            <TrashIcon data-slot="icon" className="size-4" />
                            Remove
                        </Button>
                    </>
                }
            />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}
            {!a.isVerified && on && <Notice tone="attention">Kastaem hasn’t verified this account yet. Payments go through once it has.</Notice>}

            <div className="grid gap-6 lg:grid-cols-3">
                <Panel title="Details">
                    <AccountBadges account={a} />
                    <dl className="mt-4 space-y-2 text-sm">
                        {[...rows, ['Added', day(a.createdAt)], ...(a.verifiedAt ? [['Verified', day(a.verifiedAt)] as [string, string]] : [])]
                            .filter(([, v]) => v)
                            .map(([k, v]) => (
                                <div key={k} className="flex justify-between gap-4">
                                    <dt className="text-ink-faint">{k}</dt>
                                    <dd className="text-right text-ink">{v}</dd>
                                </div>
                            ))}
                    </dl>
                    {a.notes && <p className="mt-4 border-t border-line-soft pt-4 text-sm text-ink-muted">{a.notes}</p>}
                </Panel>
                <Panel title="Invoices paid here" className="lg:col-span-2">
                    {invoices.isLoading ? <LoadingRows rows={3} /> : paidHere.length ? <InvoiceTable invoices={paidHere} /> : <p className="text-sm text-ink-muted">No invoices name this account yet.</p>}
                </Panel>
            </div>

            {editing && (
                <EditDialog
                    account={a}
                    onClose={() => setEditing(false)}
                    onSaved={() => {
                        setEditing(false)
                        refresh()
                        setNotice({ ok: true, text: 'Saved.' })
                    }}
                />
            )}

            <Alert open={removing} onClose={() => setRemoving(false)}>
                <AlertTitle>Remove {a.accountName}?</AlertTitle>
                <AlertDescription>New invoices can’t be paid into it. Invoices and payments already made stay on record. To use it again you’d add it afresh, and Kastaem would check it again.</AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setRemoving(false)}>
                        Cancel
                    </Button>
                    <Button color="red" disabled={remove.isPending} onClick={() => remove.mutate()}>
                        {remove.isPending ? 'Removing…' : 'Remove'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}

function EditDialog({ account, onClose, onSaved }: { account: PaymentAccount; onClose: () => void; onSaved: () => void }) {
    const [name, setName] = useState(account.accountName)
    const [isDefault, setIsDefault] = useState(account.isDefault)
    const [notes, setNotes] = useState(account.notes ?? '')
    const save = useMutation({
        mutationFn: () => {
            if (!name.trim()) throw new Error('The account needs a name.')
            return updatePaymentAccount({ accountId: account.id, accountName: name.trim(), isDefault, notes: notes.trim() })
        },
        onSuccess: onSaved,
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Edit {account.accountName}</DialogTitle>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t save.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field>
                        <Label>Name</Label>
                        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
                    </Field>
                    <Field>
                        <Label>Note</Label>
                        <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                    </Field>
                    <CheckboxField>
                        <Checkbox checked={isDefault} onChange={setIsDefault} />
                        <Label>The default account</Label>
                        <Description>New invoices are paid here unless another is picked.</Description>
                    </CheckboxField>
                </FieldGroup>
                <p className="mt-4 text-sm text-ink-muted">To change the number itself, remove this account and add the new one.</p>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function PaymentAccountPage() {
    return (
        <Suspense>
            <PaymentAccountPageBody />
        </Suspense>
    )
}
