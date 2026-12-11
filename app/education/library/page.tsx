'use client'

/**
 * School library: find books, lend them to students and staff, take them back, renew,
 * and see what's overdue. Anyone at the school can browse and see their own loans;
 * administrators and IT administrators run the desk.
 *
 * Fixed here:
 *   - Every loans list asked for fields the server doesn't have (bookTitle, borrowerType,
 *     checkedOutBy…), so the loan tabs never loaded.
 *   - Lending, returning and renewing sent the wrong input (loanId on its own instead of
 *     an input; a success/message reply the server doesn't give), so all three failed.
 *   - Adding a book asked for fields that don't exist, so it failed too.
 *   - Lending asked for a borrower's ID typed by hand; it's now picked from the school's
 *     students and staff.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, ArrowUturnLeftIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/16/solid'
import { BookOpenIcon } from '@heroicons/react/24/outline'
import { ADD_BOOK, CHECKOUT_BOOK, getAllBookLoans, getMyBookLoans, getOverdueBooks, graphql, RENEW_BOOK, RETURN_BOOK, searchLibraryBooks } from '@/lib/education-api'
import { useStaffList } from '@/lib/hooks/use-cached-api'
import { isAdministrator, isEducationInstitution, type UserInfo } from '@/lib/roles'
import type { BookLoan, LibraryBook } from '@/types/education'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Checkbox, CheckboxField } from '../../components/checkbox'
import { DatePicker } from '../../components/DatePicker'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import { Description, Field, FieldGroup, Label } from '../../components/fieldset'
import { Input, InputGroup } from '../../components/input'
import { Select } from '../../components/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, Tabs } from '../../components/kastaem-kit'
import { addDays, day, localDate } from '../../payments/payments-ui'

type Tab = 'books' | 'out' | 'overdue' | 'mine'
type Student = { id: string; firstName: string; lastName: string; studentIdNumber: string; gradeLevel?: string; classSection?: string }
type Staff = { id: string; first_name: string; last_name: string }

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

export default function LibraryPage() {
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{(user) => <Library user={user} />}</DesktopPage>
}

function Library({ user }: { user: UserInfo }) {
    const institutionId = user.organizationId ?? ''
    const desk = isAdministrator(user.userRole) || user.staffRole === 'ITAdministrator'
    const qc = useQueryClient()
    const [tab, setTab] = useState<Tab>(desk ? 'books' : 'mine')
    const [search, setSearch] = useState('')
    const [availableOnly, setAvailableOnly] = useState(false)
    const [lending, setLending] = useState<LibraryBook | null>(null)
    const [adding, setAdding] = useState(false)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    // All books, searched here: also how a loan finds its book's title
    const books = useQuery({ queryKey: ['library-books', institutionId], enabled: !!institutionId, queryFn: () => searchLibraryBooks({ institutionId, limit: 1000 }) })
    const loans = useQuery({ queryKey: ['library-loans', institutionId], enabled: !!institutionId && desk, queryFn: () => getAllBookLoans(institutionId) })
    const overdue = useQuery({ queryKey: ['library-overdue', institutionId], enabled: !!institutionId && desk, queryFn: () => getOverdueBooks(institutionId) })
    const mine = useQuery({ queryKey: ['library-mine', institutionId], enabled: !!institutionId, queryFn: () => getMyBookLoans(institutionId) })

    const titles = useMemo(() => new Map((books.data ?? []).map((b) => [b.id, b.title])), [books.data])
    const q = search.trim().toLowerCase()
    const shownBooks = (books.data ?? []).filter(
        (b) => (!availableOnly || b.availableCopies > 0) && (!q || b.title.toLowerCase().includes(q) || b.authors.some((a) => a.toLowerCase().includes(q)) || b.isbn?.includes(q) || b.category?.toLowerCase().includes(q)),
    )
    const out = (loans.data ?? []).filter((l) => !l.returnDate)

    const refresh = () => ['library-books', 'library-loans', 'library-overdue', 'library-mine'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    const giveBack = useMutation({
        mutationFn: (loan: BookLoan) => graphql(RETURN_BOOK, { input: { loanId: loan.id, calculateLateFee: true } }),
        onSuccess: (_, l) => {
            refresh()
            setNotice({ ok: true, text: `${titles.get(l.bookId) ?? 'Book'} returned.` })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t record the return.') }),
    })
    const renew = useMutation({
        mutationFn: (loan: BookLoan) => graphql<{ renewBook: BookLoan }>(RENEW_BOOK, { input: { loanId: loan.id } }).then((d) => d.renewBook),
        onSuccess: (l) => {
            refresh()
            setNotice({ ok: true, text: `Renewed until ${day(l.dueDate)}.` })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t renew it.') }),
    })

    const loanTable = (list: BookLoan[], manage: boolean) => (
        <Table bleed className="[--gutter:--spacing(6)]">
            <TableHead>
                <TableRow>
                    <TableHeader>Book</TableHeader>
                    {manage && <TableHeader>Borrower</TableHeader>}
                    <TableHeader>Lent</TableHeader>
                    <TableHeader>Due</TableHeader>
                    <TableHeader />
                </TableRow>
            </TableHead>
            <TableBody>
                {list.map((l) => (
                    <TableRow key={l.id}>
                        <TableCell className="font-medium text-ink">{titles.get(l.bookId) ?? 'A book no longer listed'}</TableCell>
                        {manage && (
                            <TableCell>
                                {l.borrowerName}
                                <span className="block text-xs text-ink-faint">{l.borrowerStudentId ? 'Student' : 'Staff'}</span>
                            </TableCell>
                        )}
                        <TableCell className="text-ink-muted">{day(l.checkoutDate)}</TableCell>
                        <TableCell>
                            {l.returnDate ? (
                                <span className="text-ink-muted">Returned {day(l.returnDate)}</span>
                            ) : l.isOverdue ? (
                                <>
                                    {day(l.dueDate)}
                                    <span className="block text-xs text-danger">{Math.abs(l.daysUntilDue)} days late</span>
                                </>
                            ) : (
                                <>
                                    {day(l.dueDate)}
                                    <span className="block text-xs text-ink-faint">in {l.daysUntilDue} days</span>
                                </>
                            )}
                        </TableCell>
                        <TableCell className="text-right">
                            {!l.returnDate && (
                                <div className="flex justify-end gap-1">
                                    {l.renewalCount < l.maxRenewals && (
                                        <Button plain disabled={renew.isPending} onClick={() => renew.mutate(l)}>
                                            <ArrowPathIcon data-slot="icon" className="size-4" />
                                            Renew
                                        </Button>
                                    )}
                                    {manage && (
                                        <Button plain disabled={giveBack.isPending} onClick={() => giveBack.mutate(l)}>
                                            <ArrowUturnLeftIcon data-slot="icon" className="size-4" />
                                            Returned
                                        </Button>
                                    )}
                                </div>
                            )}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    )

    return (
        <div className="space-y-6">
            <PageHeader
                title="Library"
                actions={
                    desk && (
                        <Button className="btn-primary" onClick={() => setAdding(true)}>
                            <PlusIcon data-slot="icon" className="size-4" />
                            Add a book
                        </Button>
                    )
                }
            />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                    { id: 'books', label: 'Books', count: books.data?.length },
                    ...(desk
                        ? [
                              { id: 'out' as const, label: 'Lent out', count: out.length },
                              { id: 'overdue' as const, label: 'Overdue', count: overdue.data?.length },
                          ]
                        : []),
                    { id: 'mine', label: 'My loans', count: mine.data?.filter((l) => !l.returnDate).length },
                ]}
            />

            {tab === 'books' && (
                <Panel>
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <InputGroup className="sm:max-w-sm">
                            <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                            <Input type="search" placeholder="Title, author, ISBN or subject" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search books" />
                        </InputGroup>
                        <CheckboxField>
                            <Checkbox checked={availableOnly} onChange={setAvailableOnly} />
                            <Label>On the shelf only</Label>
                        </CheckboxField>
                    </div>
                    {books.error ? (
                        <Notice tone="error">{message(books.error, 'Couldn’t load the books.')}</Notice>
                    ) : books.isLoading ? (
                        <LoadingRows />
                    ) : !shownBooks.length ? (
                        <EmptyState icon={BookOpenIcon} title={books.data?.length ? 'No book matches' : 'No books yet'} text={books.data?.length ? 'Try another word.' : desk ? 'Add the library’s books to start lending.' : 'The library hasn’t listed its books yet.'} />
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Book</TableHeader>
                                    <TableHeader>Subject</TableHeader>
                                    <TableHeader>Shelf</TableHeader>
                                    <TableHeader className="text-right">On the shelf</TableHeader>
                                    {desk && <TableHeader />}
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shownBooks.map((b) => (
                                    <TableRow key={b.id}>
                                        <TableCell>
                                            <p className="font-medium text-ink">{b.title}</p>
                                            <p className="text-xs text-ink-faint">{b.authors.join(', ')}</p>
                                        </TableCell>
                                        <TableCell>{b.category ?? '—'}</TableCell>
                                        <TableCell className="text-ink-muted">{b.location ?? '—'}</TableCell>
                                        <TableCell className="text-right">
                                            {b.availableCopies > 0 ? (
                                                <Badge color="green">
                                                    {b.availableCopies} of {b.totalCopies}
                                                </Badge>
                                            ) : (
                                                <Badge color="zinc">All lent out</Badge>
                                            )}
                                        </TableCell>
                                        {desk && (
                                            <TableCell className="text-right">
                                                <Button plain disabled={b.availableCopies < 1} onClick={() => setLending(b)}>
                                                    Lend
                                                </Button>
                                            </TableCell>
                                        )}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </Panel>
            )}

            {tab === 'out' && (
                <Panel>
                    {loans.error ? (
                        <Notice tone="error">{message(loans.error, 'Couldn’t load the loans.')}</Notice>
                    ) : loans.isLoading ? (
                        <LoadingRows />
                    ) : out.length ? (
                        loanTable(out, true)
                    ) : (
                        <p className="text-sm text-ink-muted">Nothing is lent out.</p>
                    )}
                </Panel>
            )}
            {tab === 'overdue' && (
                <Panel>
                    {overdue.error ? (
                        <Notice tone="error">{message(overdue.error, 'Couldn’t load overdue books.')}</Notice>
                    ) : overdue.isLoading ? (
                        <LoadingRows />
                    ) : overdue.data?.length ? (
                        loanTable(overdue.data, true)
                    ) : (
                        <p className="text-sm text-ink-muted">Nothing is overdue.</p>
                    )}
                </Panel>
            )}
            {tab === 'mine' && (
                <Panel>
                    {mine.error ? (
                        <Notice tone="error">{message(mine.error, 'Couldn’t load your loans.')}</Notice>
                    ) : mine.isLoading ? (
                        <LoadingRows />
                    ) : mine.data?.length ? (
                        loanTable(mine.data, false)
                    ) : (
                        <p className="text-sm text-ink-muted">You have no books out.</p>
                    )}
                </Panel>
            )}

            {lending && (
                <LendDialog
                    book={lending}
                    institutionId={institutionId}
                    onClose={() => setLending(null)}
                    onDone={(who) => {
                        setLending(null)
                        refresh()
                        setNotice({ ok: true, text: `${lending.title} lent to ${who}.` })
                    }}
                />
            )}
            {adding && (
                <AddBookDialog
                    institutionId={institutionId}
                    onClose={() => setAdding(false)}
                    onDone={(title) => {
                        setAdding(false)
                        refresh()
                        setNotice({ ok: true, text: `${title} added.` })
                    }}
                />
            )}
        </div>
    )
}

function LendDialog({ book, institutionId, onClose, onDone }: { book: LibraryBook; institutionId: string; onClose: () => void; onDone: (who: string) => void }) {
    const [kind, setKind] = useState<'student' | 'staff'>('student')
    const [who, setWho] = useState('')
    const [filter, setFilter] = useState('')
    const [due, setDue] = useState(addDays(14))

    const students = useQuery({
        queryKey: ['institution-students', institutionId],
        queryFn: () =>
            graphql<{ getInstitutionStudents: Student[] }>(
                `query Students($institutionId: String!) { getInstitutionStudents(institutionId: $institutionId) { id firstName lastName studentIdNumber gradeLevel classSection } }`,
                { institutionId },
            ).then((d) => d.getInstitutionStudents),
    })
    const staff = useStaffList()

    const f = filter.trim().toLowerCase()
    const options: [string, string][] =
        kind === 'student'
            ? (students.data ?? [])
                  .filter((s) => !f || `${s.firstName} ${s.lastName} ${s.studentIdNumber}`.toLowerCase().includes(f))
                  .map((s) => [s.id, `${s.firstName} ${s.lastName} · ${s.studentIdNumber}${s.gradeLevel ? ` · ${s.gradeLevel}${s.classSection ? ` ${s.classSection}` : ''}` : ''}`])
            : ((staff.data?.staff ?? []) as Staff[]).filter((s) => !f || `${s.first_name} ${s.last_name}`.toLowerCase().includes(f)).map((s) => [s.id, `${s.first_name} ${s.last_name}`])

    const lend = useMutation({
        mutationFn: async () => {
            if (!who) throw new Error(`Pick the ${kind === 'student' ? 'student' : 'member of staff'}.`)
            if (due <= localDate()) throw new Error('The due date must be after today.')
            await graphql(CHECKOUT_BOOK, {
                input: {
                    bookId: book.id,
                    ...(kind === 'student' ? { borrowerStudentId: who } : { borrowerStaffId: who }),
                    // End of the due day on this computer's clock
                    dueDate: new Date(`${due}T23:59:59`).toISOString(),
                },
            })
            return options.find(([id]) => id === who)?.[1].split(' · ')[0] ?? 'them'
        },
        onSuccess: onDone,
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Lend {book.title}</DialogTitle>
            <DialogDescription>
                {book.availableCopies} of {book.totalCopies} on the shelf.
            </DialogDescription>
            <DialogBody>
                {lend.error && (
                    <Notice tone="error" className="mb-4">
                        {message(lend.error, 'Couldn’t lend it.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Tabs
                        value={kind}
                        onChange={(k) => {
                            setKind(k)
                            setWho('')
                        }}
                        tabs={[
                            { id: 'student', label: 'Student' },
                            { id: 'staff', label: 'Staff' },
                        ]}
                    />
                    <Field>
                        <Label>Find</Label>
                        <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={kind === 'student' ? 'Name or student number' : 'Name'} />
                    </Field>
                    <Field>
                        <Label>Borrower</Label>
                        <Select value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="">{(kind === 'student' ? students.isLoading : staff.isLoading) ? 'Loading…' : `Choose (${options.length})`}</option>
                            {options.slice(0, 200).map(([id, label]) => (
                                <option key={id} value={id}>
                                    {label}
                                </option>
                            ))}
                        </Select>
                        {options.length > 200 && <Description>Showing the first 200. Type to narrow it down.</Description>}
                    </Field>
                    <DatePicker label="Due back" name="due" value={due} onChange={(e) => setDue(e.target.value)} minDate={addDays(1)} required />
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={lend.isPending} onClick={() => lend.mutate()}>
                    {lend.isPending ? 'Lending…' : 'Lend'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function AddBookDialog({ institutionId, onClose, onDone }: { institutionId: string; onClose: () => void; onDone: (title: string) => void }) {
    const [b, setB] = useState({ title: '', authors: '', category: '', isbn: '', publisher: '', totalCopies: '1', location: '' })
    const text = (k: keyof typeof b) => (e: { target: { value: string } }) => setB((x) => ({ ...x, [k]: e.target.value }))
    const add = useMutation({
        mutationFn: async () => {
            if (!b.title.trim()) throw new Error('Enter the title.')
            const authors = b.authors.split(',').map((a) => a.trim()).filter(Boolean)
            if (!authors.length) throw new Error('Enter at least one author.')
            if (!b.category.trim()) throw new Error('Enter a subject, like Mathematics or Fiction.')
            const copies = Number(b.totalCopies)
            if (!(Number.isInteger(copies) && copies >= 1)) throw new Error('Copies must be a whole number, 1 or more.')
            await graphql(ADD_BOOK, {
                input: {
                    institutionId,
                    title: b.title.trim(),
                    authors,
                    category: b.category.trim(),
                    totalCopies: copies,
                    isbn: b.isbn.trim() || undefined,
                    publisher: b.publisher.trim() || undefined,
                    location: b.location.trim() || undefined,
                },
            })
            return b.title.trim()
        },
        onSuccess: onDone,
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Add a book</DialogTitle>
            <DialogBody>
                {add.error && (
                    <Notice tone="error" className="mb-4">
                        {message(add.error, 'Couldn’t add it.')}
                    </Notice>
                )}
                <FieldGroup>
                    <Field>
                        <Label>Title</Label>
                        <Input value={b.title} onChange={text('title')} autoFocus />
                    </Field>
                    <Field>
                        <Label>Authors</Label>
                        <Input value={b.authors} onChange={text('authors')} placeholder="Separate with commas" />
                    </Field>
                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Subject</Label>
                            <Input value={b.category} onChange={text('category')} placeholder="e.g. Mathematics" />
                        </Field>
                        <Field>
                            <Label>Copies</Label>
                            <Input type="number" min="1" value={b.totalCopies} onChange={text('totalCopies')} />
                        </Field>
                        <Field>
                            <Label>ISBN (optional)</Label>
                            <Input value={b.isbn} onChange={text('isbn')} />
                        </Field>
                        <Field>
                            <Label>Shelf (optional)</Label>
                            <Input value={b.location} onChange={text('location')} placeholder="e.g. Shelf B3" />
                        </Field>
                    </div>
                    <Field>
                        <Label>Publisher (optional)</Label>
                        <Input value={b.publisher} onChange={text('publisher')} />
                    </Field>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={add.isPending} onClick={() => add.mutate()}>
                    {add.isPending ? 'Adding…' : 'Add book'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
