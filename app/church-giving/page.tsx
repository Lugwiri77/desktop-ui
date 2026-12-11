'use client'

/**
 * Giving: what members gave, by fund and by day, and the gifts themselves.
 *
 * Every figure is money that arrived in the organisation's wallet: members give from
 * theirs in the Kastaem app. An anonymous gift counts in every total but never shows who
 * gave it. (This page used to be a "coming soon" placeholder.)
 */

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HeartIcon } from '@heroicons/react/24/outline'
import { formatKes, getGifts, getGivingFunds, getGivingSummary, GivingSummary, setUpGiving } from '@/lib/church-giving-api'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Select } from '../components/select'
import { message } from '../payments/payments-ui'
import { canManageGiving, giftTime, Period, periodRange, PERIODS } from './giving-ui'

const PAGE = 50

export default function GivingPage() {
    return (
        <DesktopPage allow={canManageGiving} elsewhere="/payments">
            {() => <Giving />}
        </DesktopPage>
    )
}

function Giving() {
    const qc = useQueryClient()
    const { data: funds, isLoading: fundsLoading, error: fundsError } = useQuery({ queryKey: ['givingFunds'], queryFn: getGivingFunds })
    const setUp = useMutation({
        mutationFn: setUpGiving,
        onSuccess: (f) => qc.setQueryData(['givingFunds'], f),
    })

    if (fundsLoading) return <LoadingRows />

    return (
        <div className="space-y-6">
            <PageHeader
                title="Giving"
                description="Tithes, offerings and other gifts members give from the Kastaem app, straight into your wallet."
                actions={funds && funds.length > 0 ? <Button outline href="/church-giving/funds">Funds and QR code</Button> : undefined}
            />

            {fundsError && <Notice tone="error">{message(fundsError, 'Couldn’t load giving.')}</Notice>}

            {funds && funds.length === 0 ? (
                <div className="card">
                    <EmptyState
                        icon={HeartIcon}
                        title="Start taking gifts"
                        text="Members choose a fund when they give: for a church, Tithe, Offering, Thanksgiving and Building fund to start with. You can rename them, add your own or switch any off afterwards."
                        action={
                            <Button className="btn-primary" disabled={setUp.isPending} onClick={() => setUp.mutate()}>
                                {setUp.isPending ? 'Setting up…' : 'Set up giving'}
                            </Button>
                        }
                    />
                    {setUp.error && <Notice tone="error" className="m-4">{message(setUp.error, 'Couldn’t set up giving.')}</Notice>}
                </div>
            ) : (
                funds && <Overview funds={funds.map((f) => ({ id: f.id, name: f.name }))} />
            )}
        </div>
    )
}

