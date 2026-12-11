'use client'

/**
 * One member's giving statement for a year: what a member asks for at year end, for their
 * own records. Lists their named gifts only; what they gave anonymously the organisation
 * can't see. Reached from a giver's name on the Giving page.
 */

import { Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PrinterIcon } from '@heroicons/react/16/solid'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { formatKes, getGiverStatement } from '@/lib/church-giving-api'
import type { UserInfo } from '@/lib/roles'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { Select } from '../../components/select'
import { useIdParam } from '../../components/use-id-param'
import { message } from '../../payments/payments-ui'
import { canManageGiving, giftDate } from '../giving-ui'

export default function GiverStatementPage() {
    return (
        <DesktopPage allow={canManageGiving} elsewhere="/payments">
            {(user) => (
                // useSearchParams needs a Suspense boundary in the static export
                <Suspense>
                    <Statement user={user} />
                </Suspense>
            )}
        </DesktopPage>
    )
}

function Statement({ user }: { user: UserInfo }) {
    const giverId = useIdParam('giver')
    const asked = Number(useIdParam('year'))
    const thisYear = new Date().getFullYear()
    const [year, setYear] = useState(asked >= 2000 && asked <= thisYear ? asked : thisYear)

    const { data, isLoading, error } = useQuery({
        queryKey: ['giverStatement', giverId, year],
        queryFn: () => getGiverStatement(giverId, year),
        enabled: !!giverId,
        retry: false,
    })

    return (
        <div className="space-y-6">
            <div className="print:hidden">
                <BackButton href="/church-giving">Giving</BackButton>
            </div>
            <PageHeader
                eyebrow={user.organizationName ?? undefined}
                title={data ? `Giving statement: ${data.giverName}` : 'Giving statement'}
                description={`Gifts given in ${year}.`}
                actions={
                    <div className="flex gap-2 print:hidden">
                        <Select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                            {Array.from({ length: 6 }, (_, i) => thisYear - i).map((y) => (
                                <option key={y} value={y}>{y}</option>
                            ))}
                        </Select>
                        <Button outline disabled={!data} onClick={() => window.print()}>
                            <PrinterIcon data-slot="icon" className="size-4" />
                            Print
                        </Button>
                    </div>
                }
            />

            {!giverId ? (
                <Notice>Open a statement from a giver’s name on the Giving page.</Notice>
            ) : isLoading ? (
                <LoadingRows />
            ) : error ? (
                <div className="card">
                    <EmptyState icon={DocumentTextIcon} title={message(error, 'Couldn’t load the statement.')} />
                </div>
            ) : (
                data && (
                    <Panel>
                        <table className="w-full text-sm">
                            <thead>
                            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                                <th className="py-2 pr-4 font-semibold">Date</th>
                                <th className="py-2 pr-4 font-semibold">Fund</th>
                                <th className="py-2 pr-4 font-semibold">Reference</th>
                                <th className="py-2 text-right font-semibold">Amount</th>
                            </tr>
                            </thead>
                            <tbody className="divide-y divide-line-soft">
                            {data.gifts.map((g) => (
                                <tr key={g.id}>
                                    <td className="whitespace-nowrap py-2.5 pr-4 text-ink-muted">{giftDate(g.givenAt)}</td>
                                    <td className="py-2.5 pr-4 text-ink">{g.fundName}</td>
                                    <td className="py-2.5 pr-4 font-mono text-xs text-ink-faint">{g.reference}</td>
                                    <td className="whitespace-nowrap py-2.5 text-right tabular-nums text-ink">{formatKes(g.amountKes)}</td>
                                </tr>
                            ))}
                            </tbody>
                            <tfoot>
                            <tr className="border-t border-line">
                                <td colSpan={3} className="pt-3 text-sm font-semibold text-ink">Total for {data.year}</td>
                                <td className="pt-3 text-right font-semibold tabular-nums text-ink">{formatKes(data.totalKes)}</td>
                            </tr>
                            </tfoot>
                        </table>
                        <p className="mt-4 text-xs text-ink-faint">Gifts given anonymously aren’t included: the organisation can’t see who gave them.</p>
                    </Panel>
                )
            )}
        </div>
    )
}
