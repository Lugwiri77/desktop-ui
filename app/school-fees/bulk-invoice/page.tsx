'use client'

/**
 * Invoice a class: charge every active student in a grade the fees their term carries,
 * and send each of them one invoice; the same fees go on each student's fee account
 * (src/education/fees.rs), where parents see and pay them. Administrators and staff with
 * the School fees permission.
 *
 * How the server does it, which this screen now follows:
 *   1. bulkAssignFeesByGrade gives each active student in the grade every active fee for
 *      that term that is for their grade or for all grades. Fees they already have are
 *      skipped, so running it twice charges nothing twice.
 *   2. generateFeeInvoices puts each student's fees for the term that aren't invoiced yet
 *      on one invoice.
 *
 * The old screen let you tick individual fees and sent their ids, but the server has no
 * such field, so every attempt failed. Which fees apply is decided by the fees themselves
 * (term and grade); to leave one out, retire it on School fees first.
 *
 * The success message reports what the server actually did. It used to repeat the class
 * size, whatever was invoiced.
 */

import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon, DocumentTextIcon } from '@heroicons/react/24/outline'
import { bulkAssignFeesByGrade, generateFeeInvoices, getFeeStructures, getGradeLevels } from '@/lib/education-api'
import { formatCurrency } from '@/lib/formatting-utils'
import { isEducationInstitution, type UserInfo } from '@/lib/roles'
import { schoolApi } from '@/lib/school-api'
import { Alert, AlertActions, AlertBody, AlertDescription, AlertTitle } from '../../components/alert'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DatePicker } from '../../components/DatePicker'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { Textarea } from '../../components/textarea'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { academicYearOptions, currentPeriod, feeTypeLabel, termLabel, termsFor } from '../terms'

interface GradeRow {
    gradeLevel: string | null
    classSection: string | null
    name: string
    studentCount: number
}

interface Fee {
    id: string
    feeName: string
    feeType: string
    amountKes: number
    gradeLevel: string | null
    isMandatory: boolean
}

interface Result {
    invoicesGenerated: number
    studentsAffected: number
    totalAmountKes: number
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

/** Today on this computer, as YYYY-MM-DD (not UTC's date, which lags in Nairobi before 3 a.m.) */
function today() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function BulkInvoicePage() {
    return (
        <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)} elsewhere="/school-fees">
            {(user) => <BulkInvoice user={user} />}
        </DesktopPage>
    )
}

