'use client'

/**
 * Education overview: students in school today, fee collection for the term, collection
 * by class and month, and the latest fee payments. Education institutions only.
 *
 * Fixed here:
 *   - The term was always Term 1 and the year this calendar year, whatever the date.
 *     Both now start at the current term (semester for universities and colleges).
 *   - A failed load showed zeros as if no fees had been set or paid.
 *   - Links to fee pages that don't exist (students, structure, reports) are gone.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { formatCurrency } from '@/lib/formatting-utils'
import { getClassPerformance, getFeeCollectionTrends, getFeeStatistics, getRecentFeeTransactions, graphql } from '@/lib/education-api'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { LinkCard, LoadingRows, Notice, PageHeader, Panel, StatGrid } from '../components/kastaem-kit'
import { Select } from '../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { academicYearOptions, currentPeriod, schoolTypeLabel, termLabel, termsFor } from '../school-fees/terms'

type Trend = { month: string; collected: number; pending: number; target: number }
type ClassRow = { className: string; collected: number; pending: number; total: number; percentage: number }
type Payment = { id: string; studentName: string; amount: number; feeType: string; date: string; status: string }

const kes = (n: number | string) => formatCurrency(String(n), 'KES')
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const day = (s: string) => {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00` : s)
    return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export default function EducationPage() {
    return (
        <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)} elsewhere="/payments">
            {(user) => <Overview user={user} />}
        </DesktopPage>
    )
}

function Overview({ user }: { user: UserInfo }) {
    const id = user.organizationId ?? ''
    const [period, setPeriod] = useState(() => currentPeriod(user))
    const { academicYear, term } = period
    const admin = isAdministrator(user.userRole)

    const school = useQuery({
        queryKey: ['institution-stats', id],
        enabled: !!id,
        queryFn: () =>
            graphql<{ getInstitutionStatistics: { totalStudents: number; studentsCheckedIn: number; pendingApprovals: number; todaysActivities: number } }>(
                `query InstitutionStats($institutionId: String!) { getInstitutionStatistics(institutionId: $institutionId) { totalStudents studentsCheckedIn pendingApprovals todaysActivities } }`,
                { institutionId: id },
            ).then((d) => d.getInstitutionStatistics),
    })
    const fees = useQuery({ queryKey: ['fee-stats', id, academicYear, term], enabled: !!id, queryFn: () => getFeeStatistics(id, academicYear, term) })
    const classes = useQuery({ queryKey: ['class-performance', id, academicYear, term], enabled: !!id, queryFn: () => getClassPerformance(id, academicYear, term) as Promise<ClassRow[]> })
    const trends = useQuery({ queryKey: ['fee-trends', id, academicYear], enabled: !!id, queryFn: () => getFeeCollectionTrends(id, academicYear) as Promise<Trend[]> })
    const payments = useQuery({ queryKey: ['recent-fee-payments', id], enabled: !!id, queryFn: () => getRecentFeeTransactions(id, 10) as Promise<Payment[]> })

    const f = fees.data
    const s = school.data
    const expected = Number(f?.totalExpectedKes ?? 0)
    const collected = Number(f?.totalCollectedKes ?? 0)
    const top = Math.max(1, ...(trends.data ?? []).map((t) => Math.max(t.target, t.collected + t.pending)))

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={schoolTypeLabel(user)}
                title={user.organizationName ?? 'Your school'}
                description="Today at school, and fees for the term."
                actions={
                    <Button className="btn-primary" href="/school-fees">
                        School fees
                    </Button>
                }
            />

            {!id && <Notice tone="error">Your account isn’t linked to an institution, so there’s nothing to show.</Notice>}

            {school.error ? (
                <Notice tone="error">{message(school.error, 'Couldn’t load today’s figures.')}</Notice>
            ) : (
                <StatGrid
                    loading={school.isLoading}
                    items={[
                        { label: 'Students', value: s?.totalStudents ?? 0 },
                        { label: 'In school now', value: s?.studentsCheckedIn ?? 0, hint: s?.totalStudents ? `${Math.round(((s.studentsCheckedIn ?? 0) / s.totalStudents) * 100)}% of students` : undefined },
                        { label: 'Pick-ups waiting', value: s?.pendingApprovals ?? 0, hint: 'For a guardian’s approval', tone: s?.pendingApprovals ? 'warning' : undefined },
                        { label: 'Gate activity today', value: s?.todaysActivities ?? 0 },
                    ]}
                />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-ink">Fees</h2>
                <div className="flex gap-3">
                    <Select aria-label="Academic year" value={academicYear} onChange={(e) => setPeriod((p) => ({ ...p, academicYear: e.target.value }))} className="max-w-40">
                        {academicYearOptions(user).map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </Select>
                    <Select aria-label="Term" value={term} onChange={(e) => setPeriod((p) => ({ ...p, term: e.target.value }))} className="max-w-40">
                        {termsFor(user).map((t) => (
                            <option key={t} value={t}>
                                {termLabel(t)}
                            </option>
                        ))}
                    </Select>
                </div>
            </div>

            {fees.error ? (
                <Notice tone="error">{message(fees.error, 'Couldn’t load the fee figures.')}</Notice>
            ) : (
                <StatGrid
                    loading={fees.isLoading}
                    items={[
                        { label: 'Expected', value: kes(expected), hint: `${f?.totalStudentsWithFees ?? 0} students billed` },
                        { label: 'Collected', value: kes(collected), hint: expected ? `${Math.round((collected / expected) * 100)}% of expected` : undefined, tone: 'success' },
                        { label: 'Still owed', value: kes(f?.totalPendingKes ?? 0) },
                        { label: 'Overdue', value: kes(f?.totalOverdueKes ?? 0), hint: `${f?.studentsWithArrears ?? 0} students behind`, tone: f?.studentsWithArrears ? 'danger' : undefined },
                    ]}
                />
            )}

            <div className="grid gap-6 xl:grid-cols-2">
                <Panel title={`By class, ${termLabel(term)}`}>
                    {classes.error ? (
                        <Notice tone="error">{message(classes.error, 'Couldn’t load the classes.')}</Notice>
                    ) : classes.isLoading ? (
                        <LoadingRows />
                    ) : !classes.data?.length ? (
                        <p className="text-sm text-ink-muted">No fees billed to any class this term yet.</p>
                    ) : (
                        <ul className="space-y-4">
                            {classes.data.map((c) => (
                                <li key={c.className}>
                                    <div className="flex justify-between text-sm">
                                        <span className="font-medium text-ink">{c.className}</span>
                                        <span className="tabular-nums text-ink-muted">
                                            {kes(c.collected)} of {kes(c.total)}
                                        </span>
                                    </div>
                                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line-soft">
                                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, c.percentage))}%` }} />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>

                <Panel title={`By month, ${academicYear}`}>
                    {trends.error ? (
                        <Notice tone="error">{message(trends.error, 'Couldn’t load the months.')}</Notice>
                    ) : trends.isLoading ? (
                        <LoadingRows />
                    ) : !trends.data?.length ? (
                        <p className="text-sm text-ink-muted">Nothing collected this year yet.</p>
                    ) : (
                        <>
                            <div className="flex h-48 items-end gap-2">
                                {trends.data.map((t) => (
                                    <div key={t.month} className="flex flex-1 flex-col items-center gap-1.5" title={`${t.month}: ${kes(t.collected)} collected, ${kes(t.pending)} owed`}>
                                        <div className="flex w-full flex-1 flex-col justify-end">
                                            <div className="w-full rounded-t bg-accent/40" style={{ height: `${(t.pending / top) * 100}%` }} />
                                            <div className="w-full bg-primary" style={{ height: `${(t.collected / top) * 100}%` }} />
                                        </div>
                                        <span className="text-xs text-ink-faint">{t.month.slice(0, 3)}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="mt-4 flex gap-5 text-xs text-ink-muted">
                                <span className="flex items-center gap-1.5">
                                    <span className="size-2.5 rounded-sm bg-primary" />
                                    Collected
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="size-2.5 rounded-sm bg-accent/40" />
                                    Still owed
                                </span>
                            </div>
                        </>
                    )}
                </Panel>
            </div>

            <Panel
                title="Latest fee payments"
                actions={
                    <Button plain href="/school-fees">
                        All fees
                    </Button>
                }
            >
                {payments.error ? (
                    <Notice tone="error">{message(payments.error, 'Couldn’t load the payments.')}</Notice>
                ) : payments.isLoading ? (
                    <LoadingRows />
                ) : !payments.data?.length ? (
                    <p className="text-sm text-ink-muted">No fee payments yet.</p>
                ) : (
                    <Table bleed className="[--gutter:--spacing(6)]">
                        <TableHead>
                            <TableRow>
                                <TableHeader>Student</TableHeader>
                                <TableHeader>Fee</TableHeader>
                                <TableHeader>Date</TableHeader>
                                <TableHeader>Status</TableHeader>
                                <TableHeader className="text-right">Amount</TableHeader>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {payments.data.map((p) => (
                                <TableRow key={p.id}>
                                    <TableCell className="font-medium text-ink">{p.studentName}</TableCell>
                                    <TableCell>{p.feeType.charAt(0) + p.feeType.slice(1).toLowerCase().replace(/_/g, ' ')}</TableCell>
                                    <TableCell className="text-ink-muted">{day(p.date)}</TableCell>
                                    <TableCell>
                                        {p.status === 'paid' ? <Badge color="green">Paid</Badge> : p.status === 'overdue' ? <Badge color="red">Overdue</Badge> : <Badge color="amber">Part paid</Badge>}
                                    </TableCell>
                                    <TableCell className="text-right font-semibold tabular-nums">{kes(p.amount)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                )}
            </Panel>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <LinkCard href="/education/classes" title="Classes" text="Streams, class teachers and capacity." />
                <LinkCard href="/education/timetable" title="Timetable" text="Lessons by class and by teacher." />
                <LinkCard href="/education/library" title="Library" text="Books, loans and what’s overdue." />
                <LinkCard href="/education/diary" title="Diary" text="Notes and homework for parents." />
                {admin && <LinkCard href="/school-fees/bulk-invoice" title="Invoice a class" text="Bill every student in a grade at once." />}
                {admin && <LinkCard href="/education/settings" title="School settings" text="Drop-off and pick-up rules." />}
            </div>
        </div>
    )
}