function Overview({ funds }: { funds: { id: string; name: string }[] }) {
    const [period, setPeriod] = useState<Period>('month')
    const [fundId, setFundId] = useState('')
    const [page, setPage] = useState(0)
    const { from, to } = periodRange(period)

    const { data: summary, isLoading, error } = useQuery({
        queryKey: ['givingSummary', from, to],
        queryFn: () => getGivingSummary(from, to),
        refetchInterval: 60_000,
    })
    const { data: gifts, isLoading: giftsLoading } = useQuery({
        queryKey: ['gifts', from, to, fundId, page],
        queryFn: () => getGifts(from, to, { fundId, limit: PAGE, offset: page * PAGE }),
        refetchInterval: 60_000,
    })

    const changePeriod = (p: Period) => {
        setPeriod(p)
        setPage(0)
    }

    return (
        <div className="space-y-6">
            <Tabs<Period> value={period} onChange={changePeriod} tabs={PERIODS} />

            {error && <Notice tone="error">{message(error, 'Couldn’t load the totals.')}</Notice>}

            <StatGrid
                loading={isLoading}
                items={[
                    { label: 'Given', value: formatKes(summary?.totalKes), tone: 'success' },
                    { label: 'Gifts', value: summary?.giftCount ?? 0 },
                    { label: 'Givers', value: summary?.giverCount ?? 0, hint: 'Anonymous givers included' },
                    { label: 'Given anonymously', value: formatKes(summary?.anonymousKes) },
                ]}
            />

            {summary && summary.giftCount > 0 && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Panel title="By fund">
                        <ByFund summary={summary} />
                    </Panel>
                    <Panel title={period === 'year' ? 'Month by month' : 'Day by day'}>
                        <Trend summary={summary} from={from} to={to} byMonth={period === 'year'} />
                    </Panel>
                </div>
            )}

            <Panel
                title="Gifts"
                actions={
                    <Select
                        aria-label="Fund"
                        value={fundId}
                        onChange={(e) => {
                            setFundId(e.target.value)
                            setPage(0)
                        }}
                    >
                        <option value="">All funds</option>
                        {funds.map((f) => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                        ))}
                    </Select>
                }
            >
                {giftsLoading ? (
                    <LoadingRows />
                ) : !gifts || gifts.items.length === 0 ? (
                    <EmptyState icon={HeartIcon} title="No gifts in this period" />
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                                    <th className="py-2 pr-4 font-semibold">When</th>
                                    <th className="py-2 pr-4 font-semibold">Fund</th>
                                    <th className="py-2 pr-4 font-semibold">From</th>
                                    <th className="py-2 pr-4 font-semibold">Note</th>
                                    <th className="py-2 text-right font-semibold">Amount</th>
                                </tr>
                                </thead>
                                <tbody className="divide-y divide-line-soft">
                                {gifts.items.map((g) => (
                                    <tr key={g.id}>
                                        <td className="whitespace-nowrap py-2.5 pr-4 text-ink-muted">{giftTime(g.givenAt)}</td>
                                        <td className="py-2.5 pr-4 text-ink">{g.fundName}</td>
                                        <td className="py-2.5 pr-4">
                                            {g.giverId ? (
                                                <Link
                                                    href={`/church-giving/statement?giver=${g.giverId}&year=${new Date(g.givenAt).getFullYear()}`}
                                                    className="font-medium text-primary hover:underline"
                                                >
                                                    {g.giverName}
                                                </Link>
                                            ) : (
                                                <span className="italic text-ink-faint">Anonymous</span>
                                            )}
                                        </td>
                                        <td className="max-w-xs truncate py-2.5 pr-4 text-ink-muted">{g.note}</td>
                                        <td className="whitespace-nowrap py-2.5 text-right font-medium tabular-nums text-ink">{formatKes(g.amountKes)}</td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>
                        {gifts.total > PAGE && (
                            <div className="mt-4 flex items-center justify-between text-sm text-ink-muted">
                                <span>
                                    {page * PAGE + 1}–{Math.min((page + 1) * PAGE, gifts.total)} of {gifts.total}
                                </span>
                                <span className="flex gap-2">
                                    <Button outline disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                                    <Button outline disabled={(page + 1) * PAGE >= gifts.total} onClick={() => setPage((p) => p + 1)}>Next</Button>
                                </span>
                            </div>
                        )}
                    </>
                )}
            </Panel>
        </div>
    )
}

function ByFund({ summary }: { summary: GivingSummary }) {
    const total = Number(summary.totalKes) || 1
    return (
        <ul className="space-y-3">
            {summary.byFund.map((f) => {
                const share = (Number(f.totalKes) / total) * 100
                return (
                    <li key={f.fundId}>
                        <div className="flex items-baseline justify-between gap-4 text-sm">
                            <span className="font-medium text-ink">{f.name}</span>
                            <span className="tabular-nums text-ink">
                                {formatKes(f.totalKes)} <span className="text-ink-faint">· {Math.round(share)}%</span>
                            </span>
                        </div>
                        <div className="mt-1.5 h-2 rounded-full bg-canvas">
                            <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(share, 1)}%` }} />
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}

/** Bars for every day (or month) in the range, empty ones included, so gaps show. */
function Trend({ summary, from, to, byMonth }: { summary: GivingSummary; from: string; to: string; byMonth: boolean }) {
    const totals = new Map<string, number>()
    for (const d of summary.byDay) {
        const key = byMonth ? d.date.slice(0, 7) : d.date
        totals.set(key, (totals.get(key) ?? 0) + Number(d.totalKes))
    }
    const buckets: { key: string; label: string }[] = []
    const cursor = new Date(`${from}T00:00:00`)
    const end = new Date(`${to}T00:00:00`)
    while (cursor <= end) {
        const y = cursor.getFullYear()
        const m = String(cursor.getMonth() + 1).padStart(2, '0')
        const d = String(cursor.getDate()).padStart(2, '0')
        if (byMonth) {
            buckets.push({ key: `${y}-${m}`, label: cursor.toLocaleDateString('en-GB', { month: 'short' }) })
            cursor.setMonth(cursor.getMonth() + 1, 1)
        } else {
            buckets.push({ key: `${y}-${m}-${d}`, label: cursor.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) })
            cursor.setDate(cursor.getDate() + 1)
        }
    }
    const max = Math.max(...buckets.map((b) => totals.get(b.key) ?? 0), 1)

    return (
        <div className="flex h-40 items-end gap-1">
            {buckets.map((b) => {
                const value = totals.get(b.key) ?? 0
                return (
                    <div key={b.key} className="group flex h-full flex-1 flex-col justify-end" title={`${b.label}: ${formatKes(value)}`}>
                        <div
                            className={`rounded-t ${value ? 'bg-primary group-hover:bg-primary-hover' : 'bg-line-soft'}`}
                            style={{ height: `${value ? Math.max((value / max) * 100, 3) : 2}%` }}
                        />
                    </div>
                )
            })}
        </div>
    )
}
