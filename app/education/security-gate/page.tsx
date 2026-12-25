'use client'

/**
 * Student check-in at the gate (backend src/education/gate.rs, docs/education.md).
 *
 * Scan or type a code (a pickup pass's QR or 6-digit code, a student card, someone's Kastaem
 * pass, an admission number) or search by name. The card shows the child's photo and
 * everyone allowed to take them out now, with their photos; the guard picks who is
 * collecting. The server decides who is allowed, the same rule as the guard app: a guardian
 * the school lets collect, an authorised pickup person at an allowed time, a pickup pass for
 * today, someone a guardian approved with the approval code, or for a boarder only an
 * approved leave-out. Guardians are told by push. Fees never show here.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftEndOnRectangleIcon, ArrowRightStartOnRectangleIcon, ExclamationTriangleIcon, MagnifyingGlassIcon, QrCodeIcon } from '@heroicons/react/16/solid'
import { UserIcon } from '@heroicons/react/24/outline'
import { COLLECTOR_LABEL, gateApi, type Collector, type GateCard, type ScanResult } from '@/lib/gate-api'
import { isEducationInstitution } from '@/lib/roles'
import { Avatar } from '../../components/avatar'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { Checkbox } from '../../components/checkbox'
import { DesktopPage } from '../../components/desktop-page'
import { Input, InputGroup } from '../../components/input'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const initials = (name: string) =>
    name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
const looksLikeCode = (t: string) => /^\d{6}$/.test(t) || /^KS[PC]-/i.test(t) || t.length > 24

export default function SecurityGatePage() {
    // Any school sign-in: the server checks the Student gate permission and says so
    return <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>{() => <Gate />}</DesktopPage>
}

function Gate() {
    const qc = useQueryClient()
    const [text, setText] = useState('')
    const [term, setTerm] = useState('')
    const [scan, setScan] = useState<ScanResult | null>(null)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
    const [idChecked, setIdChecked] = useState(false)

    useEffect(() => {
        const t = setTimeout(() => setTerm(looksLikeCode(text.trim()) ? '' : text.trim()), 350)
        return () => clearTimeout(t)
    }, [text])

    const results = useQuery({ queryKey: ['gate-search', term], enabled: term.length >= 2, queryFn: () => gateApi.search(term) })

    const lookUp = useMutation({
        mutationFn: (code: string) => gateApi.scan(code),
        onSuccess: (r) => {
            setScan(r)
            setNotice(null)
            setIdChecked(false)
            setText('')
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'That code could not be checked.') }),
    })
    const open = useMutation({
        mutationFn: (studentId: string) => gateApi.card(studentId),
        onSuccess: (card) => {
            setScan({ kind: 'student', card })
            setIdChecked(false)
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t open that student.') }),
    })

    // The card the server sends back replaces the one on screen
    const replace = (card: GateCard) =>
        setScan((s) =>
            !s
                ? s
                : s.card?.studentId === card.studentId
                  ? { ...s, card }
                  : { ...s, children: s.children?.map((c) => (c.card.studentId === card.studentId ? { ...c, card } : c)) },
        )

    const checkIn = useMutation({
        mutationFn: (studentId: string) => gateApi.checkIn(studentId),
        onSuccess: (r) => {
            replace(r.card)
            setNotice({ ok: true, text: r.message })
            qc.invalidateQueries({ queryKey: ['gate-search'] })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'It wasn’t recorded. Try again, or write it in the gate book.') }),
    })
    const checkOut = useMutation({
        mutationFn: ({ studentId, kind, id }: { studentId: string; kind: Collector['kind'] | 'self'; id?: string | null }) =>
            gateApi.checkOut(studentId, { kind, id, idChecked }),
        onSuccess: (r) => {
            replace(r.card)
            setNotice({ ok: true, text: r.message })
            qc.invalidateQueries({ queryKey: ['gate-search'] })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'It wasn’t recorded. Try again, or write it in the gate book.') }),
    })
    const busy = checkIn.isPending || checkOut.isPending

    const submit = () => {
        const t = text.trim()
        if (t) lookUp.mutate(t)
    }

    return (
        <div className="space-y-6">
            <PageHeader title="Student check-in" description="Scan a student card or pickup pass, or find a student, and record them arriving and leaving." />

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-5">
                <Panel className="lg:col-span-2">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault()
                            submit()
                        }}
                    >
                        <InputGroup>
                            <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                            <Input
                                autoFocus
                                type="search"
                                placeholder="Name, admission no., pickup code or card scan"
                                value={text}
                                onChange={(e) => setText(e.target.value)}
                                aria-label="Find a student or scan a code"
                            />
                        </InputGroup>
                        <p className="mt-2 text-xs text-ink-faint">A USB scanner types the code here; Enter looks it up.</p>
                    </form>
                    <div className="mt-4">
                        {lookUp.isPending ? (
                            <LoadingRows rows={2} />
                        ) : term.length < 2 ? (
                            <p className="text-sm text-ink-muted">Type at least two letters, or scan.</p>
                        ) : results.error ? (
                            <Notice tone="error">{message(results.error, 'Search didn’t work.')}</Notice>
                        ) : results.isLoading ? (
                            <LoadingRows rows={3} />
                        ) : !results.data?.length ? (
                            <p className="text-sm text-ink-muted">No student matches “{term}”. Press Enter to look it up as a code.</p>
                        ) : (
                            <ul className="-mx-2 space-y-1">
                                {results.data.map((r) => (
                                    <li key={r.studentId}>
                                        <button
                                            type="button"
                                            onClick={() => open.mutate(r.studentId)}
                                            className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-canvas ${scan?.card?.studentId === r.studentId ? 'bg-primary-soft' : ''}`}
                                        >
                                            <Avatar src={r.photoUrl} initials={initials(r.name)} className="size-9 bg-primary-soft text-primary" />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate font-medium text-ink">{r.name}</span>
                                                <span className="block text-xs text-ink-faint">
                                                    {r.admissionNo}
                                                    {r.class && ` · ${r.class}`}
                                                    {r.isBoarder && ' · Boarder'}
                                                </span>
                                            </span>
                                            <StatusBadge status={r.status} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Panel>

                <div className="space-y-6 lg:col-span-3">
                    {!scan ? (
                        <Panel>
                            <EmptyState icon={UserIcon} title="Scan or find a student" text="Their photo, who may collect them, and whether they’re in school show here." />
                        </Panel>
                    ) : (
                        <>
                            {scan.kind === 'pass' && (
                                <Notice tone={scan.passProblem ? 'error' : 'success'}>
                                    <span className="flex items-center gap-2">
                                        <QrCodeIcon className="size-4" />
                                        {scan.passProblem ?? 'A pickup pass for today. Check the holder’s ID, then let the child out with the pass.'}
                                    </span>
                                </Notice>
                            )}
                            {scan.person && (
                                <Panel>
                                    <div className="flex items-center gap-4">
                                        <Avatar src={scan.person.photoUrl} initials={initials(scan.person.name)} className="size-20 bg-primary-soft text-2xl text-primary" />
                                        <div>
                                            <h2 className="font-display text-xl font-semibold text-ink">{scan.person.name}</h2>
                                            <p className="text-sm text-ink-muted">Check their face matches the photo. They may collect:</p>
                                        </div>
                                    </div>
                                </Panel>
                            )}
                            {scan.children?.map((c) => (
                                <Panel key={c.card.studentId}>
                                    <CardHead card={c.card} />
                                    {c.card.blocked && <p className="mt-3 text-sm text-danger">{c.card.blocked}</p>}
                                    <Button
                                        className="btn-primary mt-4 w-full"
                                        disabled={busy || !c.card.canLeave || c.card.status === 'left'}
                                        onClick={() => checkOut.mutate({ studentId: c.card.studentId, kind: c.collector.kind, id: c.collector.id })}
                                    >
                                        Let {c.card.firstName} out with {scan.person?.name.split(' ')[0]}
                                    </Button>
                                </Panel>
                            ))}
                            {scan.card && (
                                <StudentCard
                                    card={scan.card}
                                    passId={scan.passId}
                                    busy={busy}
                                    idChecked={idChecked}
                                    setIdChecked={setIdChecked}
                                    onIn={() => checkIn.mutate(scan.card!.studentId)}
                                    onOut={(kind, id) => checkOut.mutate({ studentId: scan.card!.studentId, kind, id })}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}

function StatusBadge({ status }: { status: GateCard['status'] }) {
    return status === 'in' ? <Badge color="green">In</Badge> : status === 'left' ? <Badge color="amber">Left</Badge> : <Badge color="zinc">Not in</Badge>
}

function CardHead({ card: s }: { card: GateCard }) {
    return (
        <div className="flex items-start gap-4">
            <Avatar src={s.photoUrl} initials={initials(s.name)} className="size-20 bg-primary-soft text-2xl text-primary" />
            <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl font-semibold text-ink">{s.name}</h2>
                <p className="text-sm text-ink-muted">
                    {s.admissionNo}
                    {s.class && ` · ${s.class}`}
                    {s.isBoarder && ' · Boarder'}
                </p>
                <p className="mt-2 text-sm">
                    <StatusBadge status={s.status} />
                    <span className="ml-2 text-ink-faint">
                        {s.status === 'in' ? `Arrived ${s.inAt}` : s.status === 'left' ? `Left at ${s.outAt}${s.collectedBy ? ` with ${s.collectedBy}` : ''}` : 'Hasn’t come through the gate today'}
                    </span>
                </p>
            </div>
        </div>
    )
}

function StudentCard({
    card: s,
    passId,
    busy,
    idChecked,
    setIdChecked,
    onIn,
    onOut,
}: {
    card: GateCard
    passId?: string
    busy: boolean
    idChecked: boolean
    setIdChecked: (v: boolean) => void
    onIn: () => void
    onOut: (kind: Collector['kind'] | 'self', id?: string | null) => void
}) {
    // The scanned pass first
    const collectors = [...s.collectors].sort((a, b) => Number(b.kind === 'pass' && b.id === passId) - Number(a.kind === 'pass' && a.id === passId))
    return (
        <>
            <Panel>
                <CardHead card={s} />
                {s.status !== 'in' && s.status !== 'left' && (
                    <Button className="btn-primary mt-6 w-full" disabled={busy} onClick={onIn}>
                        <ArrowRightStartOnRectangleIcon data-slot="icon" className="size-4" />
                        Check {s.firstName} in
                    </Button>
                )}
            </Panel>

            {s.medical && (
                <Notice tone="attention">
                    <span className="flex items-start gap-2">
                        <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" />
                        <span>{[s.medical.allergies && `Allergies: ${s.medical.allergies}`, s.medical.emergencyNotes].filter(Boolean).join('. ') || 'Has medical notes.'}</span>
                    </span>
                </Notice>
            )}

            {s.status !== 'left' && (
                <Panel title={s.mustBeCollected ? `Who may take ${s.firstName} out` : `${s.firstName} may leave alone, or with`}>
                    {s.blocked && <p className="mb-4 rounded-lg bg-danger/10 p-3 text-sm text-danger">{s.blocked}</p>}
                    {collectors.length ? (
                        <ul className="divide-y divide-line-soft">
                            {collectors.map((c) => (
                                <li key={`${c.kind}-${c.id}`} className={`flex items-center gap-4 py-3 first:pt-0 last:pb-0 ${c.kind === 'pass' && c.id === passId ? 'rounded-lg bg-primary-soft px-2' : ''}`}>
                                    <Avatar src={c.photoUrl} initials={initials(c.name)} className="size-14 bg-canvas text-ink-muted" />
                                    <div className="min-w-0 flex-1 text-sm">
                                        <p className="font-medium text-ink">{c.name}</p>
                                        <p className="text-ink-muted">{[COLLECTOR_LABEL[c.kind], c.relationship, c.phone].filter(Boolean).join(' · ')}</p>
                                        {(c.idNumber || c.vehicle) && <p className="text-ink-faint">{[c.idNumber && `ID ${c.idNumber}`, c.vehicle && `Vehicle ${c.vehicle}`].filter(Boolean).join(' · ')}</p>}
                                        {c.note && <p className={c.allowedNow ? 'text-ink-faint' : 'text-danger'}>{c.note}</p>}
                                    </div>
                                    <Button outline disabled={busy || !s.canLeave || !c.allowedNow} onClick={() => onOut(c.kind, c.id)}>
                                        <ArrowLeftEndOnRectangleIcon data-slot="icon" className="size-4" />
                                        Let out
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-sm text-ink-muted">Nobody is on {s.firstName}’s list. A guardian can send a pickup pass from the app.</p>
                    )}
                    <label className="mt-4 flex items-center gap-2 text-sm text-ink">
                        <Checkbox checked={idChecked} onChange={setIdChecked} />I checked their ID
                    </label>
                    {!s.mustBeCollected && s.canLeave && (
                        <Button plain className="mt-3" disabled={busy} onClick={() => onOut('self')}>
                            {s.firstName} is leaving alone
                        </Button>
                    )}
                </Panel>
            )}
        </>
    )
}
