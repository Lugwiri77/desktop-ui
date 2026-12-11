'use client'

/**
 * Student diary: the day's notes and homework that parents read and sign in the Kastaem
 * app. Staff pick a student, see the last month, write today's entry and add homework.
 *
 * Fixed here: the page was built around "my children", a parent's view, through a query
 * the server rejects, so on the desktop (staff accounts) it never had a student to show.
 * The diary query also sent its dates as the wrong type. It now starts from the school's
 * students.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MagnifyingGlassIcon, PencilSquareIcon, PlusIcon } from '@heroicons/react/16/solid'
import { BookOpenIcon, UserIcon } from '@heroicons/react/24/outline'
import { addDiaryAssignment, addDiaryEntry, getStudentDiary, graphql } from '@/lib/education-api'
import { isEducationInstitution, type UserInfo } from '@/lib/roles'
import type { AssignmentType, AttendanceStatus, StudentDiaryEntry } from '@/types/education'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { DatePicker } from '../../components/DatePicker'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Field, FieldGroup, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'
import { Select } from '../../components/select'
import { Textarea } from '../../components/textarea'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { addDays, day, localDate } from '../../payments/payments-ui'

type Student = { id: string; firstName: string; lastName: string; studentIdNumber: string; gradeLevel?: string; classSection?: string }
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const ATTENDANCE: Record<AttendanceStatus, string> = { present: 'Present', late: 'Late', absent: 'Absent', early_dismissal: 'Left early' }
const KINDS: Record<AssignmentType, string> = { homework: 'Homework', reading: 'Reading', project: 'Project', study: 'Revision', practice: 'Practice' }

export default function DiaryPage() {
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{(user) => <Diary user={user} />}</DesktopPage>
}

function Diary({ user }: { user: UserInfo }) {
    const institutionId = user.organizationId ?? ''
    const [search, setSearch] = useState('')
    const [student, setStudent] = useState<Student | null>(null)
    const [writing, setWriting] = useState(false)
    const [homeworkFor, setHomeworkFor] = useState<StudentDiaryEntry | null>(null)
    const [notice, setNotice] = useState('')

    const students = useQuery({
        queryKey: ['institution-students', institutionId],
        enabled: !!institutionId,
        queryFn: () =>
            graphql<{ getInstitutionStudents: Student[] }>(
                `query Students($institutionId: String!) { getInstitutionStudents(institutionId: $institutionId) { id firstName lastName studentIdNumber gradeLevel classSection } }`,
                { institutionId },
            ).then((d) => d.getInstitutionStudents),
    })
    const diary = useQuery({
        queryKey: ['diary', student?.id],
        enabled: !!student,
        queryFn: () => getStudentDiary(student!.id, addDays(-30), addDays(14)),
    })

    const q = search.trim().toLowerCase()
    const matches = q.length >= 2 ? (students.data ?? []).filter((s) => `${s.firstName} ${s.lastName} ${s.studentIdNumber}`.toLowerCase().includes(q)).slice(0, 30) : []
    const entries = [...(diary.data ?? [])].sort((a, b) => b.entryDate.localeCompare(a.entryDate))
    const today = entries.find((e) => e.entryDate.slice(0, 10) === localDate())

    return (
        <div className="space-y-6">
            <PageHeader title="Diary" description="Notes and homework that parents read and sign in the Kastaem app." />

            {notice && (
                <Notice tone="success" onDismiss={() => setNotice('')}>
                    {notice}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-5">
                <Panel className="lg:col-span-2">
                    <InputGroup>
                        <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                        <Input autoFocus type="search" placeholder="Student name or number" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find a student" />
                    </InputGroup>
                    <div className="mt-4">
                        {students.error ? (
                            <Notice tone="error">{message(students.error, 'Couldn’t load the students.')}</Notice>
                        ) : q.length < 2 ? (
                            <p className="text-sm text-ink-muted">Type at least two letters to find a student.</p>
                        ) : students.isLoading ? (
                            <LoadingRows rows={3} />
                        ) : !matches.length ? (
                            <p className="text-sm text-ink-muted">No student matches “{search.trim()}”.</p>
                        ) : (
                            <ul className="-mx-2 space-y-1">
                                {matches.map((s) => (
                                    <li key={s.id}>
                                        <button type="button" onClick={() => setStudent(s)} className={`w-full rounded-lg px-2 py-2 text-left hover:bg-canvas ${student?.id === s.id ? 'bg-primary-soft' : ''}`}>
                                            <span className="block font-medium text-ink">
                                                {s.firstName} {s.lastName}
                                            </span>
                                            <span className="block text-xs text-ink-faint">
                                                {s.studentIdNumber}
                                                {s.gradeLevel && ` · ${s.gradeLevel}${s.classSection ? ` ${s.classSection}` : ''}`}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Panel>

                <div className="space-y-6 lg:col-span-3">
                    {!student ? (
                        <Panel>
                            <EmptyState icon={UserIcon} title="Find a student" text="Their diary for the last month shows here." />
                        </Panel>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="font-display text-lg font-semibold text-ink">
                                        {student.firstName} {student.lastName}
                                    </h2>
                                    <p className="text-sm text-ink-muted">{[student.gradeLevel, student.classSection].filter(Boolean).join(' ') || student.studentIdNumber}</p>
                                </div>
                                <Button className="btn-primary" onClick={() => setWriting(true)}>
                                    <PencilSquareIcon data-slot="icon" className="size-4" />
                                    {today ? 'Edit today’s entry' : 'Write today’s entry'}
                                </Button>
                            </div>

                            {diary.error ? (
                                <Notice tone="error">{message(diary.error, 'Couldn’t load the diary.')}</Notice>
                            ) : diary.isLoading ? (
                                <Panel>
                                    <LoadingRows />
                                </Panel>
                            ) : !entries.length ? (
                                <Panel>
                                    <EmptyState icon={BookOpenIcon} title="Nothing in the last month" text="Entries you write appear here and in the parents’ app." />
                                </Panel>
                            ) : (
                                entries.map((e) => (
                                    <Panel
                                        key={e.id}
                                        title={day(e.entryDate.slice(0, 10))}
                                        actions={
                                            <div className="flex items-center gap-2">
                                                {e.attendanceStatus && <Badge color={e.attendanceStatus === 'absent' ? 'red' : e.attendanceStatus === 'late' ? 'amber' : 'green'}>{ATTENDANCE[e.attendanceStatus as AttendanceStatus] ?? e.attendanceStatus}</Badge>}
                                                {e.isAcknowledged ? <Badge color="blue">Signed by parent</Badge> : <Badge color="zinc">Not signed yet</Badge>}
                                            </div>
                                        }
                                    >
                                        {e.teacherName && <p className="text-xs text-ink-faint">By {e.teacherName}</p>}
                                        {e.generalNotes && <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{e.generalNotes}</p>}
                                        {e.behaviorNotes && (
                                            <p className="mt-2 whitespace-pre-wrap text-sm text-ink-muted">
                                                <span className="font-medium text-ink">Behaviour: </span>
                                                {e.behaviorNotes}
                                            </p>
                                        )}
                                        {!!e.assignments?.length && (
                                            <ul className="mt-4 space-y-2 border-t border-line-soft pt-4">
                                                {e.assignments.map((a) => (
                                                    <li key={a.id} className="text-sm">
                                                        <span className="font-medium text-ink">
                                                            {a.subjectName}: {a.title}
                                                        </span>
                                                        {a.isUrgent && (
                                                            <Badge color="red" className="ml-2">
                                                                Urgent
                                                            </Badge>
                                                        )}
                                                        {a.isCompleted && (
                                                            <Badge color="green" className="ml-2">
                                                                Done
                                                            </Badge>
                                                        )}
                                                        <span className="block text-xs text-ink-faint">
                                                            {KINDS[a.assignmentType as AssignmentType] ?? a.assignmentType}
                                                            {a.dueDate && ` · due ${day(a.dueDate.slice(0, 10))}`}
                                                        </span>
                                                        {a.description && <span className="block text-ink-muted">{a.description}</span>}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        <Button plain className="mt-3" onClick={() => setHomeworkFor(e)}>
                                            <PlusIcon data-slot="icon" className="size-4" />
                                            Add homework
                                        </Button>
                                    </Panel>
                                ))
                            )}
                        </>
                    )}
                </div>
            </div>

            {writing && student && (
                <EntryDialog
                    student={student}
                    existing={today}
                    onClose={() => setWriting(false)}
                    onDone={() => {
                        setWriting(false)
                        setNotice('Saved. Parents see it in the Kastaem app.')
                    }}
                />
            )}
            {homeworkFor && student && (
                <HomeworkDialog
                    entry={homeworkFor}
                    studentId={student.id}
                    onClose={() => setHomeworkFor(null)}
                    onDone={() => {
                        setHomeworkFor(null)
                        setNotice('Homework added.')
                    }}
                />
            )}
        </div>
    )
}

/** One entry per student per day: saving again for the same day replaces it. */
function EntryDialog({ student, existing, onClose, onDone }: { student: Student; existing?: StudentDiaryEntry; onClose: () => void; onDone: () => void }) {
    const qc = useQueryClient()
    const [attendance, setAttendance] = useState<AttendanceStatus>(existing?.attendanceStatus ?? 'present')
    const [notes, setNotes] = useState(existing?.generalNotes ?? '')
    const [behaviour, setBehaviour] = useState(existing?.behaviorNotes ?? '')
    const save = useMutation({
        mutationFn: async () => {
            if (!notes.trim() && !behaviour.trim()) throw new Error('Write a note or a word on behaviour.')
            const r = await addDiaryEntry({ studentId: student.id, entryDate: localDate(), attendanceStatus: attendance, generalNotes: notes.trim() || undefined, behaviorNotes: behaviour.trim() || undefined })
            if (!r.success) throw new Error(r.message)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['diary', student.id] })
            onDone()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>
                {student.firstName}’s diary, {day(localDate())}
            </DialogTitle>
            <DialogDescription>{existing ? 'Saving replaces what was written today.' : 'Parents are told in the Kastaem app.'}</DialogDescription>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t save.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field className="max-w-48">
                        <Label>Attendance</Label>
                        <Select value={attendance} onChange={(e) => setAttendance(e.target.value as AttendanceStatus)}>
                            {Object.entries(ATTENDANCE).map(([v, l]) => (
                                <option key={v} value={v}>
                                    {l}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Notes for the parents</Label>
                        <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus />
                    </Field>
                    <Field>
                        <Label>Behaviour (optional)</Label>
                        <Textarea rows={2} value={behaviour} onChange={(e) => setBehaviour(e.target.value)} />
                    </Field>
                </FieldGroup>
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

function HomeworkDialog({ entry, studentId, onClose, onDone }: { entry: StudentDiaryEntry; studentId: string; onClose: () => void; onDone: () => void }) {
    const qc = useQueryClient()
    const [h, setH] = useState({ subjectName: '', title: '', description: '', assignmentType: 'homework' as AssignmentType, dueDate: addDays(1), isUrgent: false })
    const save = useMutation({
        mutationFn: async () => {
            if (!h.subjectName.trim()) throw new Error('Enter the subject.')
            if (!h.title.trim()) throw new Error('Say what the homework is.')
            const r = await addDiaryAssignment({
                diaryEntryId: entry.id,
                subjectName: h.subjectName.trim(),
                title: h.title.trim(),
                description: h.description.trim() || undefined,
                assignmentType: h.assignmentType,
                dueDate: h.dueDate || undefined,
                isUrgent: h.isUrgent,
            })
            if (!r.success) throw new Error(r.message)
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['diary', studentId] })
            onDone()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add homework</DialogTitle>
            <DialogDescription>To the entry for {day(entry.entryDate.slice(0, 10))}.</DialogDescription>
            <DialogBody>
                {save.error && (
                    <Notice tone="error" className="mb-4">
                        {message(save.error, 'Couldn’t add it.')}
                    </Notice>
                )}
                <FieldGroup>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Subject</Label>
                            <Input value={h.subjectName} onChange={(e) => setH((x) => ({ ...x, subjectName: e.target.value }))} placeholder="e.g. Mathematics" autoFocus />
                        </Field>
                        <Field>
                            <Label>Kind</Label>
                            <Select value={h.assignmentType} onChange={(e) => setH((x) => ({ ...x, assignmentType: e.target.value as AssignmentType }))}>
                                {Object.entries(KINDS).map(([v, l]) => (
                                    <option key={v} value={v}>
                                        {l}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    <Field>
                        <Label>What to do</Label>
                        <Input value={h.title} onChange={(e) => setH((x) => ({ ...x, title: e.target.value }))} placeholder="e.g. Exercise 4B, questions 1–10" />
                    </Field>
                    <Field>
                        <Label>More detail (optional)</Label>
                        <Textarea rows={2} value={h.description} onChange={(e) => setH((x) => ({ ...x, description: e.target.value }))} />
                    </Field>
                    <DatePicker label="Due" name="due" value={h.dueDate} onChange={(e) => setH((x) => ({ ...x, dueDate: e.target.value }))} minDate={localDate()} />
                    <CheckboxField>
                        <Checkbox checked={h.isUrgent} onChange={(v) => setH((x) => ({ ...x, isUrgent: v }))} />
                        <Label>Urgent</Label>
                    </CheckboxField>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Adding…' : 'Add'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
