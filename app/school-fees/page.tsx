'use client'

/**
 * School fees: what has been collected for a term, and the fees charged in it.
 *
 * Opens on the term running today (it used to be fixed on Term 1, so from May onwards the
 * figures were for a term already over). The overdue figure is the server's own; it used
 * to be hard-coded to 0.
 *
 * Staff of the institution can look; administrators and staff with the School fees
 * permission (the bursar) add fees, bill the term and work the fee accounts.
 *
 * Billing a term puts each student's fees on their fee account (one running balance,
 * src/education/fees.rs); parents then pay in the Spreang app or by Kastaem's paybill with
 * the account number.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DocumentTextIcon, PlusIcon, ReceiptPercentIcon, TrashIcon } from '@heroicons/react/16/solid'
import { AcademicCapIcon } from '@heroicons/react/24/outline'
import { graphql } from '@/lib/graphql'
import { deleteFeeStructure } from '@/lib/education-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { schoolApi } from '@/lib/school-api'
import { FEES_KEY, FeeAccounts, RefundsToSend } from './accounts'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../components/alert'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Select } from '../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { academicYearOptions, currentPeriod, feeTypeLabel, schoolTypeLabel, termLabel, termsFor } from './terms'

interface FeeStatistics {
    totalExpectedKes: number
    totalCollectedKes: number
    totalPendingKes: number
    totalOverdueKes: number
    studentsWithArrears: number
    studentsFullyPaid: number
}

interface FeeStructure {
    id: string
    feeName: string
    feeType: string
    amountKes: number
    gradeLevel: string | null
    isMandatory: boolean
    isActive: boolean
}

const STATISTICS = `
  query FeeStatistics($institutionId: String!, $academicYear: String!, $term: AcademicTermEnum!) {
    getFeeStatistics(institutionId: $institutionId, academicYear: $academicYear, term: $term) {
      totalExpectedKes totalCollectedKes totalPendingKes totalOverdueKes studentsWithArrears studentsFullyPaid
    }
  }`

const STRUCTURES = `
  query FeeStructures($institutionId: String!, $academicYear: String, $term: AcademicTermEnum) {
    getFeeStructures(institutionId: $institutionId, academicYear: $academicYear, term: $term) {
      id feeName feeType amountKes gradeLevel isMandatory isActive
    }
  }`

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function SchoolFeesPage() {
    return (
        <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>
            {(user) => <SchoolFees user={user} />}
        </DesktopPage>
    )
}

function SchoolFees({ user }: { user: UserInfo }) {
    const qc = useQueryClient()
    const institutionId = user.organizationId ?? ''
    const status = useQuery({ queryKey: [...FEES_KEY, 'status'], queryFn: schoolApi.status, enabled: !!institutionId })
    const admin = isAdministrator(user.userRole) || !!status.data?.permissions.fees
    const [billing, setBilling] = useState(false)
    const [period, setPeriod] = useState(() => currentPeriod(user))
    const [retiring, setRetiring] = useState<FeeStructure | null>(null)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    const vars = { institutionId, ...period }

    const stats = useQuery({
        queryKey: ['fee-statistics', vars],
        queryFn: () => graphql<{ getFeeStatistics: FeeStatistics }>(STATISTICS, vars).then((d) => d.getFeeStatistics),
        enabled: !!institutionId,
    })

    const structures = useQuery({
        queryKey: ['fee-structures', vars],
        queryFn: () => graphql<{ getFeeStructures: FeeStructure[] }>(STRUCTURES, vars).then((d) => d.getFeeStructures),
        enabled: !!institutionId,
    })

    const retire = useMutation({
        mutationFn: (id: string) => deleteFeeStructure(id),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['fee-structures'] })
            setNotice({ ok: true, text: 'Fee retired. Students already charged it keep their invoices.' })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t retire that fee.') }),
        onSettled: () => setRetiring(null),
    })

    const overview = useQuery({
        queryKey: [...FEES_KEY, 'overview', period],
        queryFn: () => schoolApi.overview(period.academicYear, period.term.toLowerCase()),
        enabled: admin,
    })
    const bill = useMutation({
        mutationFn: () => schoolApi.bill(period.academicYear, period.term),
        onSuccess: (r) => {
            qc.invalidateQueries({ queryKey: FEES_KEY })
            qc.invalidateQueries({ queryKey: ['fee-statistics'] })
            setNotice({
                ok: true,
                text: r.charges
                    ? `Billed ${formatCurrency(r.totalKes)} to ${r.students} student${r.students === 1 ? '' : 's'}. Guardians who pay in the app have been told.`
                    : 'Nothing new to bill: every fee assigned for this term is already on the accounts.',
            })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t bill the term.') }),
        onSettled: () => setBilling(false),
    })

    const s = stats.data
    const o = overview.data
    const fees = structures.data ?? []

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={schoolTypeLabel(user)}
                title="School fees"
                description="What each term charges, what has come in, and who still owes."
                actions={
                    admin && (
                        <>
                            <Button outline href="/school-fees/bulk-invoice">
                                <DocumentTextIcon data-slot="icon" className="size-4" />
                                Assign fees to a class
                            </Button>
                            <Button outline onClick={() => setBilling(true)}>
                                <ReceiptPercentIcon data-slot="icon" className="size-4" />
                                Bill {termLabel(period.term)}
                            </Button>
                            <Button className="btn-primary" href="/school-fees/structure/create">
                                <PlusIcon data-slot="icon" className="size-4" />
                                New fee
                            </Button>
                        </>
                    )
                }
            />

            {!institutionId && <Notice tone="error">Your account isn’t linked to an institution, so there are no fees to show.</Notice>}
            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <div className="flex flex-wrap items-center gap-3">
                <Select aria-label="Academic year" value={period.academicYear} onChange={(e) => setPeriod((p) => ({ ...p, academicYear: e.target.value }))} className="max-w-40">
                    {academicYearOptions(user).map((y) => (
                        <option key={y} value={y}>
                            {y}
                        </option>
                    ))}
                </Select>
                <Select aria-label="Term" value={period.term} onChange={(e) => setPeriod((p) => ({ ...p, term: e.target.value }))} className="max-w-40">
                    {termsFor(user).map((t) => (
                        <option key={t} value={t}>
                            {termLabel(t)}
                        </option>
                    ))}
                </Select>
            </div>

            {stats.error ? (
                <Notice tone="error">{message(stats.error, 'Couldn’t load the fee figures.')}</Notice>
            ) : (
                <StatGrid
                    loading={stats.isLoading}
                    items={[
                        { label: 'Collected', value: formatCurrency(s?.totalCollectedKes ?? 0), hint: s?.totalExpectedKes ? `of ${formatCurrency(s.totalExpectedKes)} charged` : undefined, tone: 'success' },
                        { label: 'Still to pay', value: formatCurrency(s?.totalPendingKes ?? 0), hint: 'Not yet due or part-paid', tone: 'primary' },
                        { label: 'Overdue', value: formatCurrency(s?.totalOverdueKes ?? 0), hint: 'Past the due date', tone: s?.totalOverdueKes ? 'danger' : 'default' },
                        { label: 'Students in arrears', value: s?.studentsWithArrears ?? 0, hint: s ? `${s.studentsFullyPaid} fully paid` : undefined, tone: s?.studentsWithArrears ? 'warning' : 'default' },
                    ]}
                />
            )}

            {admin && o && (
                <StatGrid
                    items={[
                        { label: 'Owed on fee accounts', value: formatCurrency(o.owedKes), hint: `${o.studentsOwing} of ${o.students} students`, tone: o.owedKes ? 'warning' : 'default' },
                        { label: 'Billed this term', value: formatCurrency(o.billedKes), hint: o.unbilledAssignments ? `${o.unbilledAssignments} fees not billed yet` : 'All assigned fees billed', tone: o.unbilledAssignments ? 'primary' : 'default' },
                        { label: 'Paid through Kastaem', value: formatCurrency(o.last30Days.throughKastaemKes), hint: 'Last 30 days; paid out to you daily', tone: 'success' },
                        { label: 'Recorded by the school', value: formatCurrency(o.last30Days.recordedKes), hint: 'Cash, bank and cheques, last 30 days' },
                    ]}
                />
            )}
            {admin && o?.paybill && (
                <Notice tone="info">
                    Parents can pay in the Spreang app, or by M-Pesa paybill <strong>{o.paybill}</strong> with the student&apos;s fee account number as the account. Either way it lands on the account by itself.
                </Notice>
            )}
            {admin && o && <RefundsToSend refunds={o.refundsDue} />}
            {admin && <FeeAccounts />}

            <Panel title={`Fees for ${termLabel(period.term)} ${period.academicYear}`}>
                {structures.error ? (
                    <Notice tone="error">{message(structures.error, 'Couldn’t load the fees.')}</Notice>
                ) : structures.isLoading ? (
                    <LoadingRows />
                ) : fees.length === 0 ? (
                    <EmptyState
                        icon={AcademicCapIcon}
                        title="No fees for this term"
                        text="Add the fees this term charges, then invoice each class."
                        action={
                            admin && (
                                <Button className="btn-primary" href="/school-fees/structure/create">
                                    New fee
                                </Button>
                            )
                        }
                    />
                ) : (
                    <Table className="[--gutter:--spacing(6)]" bleed>
                        <TableHead>
                            <TableRow>
                                <TableHeader>Fee</TableHeader>
                                <TableHeader>For</TableHeader>
                                <TableHeader className="text-right">Amount</TableHeader>
                                <TableHeader>Status</TableHeader>
                                {admin && <TableHeader />}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {fees.map((f) => (
                                <TableRow key={f.id}>
                                    <TableCell>
                                        <p className="font-medium text-ink">{f.feeName}</p>
                                        <p className="text-xs text-ink-faint">
                                            {feeTypeLabel(f.feeType)}
                                            {!f.isMandatory && ' · optional'}
                                        </p>
                                    </TableCell>
                                    <TableCell>{f.gradeLevel || 'All grades'}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatCurrency(f.amountKes)}</TableCell>
                                    <TableCell>{f.isActive ? <Badge color="green">Active</Badge> : <Badge color="zinc">Retired</Badge>}</TableCell>
                                    {admin && (
                                        <TableCell className="text-right">
                                            {f.isActive && (
                                                <Button plain onClick={() => setRetiring(f)} aria-label={`Retire ${f.feeName}`}>
                                                    <TrashIcon data-slot="icon" className="size-4 !text-danger" />
                                                </Button>
                                            )}
                                        </TableCell>
                                    )}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            <Alert open={billing} onClose={() => setBilling(false)}>
                <AlertTitle>
                    Bill {termLabel(period.term)} {period.academicYear}?
                </AlertTitle>
                <AlertDescription>
                    Every fee assigned to a student for this term goes on their fee account as owed{o?.unbilledAssignments ? ` (${o.unbilledAssignments} not billed yet)` : ''}. Fees already billed aren’t billed again. After billing, change a student’s fees with a credit or
                    debit on their account.
                </AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setBilling(false)}>
                        Not now
                    </Button>
                    <Button className="btn-primary" disabled={bill.isPending} onClick={() => bill.mutate()}>
                        {bill.isPending ? 'Billing…' : 'Bill the term'}
                    </Button>
                </AlertActions>
            </Alert>

            <Alert open={!!retiring} onClose={() => setRetiring(null)}>
                <AlertTitle>Retire {retiring?.feeName}?</AlertTitle>
                <AlertDescription>
                    It won’t be charged to any more students. Anyone already invoiced for it still owes it, and its payments stay on record.
                </AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setRetiring(null)}>
                        Keep it
                    </Button>
                    <Button color="red" disabled={retire.isPending} onClick={() => retiring && retire.mutate(retiring.id)}>
                        {retire.isPending ? 'Retiring…' : 'Retire fee'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}
