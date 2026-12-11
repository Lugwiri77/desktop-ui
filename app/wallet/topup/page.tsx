'use client'

/**
 * Add money to the wallet by M-Pesa.
 *
 * Fixed here:
 *   - It read the server's reply for a `balance` field the reply doesn't have, so the
 *     request was rejected before any M-Pesa prompt went out.
 *   - Card and bank were offered, but the server sends those to placeholder addresses
 *     ("yourapp.com", a dummy phone number), so they can't complete. M-Pesa only for now.
 *   - Phone numbers had to be typed as 2547…; 07… and +254… now work too.
 *   - Instead of jumping back after three seconds, it waits for M-Pesa to confirm and
 *     says whether the money arrived.
 */

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon, DevicePhoneMobileIcon, XCircleIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { getWalletTransaction, topUpWalletByMpesa } from '@/lib/payments-api'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, Notice, PageHeader, Panel } from '../../components/kastaem-kit'

const QUICK = [1000, 5000, 10000, 50000]
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

/** 0712…, 712…, +254712…, 254712… → 254712…; null if it isn't a Kenyan mobile number. */
function mpesaNumber(raw: string): string | null {
    const d = raw.replace(/[\s()-]/g, '').replace(/^\+/, '')
    const local = d.startsWith('254') ? d.slice(3) : d.startsWith('0') ? d.slice(1) : d
    return /^[17]\d{8}$/.test(local) ? `254${local}` : null
}

export default function TopUpPage() {
    return <DesktopPage>{() => <TopUp />}</DesktopPage>
}

function TopUp() {
    const qc = useQueryClient()
    const [amount, setAmount] = useState('')
    const [phone, setPhone] = useState('')
    const [error, setError] = useState('')
    const [sending, setSending] = useState(false)
    const [sent, setSent] = useState<{ id: string; amount: string; phone: string } | null>(null)

    // Follow the deposit until M-Pesa answers, for up to three minutes
    const status = useQuery({
        queryKey: ['wallet', 'topup', sent?.id],
        queryFn: () => getWalletTransaction(sent!.id),
        enabled: !!sent,
        refetchInterval: (q) => {
            const s = q.state.data?.status
            const waiting = !s || s === 'pending' || s === 'processing'
            return waiting && Date.now() - q.state.dataUpdatedAt < 180_000 ? 4000 : false
        },
    })
    const state = status.data?.status
    const landed = state === 'completed'
    const failed = state === 'failed' || state === 'cancelled'
    if (landed || failed) qc.invalidateQueries({ queryKey: ['wallet', 'balance'] })

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        const value = Number(amount)
        if (!(value >= 10)) return setError('Add at least KES 10.')
        if (value > 150000) return setError('M-Pesa takes at most KES 150,000 at a time.')
        const number = mpesaNumber(phone)
        if (!number) return setError('Enter a Safaricom number, like 0712 345 678.')

        setSending(true)
        try {
            const r = await topUpWalletByMpesa(String(value), number)
            if (!r.success || !r.transactionId) return setError(r.message || 'M-Pesa didn’t accept the request.')
            setSent({ id: r.transactionId, amount: String(value), phone: number })
        } catch (err) {
            setError(message(err, 'Couldn’t reach M-Pesa. Try again.'))
        } finally {
            setSending(false)
        }
    }

    if (sent)
        return (
            <div className="max-w-xl space-y-6">
                <BackButton href="/wallet">Wallet</BackButton>
                <Panel>
                    {landed ? (
                        <EmptyState
                            icon={CheckCircleIcon}
                            title={`${formatCurrency(sent.amount, 'KES')} added`}
                            text="It’s in the wallet and ready to use."
                            action={
                                <Button className="btn-primary" href="/wallet">
                                    Back to the wallet
                                </Button>
                            }
                        />
                    ) : failed ? (
                        <EmptyState
                            icon={XCircleIcon}
                            title="The payment didn’t go through"
                            text="Nothing was taken. The prompt may have been cancelled or timed out."
                            action={
                                <Button className="btn-primary" onClick={() => setSent(null)}>
                                    Try again
                                </Button>
                            }
                        />
                    ) : (
                        <EmptyState
                            icon={DevicePhoneMobileIcon}
                            title="Check the phone"
                            text={`An M-Pesa prompt for ${formatCurrency(sent.amount, 'KES')} went to the number ending ${sent.phone.slice(-3)}. Enter the M-Pesa PIN to finish.`}
                            action={
                                <Button outline href="/wallet">
                                    I’ll check later
                                </Button>
                            }
                        />
                    )}
                    {!landed && !failed && status.fetchStatus === 'idle' && status.data && (
                        <p className="mt-4 text-center text-sm text-ink-muted">Still waiting for M-Pesa. The wallet updates when it confirms.</p>
                    )}
                </Panel>
            </div>
        )

    return (
        <div className="max-w-xl space-y-6">
            <BackButton href="/wallet">Wallet</BackButton>
            <PageHeader title="Add money" description="Pay in by M-Pesa. The phone gets a prompt, and the money lands as soon as the PIN is entered." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}

            <Panel>
                <form onSubmit={submit}>
                    <FieldGroup>
                        <Field>
                            <Label>Amount (KES)</Label>
                            <Input type="number" inputMode="numeric" min="10" max="150000" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5000" />
                            <div className="mt-3 flex flex-wrap gap-2">
                                {QUICK.map((q) => (
                                    <Button key={q} type="button" outline onClick={() => setAmount(String(q))}>
                                        {formatCurrency(String(q), 'KES')}
                                    </Button>
                                ))}
                            </div>
                        </Field>
                        <Field>
                            <Label>M-Pesa number</Label>
                            <Input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" />
                            <Description>The phone that will pay.</Description>
                        </Field>
                    </FieldGroup>
                    <div className="mt-8 flex justify-end gap-3">
                        <Button plain href="/wallet">
                            Cancel
                        </Button>
                        <Button type="submit" className="btn-primary" disabled={sending}>
                            {sending ? 'Sending prompt…' : Number(amount) > 0 ? `Send prompt for ${formatCurrency(amount, 'KES')}` : 'Send prompt'}
                        </Button>
                    </div>
                </form>
            </Panel>
        </div>
    )
}
