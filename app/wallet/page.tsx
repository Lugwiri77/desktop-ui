'use client'

/**
 * The organisation's Kastaem wallet: balance, daily limit and latest movements.
 *
 * Fixed here: the page asked the server for walletBalance and paymentTransactions, which
 * don't exist, so it never loaded. It now uses getWalletBalance and getWalletTransactions.
 * Buttons to pages that don't exist (transfer, all transactions, contributions) are gone.
 * Freezing, which lived on a second wallet page nothing linked to, is here now, for
 * administrators, with the confirm() and alert() popups replaced.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LockClosedIcon, LockOpenIcon, PlusIcon } from '@heroicons/react/16/solid'
import { WalletIcon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { freezeWallet, getWalletBalance, getWalletTransactions, unfreezeWallet } from '@/lib/payments-api'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertBody, AlertDescription, AlertTitle } from '../components/alert'
import { Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LinkCard, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { isCredit, TX_LABEL, TxStatus } from './wallet-ui'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })

export default function WalletPage() {
    return <DesktopPage>{(user) => <Wallet user={user} />}</DesktopPage>
}

function Wallet({ user }: { user: UserInfo }) {
    // getWalletBalance returns null rather than throwing when it can't load
    const balance = useQuery({ queryKey: ['wallet', 'balance'], queryFn: getWalletBalance })
    const txs = useQuery({ queryKey: ['wallet', 'transactions'], queryFn: () => getWalletTransactions(25) })
    const w = balance.data

    const qc = useQueryClient()
    const admin = isAdministrator(user.userRole)
    const [lock, setLock] = useState<'freeze' | 'unfreeze' | null>(null)
    const [reason, setReason] = useState('')
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
    const toggle = useMutation({
        mutationFn: () => (lock === 'freeze' ? freezeWallet(reason.trim()) : unfreezeWallet()),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['wallet', 'balance'] })
            setNotice({ ok: true, text: lock === 'freeze' ? 'Wallet frozen. Nothing can be paid from it.' : 'Wallet unfrozen.' })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t change the wallet.') }),
        onSettled: () => {
            setLock(null)
            setReason('')
        },
    })

    const school = isEducationInstitution(user.accountType, user.organizationType)
    const landlord = !!user.realEstateBusinessSubcategory

    return (
        <div className="space-y-6">
            <PageHeader
                title="Wallet"
                description={`${user.organizationName ?? 'Your organisation'}’s Kastaem balance.`}
                actions={
                    <>
                        {admin && w && (
                            <Button outline onClick={() => setLock(w.isFrozen ? 'unfreeze' : 'freeze')}>
                                {w.isFrozen ? <LockOpenIcon data-slot="icon" className="size-4" /> : <LockClosedIcon data-slot="icon" className="size-4" />}
                                {w.isFrozen ? 'Unfreeze' : 'Freeze'}
                            </Button>
                        )}
                        <Button className="btn-primary" href="/wallet/topup">
                            <PlusIcon data-slot="icon" className="size-4" />
                            Add money
                        </Button>
                    </>
                }
            />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            {!balance.isLoading && !w && <Notice tone="error">Couldn’t load the wallet. Check your connection and try again.</Notice>}
            {w?.isFrozen && (
                <Notice tone="attention">
                    This wallet is frozen{w.frozenReason ? `: ${w.frozenReason}` : ''}. Nothing can be paid from it until it’s unfrozen.
                </Notice>
            )}

            <StatGrid
                loading={balance.isLoading}
                items={[
                    { label: 'Available', value: formatCurrency(w?.availableBalanceKes ?? '0', 'KES'), hint: 'Ready to spend' },
                    { label: 'On the way', value: formatCurrency(w?.pendingBalanceKes ?? '0', 'KES'), hint: 'Waiting for M-Pesa or the bank' },
                    { label: 'Balance', value: formatCurrency(w?.balanceKes ?? '0', 'KES'), hint: 'Including money on hold' },
                    {
                        label: 'Spent today',
                        value: formatCurrency(w?.dailySpentKes ?? '0', 'KES'),
                        hint: w ? `Limit ${formatCurrency(w.dailySpendLimitKes, 'KES')} a day` : undefined,
                    },
                ]}
            />

            {(school || landlord) && (
                <div className="grid gap-4 sm:grid-cols-2">
                    {school && (
                        <>
                            <LinkCard href="/school-fees" title="School fees" text="Fees set for each term and what’s been collected." />
                            <LinkCard href="/payments/arrears" title="Arrears" text="Invoices past their due date." />
                        </>
                    )}
                    {landlord && (
                        <>
                            <LinkCard href="/property-management/rent-automation" title="Rent billing" text="Monthly rent invoices that go out by themselves." />
                            <LinkCard href="/payments/arrears" title="Rent arrears" text="Tenants with rent past due." />
                        </>
                    )}
                </div>
            )}

            <Panel title="Latest movements">
                {txs.error ? (
                    <Notice tone="error">{message(txs.error, 'Couldn’t load the movements.')}</Notice>
                ) : txs.isLoading ? (
                    <LoadingRows />
                ) : !txs.data?.length ? (
                    <EmptyState icon={WalletIcon} title="Nothing yet" text="Money in and out of the wallet appears here." />
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>What</TableHeader>
                                <TableHeader>When</TableHeader>
                                <TableHeader>Status</TableHeader>
                                <TableHeader className="text-right">Amount</TableHeader>
                                <TableHeader className="text-right">Balance after</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {txs.data.map((t) => {
                                const credit = isCredit(t.transactionType)
                                return (
                                    <TableRow key={t.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">{TX_LABEL[t.transactionType] ?? t.transactionType}</p>
                                            <p className="max-w-xs truncate text-xs text-ink-faint">{t.description || t.transactionReference}</p>
                                        </TableCell>
                                        <TableCell className="text-ink-muted">{when(t.createdAt)}</TableCell>
                                        <TableCell>
                                            <TxStatus status={t.status} />
                                        </TableCell>
                                        <TableCell className={`text-right font-semibold tabular-nums ${credit ? 'text-success' : 'text-ink'}`}>
                                            {credit ? '+' : '−'}
                                            {formatCurrency(t.amountKes, 'KES')}
                                            {Number(t.feeKes) > 0 && <span className="block text-xs font-normal text-ink-faint">fee {formatCurrency(t.feeKes, 'KES')}</span>}
                                        </TableCell>
                                        <TableCell className="text-right text-ink-muted tabular-nums">{t.status === 'completed' ? formatCurrency(t.balanceAfterKes, 'KES') : '—'}</TableCell>
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            <Alert open={!!lock} onClose={() => setLock(null)}>
                <AlertTitle>{lock === 'freeze' ? 'Freeze the wallet?' : 'Unfreeze the wallet?'}</AlertTitle>
                <AlertDescription>
                    {lock === 'freeze'
                        ? 'Nothing can be paid or withdrawn from it until it’s unfrozen. Money can still come in. Use this if you think someone has got into the account.'
                        : 'Payments and withdrawals from it work again.'}
                </AlertDescription>
                {lock === 'freeze' && (
                    <AlertBody>
                        <Field>
                            <Label>Why</Label>
                            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. A staff phone was lost" autoFocus />
                        </Field>
                    </AlertBody>
                )}
                <AlertActions>
                    <Button plain onClick={() => setLock(null)}>
                        Cancel
                    </Button>
                    <Button
                        color={lock === 'freeze' ? 'red' : undefined}
                        className={lock === 'freeze' ? undefined : 'btn-primary'}
                        disabled={toggle.isPending || (lock === 'freeze' && !reason.trim())}
                        onClick={() => toggle.mutate()}
                    >
                        {toggle.isPending ? 'Saving…' : lock === 'freeze' ? 'Freeze' : 'Unfreeze'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}
