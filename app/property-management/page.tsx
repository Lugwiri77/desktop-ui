'use client'

/**
 * Property management overview: occupancy across your properties, and rent billed,
 * collected and overdue. Real-estate businesses only.
 *
 * Fixed here:
 *   - Rent collected, pending and overdue were always 0 (left as TODOs). They now come
 *     from your rent invoices.
 *   - Every link (properties, tenants, utilities, property pages, transactions) went to
 *     pages that don't exist. They now go to the real property, unit and tenant screens.
 *   - A property whose figures failed to load showed as fully vacant.
 */

import { useQuery } from '@tanstack/react-query'
import { BuildingOffice2Icon } from '@heroicons/react/24/outline'
import { formatCurrency } from '@/lib/formatting-utils'
import { graphql } from '@/lib/graphql'
import { getInvoicesByIssuer, InvoiceStatus } from '@/lib/payments-api'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LinkCard, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { isLate, message } from '../payments/payments-ui'

type Property = { id: string; propertyName: string; propertyType: string; city?: string; county?: string; totalUnits: number }
type Stats = { totalUnits: number; actualUnits: number; occupiedUnits: number; availableUnits: number; activeTenants: number }
type Row = Property & { stats: Stats | null }

const kes = (n: number) => formatCurrency(String(n), 'KES')

async function loadProperties(): Promise<Row[]> {
    const { getMyProperties } = await graphql<{ getMyProperties: Property[] }>(`query MyProperties { getMyProperties { id propertyName propertyType city county totalUnits } }`)
    return Promise.all(
        (getMyProperties ?? []).map(async (p) => {
            try {
                const { getPropertyStatistics } = await graphql<{ getPropertyStatistics: Stats }>(
                    `query PropertyStats($propertyId: String!) { getPropertyStatistics(propertyId: $propertyId) { totalUnits actualUnits occupiedUnits availableUnits activeTenants } }`,
                    { propertyId: p.id },
                )
                return { ...p, stats: getPropertyStatistics }
            } catch {
                return { ...p, stats: null }
            }
        }),
    )
}

export default function PropertyManagementPage() {
    return (
        <DesktopPage allow={(u) => !!u.realEstateBusinessSubcategory} elsewhere="/payments">
            {() => <Overview />}
        </DesktopPage>
    )
}

function Overview() {
    const properties = useQuery({ queryKey: ['properties', 'overview'], queryFn: loadProperties })
    const invoices = useQuery({ queryKey: ['invoices'], queryFn: () => getInvoicesByIssuer() })

    const rows = properties.data ?? []
    const counted = rows.filter((r) => r.stats)
    const units = counted.reduce((n, r) => n + (r.stats!.actualUnits || r.stats!.totalUnits), 0)
    const occupied = counted.reduce((n, r) => n + r.stats!.occupiedUnits, 0)

    const rent = (invoices.data ?? []).filter((i) => i.invoiceType === 'rent' && i.status !== InvoiceStatus.Cancelled && i.status !== InvoiceStatus.Refunded)
    const sum = (list: typeof rent, f: (i: (typeof rent)[number]) => string) => list.reduce((n, i) => n + (Number(f(i)) || 0), 0)
    const late = rent.filter(isLate)

    return (
        <div className="space-y-6">
            <PageHeader
                title="Property management"
                description="Occupancy and rent across your properties."
                actions={
                    <Button className="btn-primary" href="/property-management/rent-automation">
                        Rent billing
                    </Button>
                }
            />

            {properties.error && <Notice tone="error">{message(properties.error, 'Couldn’t load your properties.')}</Notice>}
            {invoices.error && <Notice tone="error">{message(invoices.error, 'Couldn’t load your rent invoices.')}</Notice>}

            <StatGrid
                loading={properties.isLoading || invoices.isLoading}
                items={[
                    { label: 'Occupied', value: units ? `${Math.round((occupied / units) * 100)}%` : '—', hint: `${occupied} of ${units} units` },
                    { label: 'Rent billed', value: kes(sum(rent, (i) => i.totalAmountKes)), hint: `${rent.length} invoices` },
                    { label: 'Collected', value: kes(sum(rent, (i) => i.paidAmountKes)), tone: 'success' },
                    { label: 'Overdue', value: kes(sum(late, (i) => i.balanceKes)), hint: `${late.length} tenants behind`, tone: late.length ? 'danger' : undefined },
                ]}
            />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <LinkCard href="/dashboard/real-estate/properties" title="Properties" text="Buildings, their details and parking." />
                <LinkCard href="/dashboard/real-estate/units" title="Units" text="Every unit, its rent and who’s in it." />
                <LinkCard href="/dashboard/real-estate/tenants" title="Tenants" text="Tenants, leases and move-outs." />
                <LinkCard href="/payments/arrears" title="Arrears" text="Rent past due, oldest first." />
            </div>

            <Panel title="Your properties">
                {properties.isLoading ? (
                    <LoadingRows />
                ) : !rows.length ? (
                    !properties.error && (
                        <EmptyState
                            icon={BuildingOffice2Icon}
                            title="No properties yet"
                            text="Add a property, then its units and tenants."
                            action={
                                <Button className="btn-primary" href="/dashboard/real-estate/properties">
                                    Add a property
                                </Button>
                            }
                        />
                    )
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Property</TableHeader>
                                <TableHeader className="text-right">Units</TableHeader>
                                <TableHeader className="text-right">Occupied</TableHeader>
                                <TableHeader className="text-right">Vacant</TableHeader>
                                <TableHeader className="text-right">Tenants</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {rows.map((r) => {
                                const s = r.stats
                                const total = s ? s.actualUnits || s.totalUnits : r.totalUnits
                                return (
                                    <TableRow key={r.id} href="/dashboard/real-estate/properties">
                                        <TableCell>
                                            <p className="font-medium text-ink">{r.propertyName}</p>
                                            <p className="text-xs text-ink-faint">{[r.city, r.county].filter(Boolean).join(', ') || r.propertyType}</p>
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">{total}</TableCell>
                                        {s ? (
                                            <>
                                                <TableCell className="text-right tabular-nums">
                                                    {s.occupiedUnits}
                                                    {total > 0 && <span className="ml-1 text-xs text-ink-faint">({Math.round((s.occupiedUnits / total) * 100)}%)</span>}
                                                </TableCell>
                                                <TableCell className="text-right tabular-nums">{s.availableUnits}</TableCell>
                                                <TableCell className="text-right tabular-nums">{s.activeTenants}</TableCell>
                                            </>
                                        ) : (
                                            <TableCell colSpan={3} className="text-right text-sm text-ink-faint">
                                                Figures didn’t load
                                            </TableCell>
                                        )}
                                    </TableRow>
                                )
                            })}
                        </TableBody>
                    </Table>
                )}
            </Panel>
        </div>
    )
}