function BulkInvoice({ user }: { user: UserInfo }) {
    const qc = useQueryClient()
    const institutionId = user.organizationId ?? ''
    const [period, setPeriod] = useState(() => currentPeriod(user))
    const [grade, setGrade] = useState('')
    const [dueDate, setDueDate] = useState('')
    const [notes, setNotes] = useState('')
    const [confirming, setConfirming] = useState(false)
    const [running, setRunning] = useState(false)
    const [error, setError] = useState('')
    const [result, setResult] = useState<Result | null>(null)

    const gradesQuery = useQuery<GradeRow[]>({
        queryKey: ['grade-levels', institutionId],
        queryFn: () => getGradeLevels(institutionId),
        enabled: !!institutionId,
    })

    const feesQuery = useQuery<Fee[]>({
        queryKey: ['fee-structures-active', institutionId, period],
        queryFn: () => getFeeStructures(institutionId, period.academicYear, period.term, true),
        enabled: !!institutionId,
    })

    // Invoicing works on a whole grade, so the class sections of a grade are added up
    const grades = useMemo(() => {
        const byGrade = new Map<string, number>()
        for (const g of gradesQuery.data ?? []) {
            if (g.gradeLevel) byGrade.set(g.gradeLevel, (byGrade.get(g.gradeLevel) ?? 0) + (g.studentCount ?? 0))
        }
        return [...byGrade].map(([name, students]) => ({ name, students }))
    }, [gradesQuery.data])

    const students = grades.find((g) => g.name === grade)?.students ?? 0
    const fees = (feesQuery.data ?? []).filter((f) => !f.gradeLevel || f.gradeLevel === grade)
    const perStudent = fees.reduce((sum, f) => sum + Number(f.amountKes || 0), 0)
    const ready = !!grade && fees.length > 0 && students > 0

    const run = async () => {
        setRunning(true)
        setError('')
        const input = { institutionId, academicYear: period.academicYear, term: period.term, gradeLevel: grade }
        try {
            await bulkAssignFeesByGrade(input)
            const r: Result = await generateFeeInvoices({
                ...input,
                dueDate: dueDate || null,
                paymentInstructions: notes.trim() || null,
            })
            // On to the fee accounts, where guardians see it in the app
            await schoolApi.bill(period.academicYear, period.term, grade)
            qc.invalidateQueries({ queryKey: ['school-fees-rest'] })
            qc.invalidateQueries({ queryKey: ['fee-statistics'] })
            setResult(r)
        } catch (e) {
            setError(message(e, 'Couldn’t invoice the class. Nothing was charged that wasn’t already.'))
        } finally {
            setRunning(false)
            setConfirming(false)
        }
    }

    if (result) {
        const none = result.invoicesGenerated === 0
        return (
            <div className="mx-auto max-w-xl pt-10">
                <Panel>
                    <EmptyState
                        icon={none ? DocumentTextIcon : CheckCircleIcon}
                        title={none ? 'Nothing new to invoice' : `${result.invoicesGenerated} ${result.invoicesGenerated === 1 ? 'invoice' : 'invoices'} sent`}
                        text={
                            none
                                ? `Every student in ${grade} has already been invoiced for ${termLabel(period.term)} ${period.academicYear}.`
                                : `${result.studentsAffected} ${result.studentsAffected === 1 ? 'student' : 'students'} in ${grade}, ${formatCurrency(result.totalAmountKes)} in total.`
                        }
                        action={
                            <div className="flex flex-wrap justify-center gap-3">
                                <Button className="btn-primary" href="/payments/invoices">
                                    See invoices
                                </Button>
                                <Button
                                    outline
                                    onClick={() => {
                                        setResult(null)
                                        setGrade('')
                                    }}
                                >
                                    Invoice another class
                                </Button>
                                <Button plain href="/school-fees">
                                    Back to school fees
                                </Button>
                            </div>
                        }
                    />
                </Panel>
            </div>
        )
    }

    return (
        <div className="max-w-3xl space-y-6">
            <BackButton href="/school-fees">School fees</BackButton>
            <PageHeader title="Invoice a class" description="Each student in the grade gets one invoice for the term’s fees." />

            {error && (
                <Notice tone="error" onDismiss={() => setError('')}>
                    {error}
                </Notice>
            )}
            {gradesQuery.error && <Notice tone="error">{message(gradesQuery.error, 'Couldn’t load your classes.')}</Notice>}

            <Panel title="Class and term">
                <FieldGroup>
                    <div className="grid gap-6 sm:grid-cols-3">
                        <Field>
                            <Label>Grade</Label>
                            <Select value={grade} onChange={(e) => setGrade(e.target.value)} disabled={gradesQuery.isLoading}>
                                <option value="">{gradesQuery.isLoading ? 'Loading…' : 'Choose a grade'}</option>
                                {grades.map((g) => (
                                    <option key={g.name} value={g.name}>
                                        {g.name} ({g.students} {g.students === 1 ? 'student' : 'students'})
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field>
                            <Label>Academic year</Label>
                            <Select value={period.academicYear} onChange={(e) => setPeriod((p) => ({ ...p, academicYear: e.target.value }))}>
                                {academicYearOptions(user).map((y) => (
                                    <option key={y} value={y}>
                                        {y}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field>
                            <Label>Term</Label>
                            <Select value={period.term} onChange={(e) => setPeriod((p) => ({ ...p, term: e.target.value }))}>
                                {termsFor(user).map((t) => (
                                    <option key={t} value={t}>
                                        {termLabel(t)}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    {!gradesQuery.isLoading && grades.length === 0 && (
                        <Description>No students have a grade yet. Register students with their grade first.</Description>
                    )}
                </FieldGroup>
            </Panel>

            {grade && (
                <Panel title="Fees that will be charged">
                    {feesQuery.error ? (
                        <Notice tone="error">{message(feesQuery.error, 'Couldn’t load the fees.')}</Notice>
                    ) : feesQuery.isLoading ? (
                        <LoadingRows />
                    ) : fees.length === 0 ? (
                        <EmptyState
                            icon={DocumentTextIcon}
                            title={`No fees for ${grade} this term`}
                            text={`Add the fees for ${termLabel(period.term)} ${period.academicYear} first, for ${grade} or for all grades.`}
                            action={
                                <Button className="btn-primary" href="/school-fees/structure/create">
                                    New fee
                                </Button>
                            }
                        />
                    ) : (
                        <Table className="[--gutter:--spacing(6)]" bleed>
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Fee</TableHeader>
                                    <TableHeader>For</TableHeader>
                                    <TableHeader className="text-right">Per student</TableHeader>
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
                                    </TableRow>
                                ))}
                                <TableRow>
                                    <TableCell colSpan={2} className="font-semibold text-ink">
                                        Total per student
                                    </TableCell>
                                    <TableCell className="text-right font-display text-lg font-semibold text-primary tabular-nums">{formatCurrency(perStudent)}</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    )}
                </Panel>
            )}

            <Panel title="Invoice details">
                <FieldGroup>
                    <div>
                        <DatePicker label="Due date (optional)" name="dueDate" value={dueDate} onChange={(e) => setDueDate(e.target.value)} minDate={today()} />
                        <p className="mt-2 text-sm text-ink-muted">Left empty, invoices are due 30 days from today.</p>
                    </div>
                    <Field>
                        <Label>How to pay (optional)</Label>
                        <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Pay by M-Pesa to paybill 123456, account: the student’s admission number" />
                        <Description>Printed on every invoice.</Description>
                    </Field>
                </FieldGroup>
            </Panel>

            <div className="flex justify-end gap-3">
                <Button plain href="/school-fees">
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={!ready} onClick={() => setConfirming(true)}>
                    <DocumentTextIcon data-slot="icon" className="size-4" />
                    Review and invoice
                </Button>
            </div>

            <Alert open={confirming} onClose={() => !running && setConfirming(false)}>
                <AlertTitle>
                    Invoice {students} {students === 1 ? 'student' : 'students'} in {grade}?
                </AlertTitle>
                <AlertDescription>
                    Each gets one invoice for {termLabel(period.term)} {period.academicYear}, due {dueDate ? new Date(`${dueDate}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : 'in 30 days'}. Invoices can’t be withdrawn from
                    here once sent.
                </AlertDescription>
                <AlertBody>
                    <p className="text-sm text-ink-muted">
                        About <span className="font-semibold text-ink">{formatCurrency(perStudent)}</span> each. Students already charged some of these fees aren’t charged them again, and any fee
                        of theirs not invoiced yet goes on the same invoice.
                    </p>
                </AlertBody>
                <AlertActions>
                    <Button plain disabled={running} onClick={() => setConfirming(false)}>
                        Go back
                    </Button>
                    <Button className="btn-primary" disabled={running} onClick={run}>
                        {running ? 'Invoicing…' : 'Send invoices'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}
