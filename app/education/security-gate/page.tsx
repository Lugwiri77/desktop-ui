'use client'

/**
 * Student check-in at the gate: find a student, check their guardians and medical notes,
 * and record them in or out.
 *
 * Fixed here:
 *   - The screen was a mock. Search always came back empty, and "check in" and "check
 *     out" waited a second and then said they'd worked without telling the server. Staff
 *     could believe a child was recorded when nothing was. It now uses the real search
 *     and check-in / check-out.
 *   - Only people whose organisation type was literally "education" or "institution"
 *     could open it; real schools are "EducationalInstitution" and the like, so nobody
 *     could. It's now any school's security staff and administrators.
 *   - QR scanning was a button that only showed "will be implemented"; it's gone until
 *     the camera is wired up.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftEndOnRectangleIcon, ArrowRightStartOnRectangleIcon, ExclamationTriangleIcon, MagnifyingGlassIcon } from '@heroicons/react/16/solid'
import { UserIcon } from '@heroicons/react/24/outline'
import { graphql } from '@/lib/graphql'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { Avatar } from '../../components/avatar'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Input, InputGroup } from '../../components/input'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'

type Guardian = { guardianName?: string; guardianPhone?: string; relationshipType?: string; canPickup?: boolean }
type Student = {
    id: string
    firstName: string
    lastName: string
    photoUrl?: string
    studentIdNumber: string
    gradeLevel?: string
    classSection?: string
    currentStatus: string
    isCheckedIn?: boolean
    lastCheckIn?: string
    hasAllergies: boolean
    hasMedicalConditions: boolean
    medicalEmergencyNotes?: string
    homeroomTeacherName?: string
    homeroomTeacherPhone?: string
    guardians: Guardian[]
}

const FIELDS = `id firstName lastName photoUrl studentIdNumber gradeLevel classSection currentStatus isCheckedIn lastCheckIn hasAllergies hasMedicalConditions medicalEmergencyNotes homeroomTeacherName homeroomTeacherPhone guardians { guardianName guardianPhone relationshipType canPickup }`
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
const inSchool = (s: Student) => s.isCheckedIn ?? s.currentStatus === 'CheckedIn'

export default function SecurityGatePage() {
    return (
        <DesktopPage
            allow={(u) => isEducationInstitution(u.accountType, u.organizationType) && (isAdministrator(u.userRole) || u.staffRole === 'Security' || /security/i.test(u.department ?? ''))}
        >
            {(user) => <Gate user={user} />}
        </DesktopPage>
    )
}

function Gate({ user }: { user: UserInfo }) {
    const qc = useQueryClient()
    const [text, setText] = useState('')
    const [term, setTerm] = useState('')
    const [picked, setPicked] = useState<Student | null>(null)
    const [action, setAction] = useState<'in' | 'out' | null>(null)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    useEffect(() => {
        const t = setTimeout(() => setTerm(text.trim()), 350)
        return () => clearTimeout(t)
    }, [text])

    const results = useQuery({
        queryKey: ['gate-search', term],
        enabled: term.length >= 2,
        queryFn: () =>
            graphql<{ searchStudentForCheckin: Student[] }>(`query GateSearch($institutionId: String!, $searchQuery: String!) { searchStudentForCheckin(institutionId: $institutionId, searchQuery: $searchQuery) { ${FIELDS} } }`, {
                institutionId: user.organizationId,
                searchQuery: term,
            }).then((d) => d.searchStudentForCheckin),
    })

    const record = useMutation({
        mutationFn: async ({ student, dir }: { student: Student; dir: 'in' | 'out' }) => {
            const field = dir === 'in' ? 'checkInStudent' : 'checkOutStudent'
            const d = await graphql<Record<string, { success: boolean; message: string }>>(`mutation Gate($studentId: String!) { ${field}(studentId: $studentId) { success message } }`, { studentId: student.id })
            if (!d[field].success) throw new Error(d[field].message)
        },
        onSuccess: (_, { student, dir }) => {
            const name = `${student.firstName} ${student.lastName}`
            setNotice({ ok: true, text: dir === 'in' ? `${name} is checked in.` : `${name} is checked out.` })
            setPicked({ ...student, isCheckedIn: dir === 'in', currentStatus: dir === 'in' ? 'CheckedIn' : 'CheckedOut', lastCheckIn: dir === 'in' ? new Date().toISOString() : student.lastCheckIn })
            qc.invalidateQueries({ queryKey: ['gate-search'] })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'It wasn’t recorded. Try again, or write it in the gate book.') }),
        onSettled: () => setAction(null),
    })

    const s = picked
    const collectors = s?.guardians.filter((g) => g.canPickup) ?? []

    return (
        <div className="space-y-6">
            <PageHeader title="Student check-in" description="Record students arriving and leaving at the gate." />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-5">
                <Panel className="lg:col-span-2">
                    <InputGroup>
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input autoFocus type="search" placeholder="Name or student number" value={text} onChange={(e) => setText(e.target.value)} aria-label="Find a student" />
                    </InputGroup>
                    <div className="mt-4">
                        {term.length < 2 ? (
                            <p className="text-sm text-ink-muted">Type at least two letters or digits.</p>
                        ) : results.error ? (
                            <Notice tone="error">{message(results.error, 'Search didn’t work.')}</Notice>
                        ) : results.isLoading ? (
                            <LoadingRows rows={3} />
                        ) : !results.data?.length ? (
                            <p className="text-sm text-ink-muted">No student matches “{term}”.</p>
                        ) : (
                            <ul className="-mx-2 space-y-1">
                                {results.data.map((r) => (
                                    <li key={r.id}>
                                        <button
                                            type="button"
                                            onClick={() => setPicked(r)}
                                            className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-canvas ${picked?.id === r.id ? 'bg-primary-soft' : ''}`}
                                        >
                                            <Avatar src={r.photoUrl} initials={`${r.firstName[0]}${r.lastName[0]}`} className="size-9 bg-primary-soft text-primary" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-ink">
                                                    {r.firstName} {r.lastName}
                                                </span>
                                                <span className="block text-xs text-ink-faint">
                                                    {r.studentIdNumber}
                                                    {r.gradeLevel && ` · ${r.gradeLevel}${r.classSection ? ` ${r.classSection}` : ''}`}
                                                </span>
                                            </span>
                                            {inSchool(r) ? <Badge color="green">In</Badge> : <Badge color="zinc">Out</Badge>}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Panel>

                <div className="lg:col-span-3">
                    {!s ? (
                        <Panel>
                            <EmptyState icon={UserIcon} title="Find a student" text="Their guardians, medical notes and whether they’re in school show here." />
                        </Panel>
                    ) : (
                        <div className="space-y-6">
                            <Panel>
                                <div className="flex items-start gap-4">
                                    <Avatar src={s.photoUrl} initials={`${s.firstName[0]}${s.lastName[0]}`} className="size-20 bg-primary-soft text-2xl text-primary" />
                                    <div className="min-w-0 flex-1">
                                        <h2 className="font-display text-xl font-semibold text-ink">
                                            {s.firstName} {s.lastName}
                                        </h2>
                                        <p className="text-sm text-ink-muted">
                                            {s.studentIdNumber}
                                            {s.gradeLevel && ` · ${s.gradeLevel}${s.classSection ? ` ${s.classSection}` : ''}`}
                                        </p>
                                        <p className="mt-2 text-sm">
                                            {inSchool(s) ? <Badge color="green">In school</Badge> : <Badge color="zinc">Not in school</Badge>}
                                            {s.lastCheckIn && <span className="ml-2 text-ink-faint">Last arrived {when(s.lastCheckIn)}</span>}
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-6 flex gap-3">
                                    <Button className="btn-primary flex-1" disabled={inSchool(s) || record.isPending} onClick={() => setAction('in')}>
                                        <ArrowRightStartOnRectangleIcon data-slot="icon" className="size-4" />
                                        Check in
                                    </Button>
                                    <Button outline className="flex-1" disabled={!inSchool(s) || record.isPending} onClick={() => setAction('out')}>
                                        <ArrowLeftEndOnRectangleIcon data-slot="icon" className="size-4" />
                                        Check out
                                    </Button>
                                </div>
                            </Panel>

                            {(s.hasAllergies || s.hasMedicalConditions) && (
                                <Notice tone="attention">
                                    <span className="flex items-start gap-2">
                                        <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" />
                                        <span>
                                            {[s.hasAllergies && 'Has allergies', s.hasMedicalConditions && 'Has a medical condition'].filter(Boolean).join('. ')}.
                                            {s.medicalEmergencyNotes && <span className="mt-1 block">{s.medicalEmergencyNotes}</span>}
                                        </span>
                                    </span>
                                </Notice>
                            )}

                            <Panel title="Who may collect them">
                                {collectors.length ? (
                                    <ul className="divide-y divide-line-soft">
                                        {collectors.map((g, i) => (
                                            <li key={i} className="flex justify-between gap-4 py-2.5 text-sm first:pt-0 last:pb-0">
                                                <span>
                                                    <span className="font-medium text-ink">{g.guardianName ?? 'Guardian'}</span>
                                                    {g.relationshipType && <span className="text-ink-muted">, {g.relationshipType}</span>}
                                                </span>
                                                {g.guardianPhone && (
                                                    <a href={`tel:${g.guardianPhone}`} className="text-primary hover:underline">
                                                        {g.guardianPhone}
                                                    </a>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-danger">Nobody is listed as allowed to collect this student. Call the class teacher before letting them leave.</p>
                                )}
                                {s.homeroomTeacherName && (
                                    <p className="mt-4 border-t border-line-soft pt-4 text-sm text-ink-muted">
                                        Class teacher: <span className="text-ink">{s.homeroomTeacherName}</span>
                                        {s.homeroomTeacherPhone && (
                                            <>
                                                {' · '}
                                                <a href={`tel:${s.homeroomTeacherPhone}`} className="text-primary hover:underline">
                                                    {s.homeroomTeacherPhone}
                                                </a>
                                            </>
                                        )}
                                    </p>
                                )}
                            </Panel>
                        </div>
                    )}
                </div>
            </div>

            <Alert open={!!action} onClose={() => setAction(null)}>
                <AlertTitle>
                    {action === 'in' ? 'Check in' : 'Check out'} {s?.firstName} {s?.lastName}?
                </AlertTitle>
                <AlertDescription>
                    {action === 'out'
                        ? collectors.length
                            ? `Check the person collecting them is one of: ${collectors.map((g) => g.guardianName ?? 'a listed guardian').join(', ')}. Ask for ID if you don’t know them.`
                            : 'Nobody is listed to collect this student. Confirm with the class teacher first.'
                        : 'Records that they arrived now.'}
                </AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setAction(null)}>
                        Cancel
                    </Button>
                    <Button className="btn-primary" disabled={record.isPending} onClick={() => s && action && record.mutate({ student: s, dir: action })}>
                        {record.isPending ? 'Recording…' : action === 'in' ? 'Check in' : 'Check out'}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}
