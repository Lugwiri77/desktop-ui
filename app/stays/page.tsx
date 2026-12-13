'use client'

/**
 * Places to stay, for hosts (terms §13; backend src/stays/host.rs). Bookings and check-ins
 * for everyone at the business; listings for administrators. Kastaem switches stays on for
 * a business and reviews each listing before guests can find it.
 */

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AccountType } from '@/lib/roles'
import {
    type Booking,
    type Cancellation,
    type HostStatus,
    type Listing,
    type ListingInput,
    kes,
    LISTING_STATUS,
    REPORT_REASON_LABELS,
    staysApi,
} from '@/lib/stays-api'
import { usePhoto } from '@/components/door/PassHolderCard'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'

type View = 'bookings' | 'listings' | 'earnings'
type BookingView = 'requests' | 'upcoming' | 'current' | 'past'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })
const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

export default function StaysPage() {
    return (
        <DesktopPage allow={(u) => u.accountType === AccountType.Business} elsewhere="/dashboard">
            {() => <Stays />}
        </DesktopPage>
    )
}

function Stays() {
    const status = useQuery({ queryKey: ['stays', 'status'], queryFn: staysApi.status })
    const [view, setView] = useState<View>('bookings')
    const s = status.data
    return (
        <div className="space-y-6">
            <PageHeader
                title="Places to stay"
                description="Rooms and homes guests book by the night in the Kastaem apps. Guests pay Kastaem; you check them in by scanning their identity pass, and Kastaem pays you after check-in."
            />
            {status.isLoading && <LoadingRows />}
            {status.error && <Notice tone="error">{msg(status.error)}</Notice>}
            {s && !s.enabled && (
                <Notice tone="attention">
                    Places to stay aren&apos;t switched on for {s.businessName} yet. Kastaem first checks that your business may rent places out. Ask Kastaem
                    support to switch them on.
                </Notice>
            )}
            {s?.enabled && (
                <>
                    <Tabs<View>
                        tabs={[
                            { id: 'bookings', label: 'Bookings' },
                            { id: 'listings', label: 'Listings' },
                            { id: 'earnings', label: 'Earnings' },
                        ]}
                        value={view}
                        onChange={setView}
                    />
                    {view === 'bookings' && <Bookings status={s} />}
                    {view === 'listings' && <Listings status={s} />}
                    {view === 'earnings' && <EarningsView status={s} />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------------

const BOOKING_COLOR: Record<string, 'zinc' | 'amber' | 'green' | 'red' | 'blue' | 'sky'> = {
    requested: 'amber',
    awaiting_payment: 'sky',
    confirmed: 'green',
    checked_in: 'blue',
    completed: 'zinc',
    declined: 'red',
    expired: 'zinc',
    cancelled: 'red',
}

function Bookings({ status }: { status: HostStatus }) {
    const [view, setView] = useState<BookingView>('requests')
    const [open, setOpen] = useState<string | null>(null)
    const list = useQuery({ queryKey: ['stays', 'bookings', view], queryFn: () => staysApi.bookings(view), refetchInterval: 30_000 })
    return (
        <Panel>
            <div className="mb-4">
                <Tabs<BookingView>
                    tabs={[
                        { id: 'requests', label: 'Requests' },
                        { id: 'upcoming', label: 'Upcoming' },
                        { id: 'current', label: 'Arriving and staying' },
                        { id: 'past', label: 'Past' },
                    ]}
                    value={view}
                    onChange={setView}
                />
            </div>
            {view === 'requests' && (
                <p className="mb-3 text-sm text-zinc-500">Answer each request within {status.hostReplyHours} hours, or it expires. Guests pay once you accept.</p>
            )}
            {list.isLoading && <LoadingRows />}
            {list.error && <Notice tone="error">{msg(list.error)}</Notice>}
            {list.data && list.data.length === 0 && <EmptyState title="Nothing here" text="Bookings show here as guests make them." />}
            {list.data && list.data.length > 0 && (
                <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-zinc-500">
                        <tr>
                            <th className="py-2">Guest</th>
                            <th>Place</th>
                            <th>Dates</th>
                            <th>Guests</th>
                            <th>You get</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {list.data.map((b) => (
                            <tr key={b.id} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50" onClick={() => setOpen(b.id)}>
                                <td className="py-2.5">
                                    <div className="font-medium text-zinc-900 dark:text-white">{b.guest.name}</div>
                                    <div className="text-xs text-zinc-500">{b.code}</div>
                                </td>
                                <td>{b.listing.title}</td>
                                <td>
                                    {day(b.checkIn)} → {day(b.checkOut)} <span className="text-zinc-500">({b.nights} night{b.nights === 1 ? '' : 's'})</span>
                                </td>
                                <td>{b.guests}</td>
                                <td>{kes(b.hostShareKes)}</td>
                                <td>
                                    <Badge color={BOOKING_COLOR[b.status]}>{b.statusText}</Badge>
                                    {b.status === 'requested' && b.respondBy && <div className="mt-0.5 text-xs text-zinc-500">Answer by {when(b.respondBy)}</div>}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {open && <BookingDialog id={open} status={status} onClose={() => setOpen(null)} />}
        </Panel>
    )
}

function GuestPhoto({ url, name }: { url: string | null; name: string }) {
    const src = usePhoto(url)
    return src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={`Photo of ${name}`} className="size-24 rounded-full border-4 border-white object-cover shadow" />
    ) : (
        <div className="flex size-24 items-center justify-center rounded-full bg-zinc-200 text-xs text-zinc-500 dark:bg-zinc-800">No photo</div>
    )
}

function BookingDialog({ id, status, onClose }: { id: string; status: HostStatus; onClose: () => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: ['stays', 'booking', id], queryFn: () => staysApi.booking(id) })
    const [error, setError] = useState<string | null>(null)
    const [done, setDone] = useState<string | null>(null)
    const [mode, setMode] = useState<null | 'decline' | 'cancel' | 'report' | 'review'>(null)
    const [text, setText] = useState('')
    const [reason, setReason] = useState(status.hostReportReasons[0] ?? 'other')
    const [rating, setRating] = useState(5)
    const [code, setCode] = useState('')
    const scanRef = useRef<HTMLInputElement>(null)

    const act = useMutation({
        mutationFn: async (fn: () => Promise<unknown>) => fn(),
        onMutate: () => {
            setError(null)
            setDone(null)
        },
        onSuccess: (r) => {
            const checkIn = r && typeof r === 'object' && 'message' in r ? (r as { message: string }).message : null
            setDone(checkIn)
            setMode(null)
            setText('')
            setCode('')
            qc.invalidateQueries({ queryKey: ['stays'] })
        },
        onError: (e) => setError(msg(e)),
    })

    const b = q.data
    useEffect(() => {
        if (b?.canCheckIn) scanRef.current?.focus()
    }, [b?.canCheckIn])

    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{b ? `${b.guest.name} · ${b.code}` : 'Booking'}</DialogTitle>
            <DialogBody className="space-y-4">
                {q.isLoading && <LoadingRows />}
                {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
                {error && <Notice tone="error">{error}</Notice>}
                {done && <Notice tone="success">{done}</Notice>}
                {b && (
                    <>
                        <div className="flex gap-4">
                            <GuestPhoto url={b.guest.photoUrl} name={b.guest.name} />
                            <div className="text-sm">
                                <p className="text-lg font-semibold text-zinc-900 dark:text-white">{b.guest.name}</p>
                                <p className="text-zinc-500">@{b.guest.username}{b.guest.phone ? ` · ${b.guest.phone}` : ''}</p>
                                <p className="mt-1">{b.guest.idChecked ? 'ID checked by Kastaem' : 'ID not checked by Kastaem'}</p>
                                <p className="mt-2">
                                    <Badge color={BOOKING_COLOR[b.status]}>{b.statusText}</Badge>
                                </p>
                            </div>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                            <dt className="text-zinc-500">Place</dt>
                            <dd>{b.listing.title}</dd>
                            <dt className="text-zinc-500">Dates</dt>
                            <dd>
                                {day(b.checkIn)} from {b.checkInFrom} → {day(b.checkOut)} by {b.checkOutBy} ({b.nights} night{b.nights === 1 ? '' : 's'})
                            </dd>
                            <dt className="text-zinc-500">Guests</dt>
                            <dd>{b.guests}</dd>
                            <dt className="text-zinc-500">Guest pays</dt>
                            <dd>{kes(b.price.totalKes)}</dd>
                            <dt className="text-zinc-500">You get</dt>
                            <dd>{kes(b.hostShareKes)} (after Kastaem&apos;s {status.hostCommissionPercent}%)</dd>
                            {b.paidAt && (
                                <>
                                    <dt className="text-zinc-500">Paid</dt>
                                    <dd>
                                        {when(b.paidAt)} {b.mpesaReceipt && `· M-Pesa ${b.mpesaReceipt}`}
                                    </dd>
                                </>
                            )}
                            {b.checkedInAt && (
                                <>
                                    <dt className="text-zinc-500">Checked in</dt>
                                    <dd>{when(b.checkedInAt)}</dd>
                                </>
                            )}
                            {(b.cancelReason || b.declineReason) && (
                                <>
                                    <dt className="text-zinc-500">Reason</dt>
                                    <dd>{b.cancelReason || b.declineReason}</dd>
                                </>
                            )}
                        </dl>
                        {b.note && <Notice>Guest&apos;s note: {b.note}</Notice>}

                        {b.canCheckIn && (
                            <form
                                className="rounded-xl bg-primary-soft p-4"
                                onSubmit={(e) => {
                                    e.preventDefault()
                                    if (code.trim()) act.mutate(() => staysApi.checkIn(b.id, code.trim()))
                                }}
                            >
                                <p className="mb-2 text-sm font-semibold">Check in: scan the guest&apos;s identity pass</p>
                                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">
                                    Ask them to open their pass in the Kastaem app and scan it with the desk scanner. Then check their face against the photo above.
                                </p>
                                <Input ref={scanRef} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan the pass (or paste its code)" autoComplete="off" />
                            </form>
                        )}

                        {b.guestReport && <ReportBox who="The guest" r={b.guestReport} />}
                        {b.hostReport && <ReportBox who="You" r={b.hostReport} />}
                        {b.reviews?.byGuest && b.reviews.guestReviewVisible && (
                            <Notice>
                                Guest&apos;s review: {'★'.repeat(b.reviews.byGuest.rating)} {b.reviews.byGuest.comment}
                            </Notice>
                        )}
                        {b.reviews?.byHost && <Notice>Your review of the guest: {'★'.repeat(b.reviews.byHost.rating)} {b.reviews.byHost.comment}</Notice>}

                        {mode && (
                            <div className="space-y-3 rounded-xl ring-1 ring-zinc-200 p-4 dark:ring-zinc-700">
                                {mode === 'report' && (
                                    <Select value={reason} onChange={(e) => setReason(e.target.value)}>
                                        {status.hostReportReasons.map((r) => (
                                            <option key={r} value={r}>
                                                {REPORT_REASON_LABELS[r] ?? r}
                                            </option>
                                        ))}
                                    </Select>
                                )}
                                {mode === 'review' && (
                                    <Select value={String(rating)} onChange={(e) => setRating(Number(e.target.value))}>
                                        {[5, 4, 3, 2, 1].map((n) => (
                                            <option key={n} value={n}>
                                                {'★'.repeat(n)} ({n})
                                            </option>
                                        ))}
                                    </Select>
                                )}
                                <Textarea
                                    value={text}
                                    onChange={(e) => setText(e.target.value)}
                                    rows={3}
                                    placeholder={
                                        mode === 'decline'
                                            ? 'Why (optional; the guest sees it)'
                                            : mode === 'cancel'
                                              ? 'Why you are cancelling (the guest sees it). They get everything back.'
                                              : mode === 'report'
                                                ? 'What happened'
                                                : 'A few words about the guest (optional)'
                                    }
                                />
                                <div className="flex gap-2">
                                    <Button
                                        color={mode === 'cancel' || mode === 'decline' ? 'red' : 'dark/zinc'}
                                        disabled={act.isPending}
                                        onClick={() =>
                                            act.mutate(() =>
                                                mode === 'decline'
                                                    ? staysApi.decline(b.id, text)
                                                    : mode === 'cancel'
                                                      ? staysApi.cancel(b.id, text)
                                                      : mode === 'report'
                                                        ? staysApi.report(b.id, reason, text)
                                                        : staysApi.review(b.id, rating, text),
                                            )
                                        }
                                    >
                                        {mode === 'decline' ? 'Decline request' : mode === 'cancel' ? 'Cancel booking' : mode === 'report' ? 'Send report' : 'Post review'}
                                    </Button>
                                    <Button plain onClick={() => setMode(null)}>
                                        Back
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </DialogBody>
            <DialogActions>
                {b?.canAccept && (
                    <>
                        <Button outline onClick={() => setMode('decline')}>
                            Decline
                        </Button>
                        <Button color="green" disabled={act.isPending} onClick={() => act.mutate(() => staysApi.accept(b.id))}>
                            Accept
                        </Button>
                    </>
                )}
                {b?.canMarkNoShow && (
                    <Button
                        outline
                        disabled={act.isPending}
                        onClick={() => {
                            if (confirm('Mark that the guest never arrived? The stay closes and the cancellation rule decides the refund.'))
                                act.mutate(() => staysApi.noShow(b.id))
                        }}
                    >
                        Guest didn&apos;t arrive
                    </Button>
                )}
                {b?.canReport && (
                    <Button outline onClick={() => setMode('report')}>
                        Report a problem
                    </Button>
                )}
                {b?.canReview && (
                    <Button outline onClick={() => setMode('review')}>
                        Review the guest
                    </Button>
                )}
                {b?.canCancel && !b.canAccept && (
                    <Button outline onClick={() => setMode('cancel')}>
                        Cancel booking
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ReportBox({ who, r }: { who: string; r: NonNullable<Booking['guestReport']> }) {
    return (
        <Notice tone={r.status === 'open' ? 'attention' : 'info'}>
            {who} reported: {REPORT_REASON_LABELS[r.reason] ?? r.reason}
            {r.details ? ` — ${r.details}` : ''}.{' '}
            {r.status === 'open'
                ? 'Kastaem support is looking into it; payment for this stay is held until then.'
                : `Kastaem decided: ${r.resolution}${r.refundKes ? ` (${kes(r.refundKes)} refunded to the guest)` : ''}`}
        </Notice>
    )
}

// ---------------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------------

function Cover({ url }: { url: string | null | undefined }) {
    const src = usePhoto(url ?? null)
    return src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
    ) : (
        <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-zinc-100 text-sm text-zinc-400 dark:bg-zinc-800">No photo yet</div>
    )
}

function Listings({ status }: { status: HostStatus }) {
    const list = useQuery({ queryKey: ['stays', 'listings'], queryFn: staysApi.listings })
    const [open, setOpen] = useState<string | 'new' | null>(null)
    return (
        <Panel
            title="Your places"
            actions={
                status.canManageListings ? (
                    <Button color="dark/zinc" onClick={() => setOpen('new')}>
                        New listing
                    </Button>
                ) : undefined
            }
        >
            {!status.canManageListings && <p className="mb-3 text-sm text-zinc-500">Your administrators manage listings. You can close dates on the calendar.</p>}
            {list.isLoading && <LoadingRows />}
            {list.error && <Notice tone="error">{msg(list.error)}</Notice>}
            {list.data?.length === 0 && <EmptyState title="No listings yet" text="Add a room or home, with at least 3 photos, and send it to Kastaem to review." />}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.data?.map((l) => (
                    <button key={l.id} type="button" onClick={() => setOpen(l.id)} className="rounded-xl p-2 text-left ring-1 ring-zinc-200 hover:ring-zinc-400 dark:ring-zinc-700">
                        <Cover url={l.photos[0]?.url} />
                        <div className="mt-2 flex items-start justify-between gap-2">
                            <div>
                                <p className="font-medium text-zinc-900 dark:text-white">{l.title}</p>
                                <p className="text-sm text-zinc-500">
                                    {l.area ? `${l.area}, ` : ''}
                                    {l.city} · {kes(l.nightlyPriceKes)} a night
                                </p>
                            </div>
                            <Badge color={LISTING_STATUS[l.status].color}>{LISTING_STATUS[l.status].label}</Badge>
                        </div>
                        {(l.requests > 0 || l.upcomingBookings > 0) && (
                            <p className="mt-1 text-xs text-zinc-500">
                                {l.requests} request{l.requests === 1 ? '' : 's'} · {l.upcomingBookings} booked
                            </p>
                        )}
                    </button>
                ))}
            </div>
            {open && <ListingDialog id={open === 'new' ? null : open} status={status} onClose={() => setOpen(null)} onCreated={(id) => setOpen(id)} />}
        </Panel>
    )
}

const BLANK: ListingInput = {
    title: '',
    description: '',
    kind: 'apartment',
    address: '',
    area: '',
    city: '',
    county: '',
    latitude: null,
    longitude: null,
    maxGuests: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    amenities: [],
    houseRules: '',
    checkInFrom: '14:00',
    checkOutBy: '10:00',
    nightlyPriceKes: 3000,
    cleaningFeeKes: 0,
    minNights: 1,
    maxNights: 30,
    instantBook: false,
    cancellation: 'moderate',
}

function toInput(l: Listing): ListingInput {
    const { title, description, kind, address, area, city, county, latitude, longitude, maxGuests, bedrooms, beds, bathrooms, amenities, houseRules, checkInFrom, checkOutBy, nightlyPriceKes, cleaningFeeKes, minNights, maxNights, instantBook, cancellation, unitId } = l
    return {
        title, description, kind, address, area, city, county, latitude, longitude, maxGuests, bedrooms, beds,
        bathrooms: Number(bathrooms), amenities, houseRules, checkInFrom, checkOutBy,
        nightlyPriceKes: Number(nightlyPriceKes), cleaningFeeKes: Number(cleaningFeeKes), minNights, maxNights, instantBook, cancellation, unitId,
    }
}

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
    return (
        <label className={wide ? 'col-span-2 block text-sm' : 'block text-sm'}>
            <span className="font-medium text-zinc-900 dark:text-white">{label}</span>
            {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
            <div className="mt-1">{children}</div>
        </label>
    )
}

function ListingDialog({ id, status, onClose, onCreated }: { id: string | null; status: HostStatus; onClose: () => void; onCreated: (id: string) => void }) {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: ['stays', 'listing', id], queryFn: () => staysApi.listing(id!), enabled: !!id })
    const l = q.data
    const [form, setForm] = useState<ListingInput>(BLANK)
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [block, setBlock] = useState({ startsOn: '', endsOn: '', note: '' })
    const fileRef = useRef<HTMLInputElement>(null)
    const admin = status.canManageListings
    useEffect(() => {
        if (l) setForm(toInput(l))
    }, [l])
    const set = <K extends keyof ListingInput>(k: K, v: ListingInput[K]) => setForm((f) => ({ ...f, [k]: v }))
    const num = (k: keyof ListingInput) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, (e.target.value === '' ? null : Number(e.target.value)) as never)

    const run = useMutation({
        mutationFn: async (fn: () => Promise<Listing | unknown>) => fn(),
        onMutate: () => {
            setError(null)
            setNotice(null)
        },
        onSuccess: (r) => {
            qc.invalidateQueries({ queryKey: ['stays'] })
            const listing = r as Listing | undefined
            if (listing?.notice) setNotice(listing.notice)
            if (!id && listing?.id) onCreated(listing.id)
        },
        onError: (e) => setError(msg(e)),
    })

    const save = () => run.mutate(() => (id ? staysApi.update(id, { ...form, photos: l?.photos.map((p) => p.key) }) : staysApi.create(form)))
    const movePhoto = (i: number, by: number) => {
        if (!l || !id) return
        const keys = l.photos.map((p) => p.key)
        const j = i + by
        if (j < 0 || j >= keys.length) return
        ;[keys[i], keys[j]] = [keys[j], keys[i]]
        run.mutate(() => staysApi.update(id, { ...toInput(l), photos: keys }))
    }
    const removePhoto = (key: string) => {
        if (!l || !id) return
        run.mutate(() => staysApi.update(id, { ...toInput(l), photos: l.photos.map((p) => p.key).filter((k) => k !== key) }))
    }

    return (
        <Dialog open onClose={onClose} size="5xl">
            <DialogTitle>
                {id ? form.title || 'Listing' : 'New listing'}{' '}
                {l && <Badge color={LISTING_STATUS[l.status].color}>{LISTING_STATUS[l.status].label}</Badge>}
            </DialogTitle>
            <DialogBody className="space-y-5">
                {error && <Notice tone="error">{error}</Notice>}
                {notice && <Notice tone="attention">{notice}</Notice>}
                {l?.status === 'rejected' && l.reviewNote && <Notice tone="attention">Kastaem asked for changes: {l.reviewNote}</Notice>}
                {l?.status === 'pending_review' && <Notice>Kastaem is reviewing this listing, usually within a day. Guests can&apos;t find it until then.</Notice>}

                {id && l && (
                    <section>
                        <h3 className="mb-2 font-semibold">Photos</h3>
                        <p className="mb-2 text-sm text-zinc-500">At least 3. The first is the cover. Location and camera details are removed from uploads.</p>
                        <div className="grid grid-cols-3 gap-3 md:grid-cols-5">
                            {l.photos.map((p, i) => (
                                <div key={p.key} className="space-y-1">
                                    <Cover url={p.url} />
                                    {admin && (
                                        <div className="flex justify-between text-xs">
                                            <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0}>
                                                ←
                                            </button>
                                            <button type="button" className="text-danger" onClick={() => removePhoto(p.key)}>
                                                Remove
                                            </button>
                                            <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === l.photos.length - 1}>
                                                →
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                        {admin && (
                            <>
                                <input
                                    ref={fileRef}
                                    type="file"
                                    accept="image/*"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                        const files = Array.from(e.target.files ?? [])
                                        e.target.value = ''
                                        run.mutate(async () => {
                                            let last: Listing | undefined
                                            for (const f of files) last = await staysApi.uploadPhoto(id, f)
                                            return last
                                        })
                                    }}
                                />
                                <Button outline className="mt-3" disabled={run.isPending} onClick={() => fileRef.current?.click()}>
                                    {run.isPending ? 'Working…' : 'Add photos'}
                                </Button>
                            </>
                        )}
                    </section>
                )}

                <fieldset disabled={!admin} className="grid grid-cols-2 gap-4">
                    <Field label="Title" wide>
                        <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Garden flat in Kilimani" />
                    </Field>
                    <Field label="Description" hint="What guests should know: the space, the area, getting there. At least 50 characters." wide>
                        <Textarea rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} />
                    </Field>
                    <Field label="Kind of place">
                        <Select value={form.kind} onChange={(e) => set('kind', e.target.value as ListingInput['kind'])}>
                            <option value="room">A room</option>
                            <option value="apartment">An apartment</option>
                            <option value="house">A whole house</option>
                            <option value="other">Something else</option>
                        </Select>
                    </Field>
                    <Field label="Sleeps (guests)">
                        <Input type="number" min={1} max={50} value={form.maxGuests} onChange={num('maxGuests')} />
                    </Field>
                    <Field label="Bedrooms">
                        <Input type="number" min={0} value={form.bedrooms} onChange={num('bedrooms')} />
                    </Field>
                    <Field label="Beds">
                        <Input type="number" min={0} value={form.beds} onChange={num('beds')} />
                    </Field>
                    <Field label="Bathrooms">
                        <Input type="number" min={0} step={0.5} value={form.bathrooms} onChange={num('bathrooms')} />
                    </Field>
                    <Field label="Area" hint="Shown before booking, e.g. Kilimani">
                        <Input value={form.area} onChange={(e) => set('area', e.target.value)} />
                    </Field>
                    <Field label="Town or city">
                        <Input value={form.city} onChange={(e) => set('city', e.target.value)} />
                    </Field>
                    <Field label="County">
                        <Input value={form.county ?? ''} onChange={(e) => set('county', e.target.value)} />
                    </Field>
                    <Field label="Address" hint="Given to guests only once they've paid" wide>
                        <Input value={form.address} onChange={(e) => set('address', e.target.value)} />
                    </Field>
                    <Field label="Latitude" hint="For the map and search nearby (optional)">
                        <Input type="number" step="any" value={form.latitude ?? ''} onChange={num('latitude')} />
                    </Field>
                    <Field label="Longitude">
                        <Input type="number" step="any" value={form.longitude ?? ''} onChange={num('longitude')} />
                    </Field>
                    <Field label="Price a night (KES)">
                        <Input type="number" min={100} value={form.nightlyPriceKes} onChange={num('nightlyPriceKes')} />
                    </Field>
                    <Field label="Cleaning fee (KES, once per stay)">
                        <Input type="number" min={0} value={form.cleaningFeeKes} onChange={num('cleaningFeeKes')} />
                    </Field>
                    <Field label="Fewest nights">
                        <Input type="number" min={1} max={90} value={form.minNights} onChange={num('minNights')} />
                    </Field>
                    <Field label="Most nights">
                        <Input type="number" min={1} max={90} value={form.maxNights} onChange={num('maxNights')} />
                    </Field>
                    <Field label="Check-in from">
                        <Input type="time" value={form.checkInFrom} onChange={(e) => set('checkInFrom', e.target.value)} />
                    </Field>
                    <Field label="Check-out by">
                        <Input type="time" value={form.checkOutBy} onChange={(e) => set('checkOutBy', e.target.value)} />
                    </Field>
                    <Field label="Cancellation" hint={status.cancellationRules.find((r) => r.key === form.cancellation)?.rule} wide>
                        <Select value={form.cancellation} onChange={(e) => set('cancellation', e.target.value as Cancellation)}>
                            <option value="flexible">Flexible</option>
                            <option value="moderate">Moderate</option>
                            <option value="strict">Strict</option>
                        </Select>
                    </Field>
                    <label className="col-span-2 flex items-start gap-3 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                        <input type="checkbox" className="mt-1" checked={form.instantBook} onChange={(e) => set('instantBook', e.target.checked)} />
                        <span>
                            <span className="font-medium text-zinc-900 dark:text-white">Instant book</span>
                            <span className="mt-0.5 block text-zinc-500">Guests book and pay without waiting for you to accept. Keep the calendar up to date.</span>
                        </span>
                    </label>
                    <Field label="What's there" wide>
                        <div className="flex flex-wrap gap-2">
                            {status.amenities.map((a) => {
                                const on = form.amenities.includes(a.key)
                                return (
                                    <button
                                        type="button"
                                        key={a.key}
                                        onClick={() => set('amenities', on ? form.amenities.filter((k) => k !== a.key) : [...form.amenities, a.key])}
                                        className={`rounded-full px-3 py-1 text-sm ring-1 ${on ? 'bg-primary text-white ring-primary' : 'ring-zinc-300 dark:ring-zinc-600'}`}
                                    >
                                        {a.label}
                                    </button>
                                )
                            })}
                        </div>
                    </Field>
                    <Field label="House rules" wide>
                        <Textarea rows={3} value={form.houseRules} onChange={(e) => set('houseRules', e.target.value)} placeholder="No parties. No smoking indoors. Quiet after 10 pm." />
                    </Field>
                </fieldset>
                <p className="text-sm text-zinc-500">
                    Guests pay your price plus Kastaem&apos;s {status.guestFeePercent}% service fee. Kastaem keeps {status.hostCommissionPercent}% of your price and pays you the rest{' '}
                    {status.releaseAfterHours} hours after check-in.
                </p>

                {id && l && (
                    <section>
                        <h3 className="mb-2 font-semibold">Calendar</h3>
                        <ul className="mb-3 space-y-1 text-sm">
                            {l.bookings?.map((b) => (
                                <li key={b.id}>
                                    {day(b.checkIn)} → {day(b.checkOut)}: {b.guestName} ({b.code}, {b.status.replace('_', ' ')})
                                </li>
                            ))}
                            {l.blocks?.map((k) => (
                                <li key={k.id} className="flex items-center gap-2">
                                    {day(k.startsOn)} → {day(k.endsOn)}: closed{k.note ? ` (${k.note})` : ''}
                                    <button type="button" className="text-xs text-danger" onClick={() => run.mutate(() => staysApi.unblock(l.id, k.id))}>
                                        Open again
                                    </button>
                                </li>
                            ))}
                            {!l.bookings?.length && !l.blocks?.length && <li className="text-zinc-500">No bookings or closed dates.</li>}
                        </ul>
                        <div className="flex flex-wrap items-end gap-2">
                            <Field label="Close from">
                                <Input type="date" value={block.startsOn} onChange={(e) => setBlock({ ...block, startsOn: e.target.value })} />
                            </Field>
                            <Field label="Open again on">
                                <Input type="date" value={block.endsOn} onChange={(e) => setBlock({ ...block, endsOn: e.target.value })} />
                            </Field>
                            <Field label="Note">
                                <Input value={block.note} onChange={(e) => setBlock({ ...block, note: e.target.value })} placeholder="Repairs" />
                            </Field>
                            <Button
                                outline
                                disabled={!block.startsOn || !block.endsOn || run.isPending}
                                onClick={() => run.mutate(async () => {
                                    const r = await staysApi.block(l.id, block.startsOn, block.endsOn, block.note)
                                    setBlock({ startsOn: '', endsOn: '', note: '' })
                                    return r
                                })}
                            >
                                Close dates
                            </Button>
                        </div>
                        <p className="mt-3 text-sm text-zinc-500">
                            Also listed elsewhere? Give the other site this calendar link so it sees Kastaem&apos;s bookings:{' '}
                            <button type="button" className="text-primary underline" onClick={() => navigator.clipboard.writeText(staysApi.calendarUrl(l.calendarPath))}>
                                copy link
                            </button>
                            . Keep it private: anyone with it can see which nights are taken.
                        </p>
                    </section>
                )}
            </DialogBody>
            <DialogActions>
                {admin && l && (l.status === 'draft' || l.status === 'rejected') && (
                    <Button
                        plain
                        onClick={() => {
                            if (confirm('Delete this listing?')) run.mutate(async () => { await staysApi.remove(l.id); onClose() })
                        }}
                    >
                        Delete
                    </Button>
                )}
                {admin && l?.status === 'listed' && (
                    <Button outline onClick={() => run.mutate(() => staysApi.pause(l.id))}>
                        Pause
                    </Button>
                )}
                {admin && l?.status === 'paused' && (
                    <Button outline onClick={() => run.mutate(() => staysApi.resume(l.id))}>
                        List again
                    </Button>
                )}
                {admin && (
                    <Button outline disabled={run.isPending} onClick={save}>
                        {id ? 'Save changes' : 'Create and add photos'}
                    </Button>
                )}
                {admin && l && (l.status === 'draft' || l.status === 'rejected') && (
                    <Button color="dark/zinc" disabled={run.isPending} onClick={() => run.mutate(async () => { await staysApi.update(l.id, { ...form, photos: l.photos.map((p) => p.key) }); return staysApi.submit(l.id) })}>
                        Send to Kastaem
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Earnings
// ---------------------------------------------------------------------------------

function EarningsView({ status }: { status: HostStatus }) {
    const q = useQuery({ queryKey: ['stays', 'earnings'], queryFn: staysApi.earnings })
    const e = q.data
    return (
        <div className="space-y-6">
            <StatGrid
                loading={q.isLoading}
                items={[
                    { label: 'Payable now', value: kes(e?.payableNowKes), tone: 'success' },
                    { label: 'Coming', value: kes(e?.comingKes), hint: `Payable ${status.releaseAfterHours} h after check-in` },
                    { label: 'On hold', value: kes(e?.onHoldKes), hint: 'A guest reported a problem', tone: 'warning' },
                    { label: 'Paid to you', value: kes(e?.paidOutKes) },
                ]}
            />
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            <Notice>Kastaem sends what&apos;s payable by M-Pesa or bank transfer and emails you each payment.</Notice>
            <Panel title="Stays">
                {e?.items.length === 0 && <EmptyState title="Nothing yet" text="You're owed for a stay once the guest checks in." />}
                <table className="w-full text-left text-sm">
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {e?.items.map((i) => (
                            <tr key={i.bookingId}>
                                <td className="py-2">
                                    {i.title} <span className="text-zinc-500">{i.code}</span>
                                </td>
                                <td>{kes(i.amountKes)}</td>
                                <td className="text-zinc-500">
                                    {i.onHold ? `On hold: ${i.holdReason ?? ''}` : Number(i.remainingKes) === 0 ? 'Paid' : `Payable from ${when(i.availableAt)}`}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Panel>
            {!!e?.payouts.length && (
                <Panel title="Payments from Kastaem">
                    <ul className="space-y-1 text-sm">
                        {e.payouts.map((p) => (
                            <li key={p.reference + p.paidAt}>
                                {when(p.paidAt)}: {kes(p.amountKes)} by {p.method === 'mpesa' ? 'M-Pesa' : 'bank'} ({p.reference})
                            </li>
                        ))}
                    </ul>
                </Panel>
            )}
        </div>
    )
}
