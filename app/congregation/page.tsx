'use client'

/**
 * The congregation, for religious organisations (backend src/faith/office.rs;
 * docs/religious.md): the page members find in the Spreang app, members and households,
 * services, groups, notices, prayer requests, and appeals and pledges.
 *
 * Who: the administrator everything; staff with Manage the congregation the page,
 * members, services and groups (and notices); Post notices only notices; Pastoral care
 * prayer requests. The tabs follow what the overview says this person may do.
 */

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { type FaithNotice, type FaithOverview, type Gathering, type GatheringInput, type GatheringKind, type JoinMode, faithApi, KIND_LABEL, WEEKDAYS } from '@/lib/faith-api'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'
import { isReligious } from '../church-giving/giving-ui'
import { Appeals, Prayer } from './care'
import { Groups, Members } from './people'
import { Field, msg, OVERVIEW_KEY, when } from './ui'

type View = 'home' | 'members' | 'services' | 'groups' | 'notices' | 'prayer' | 'appeals'

export default function CongregationPage() {
    return (
        <DesktopPage allow={(u) => isReligious(u.organizationType)} elsewhere="/dashboard">
            {() => <Congregation />}
        </DesktopPage>
    )
}

function Congregation() {
    const q = useQuery({ queryKey: OVERVIEW_KEY, queryFn: faithApi.overview, staleTime: 0, refetchInterval: 60_000 })
    const o = q.data
    const [view, setView] = useState<View>('home')
    const tabs = useMemo(() => {
        if (!o) return []
        const t: { id: View; label: string; count?: number }[] = [{ id: 'home', label: 'Overview' }]
        if (o.can.members) t.push({ id: 'members', label: 'Members', count: o.waiting || undefined })
        t.push({ id: 'services', label: 'Services' })
        t.push({ id: 'groups', label: 'Groups', count: (o.can.members && o.groupRequests) || undefined })
        t.push({ id: 'notices', label: 'Notices' })
        if (o.can.pastoral) t.push({ id: 'prayer', label: 'Prayer requests', count: o.openPrayers || undefined })
        if (o.can.pledges) t.push({ id: 'appeals', label: 'Appeals and pledges' })
        return t
    }, [o])

    return (
        <div className="space-y-6">
            <PageHeader
                title="Congregation"
                description="Your page in the Spreang app, the people who belong, your services and groups, notices and prayer requests."
            />
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {o && (
                <>
                    <Tabs<View> value={view} onChange={setView} tabs={tabs} />
                    {view === 'home' && <Home o={o} go={setView} />}
                    {view === 'members' && <Members />}
                    {view === 'services' && <Services canEdit={o.can.members} />}
                    {view === 'groups' && <Groups canEdit={o.can.members} />}
                    {view === 'notices' && <Notices />}
                    {view === 'prayer' && <Prayer />}
                    {view === 'appeals' && <Appeals />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Overview and the page
// ---------------------------------------------------------------------------------

function Home({ o, go }: { o: FaithOverview; go: (v: View) => void }) {
    const [editing, setEditing] = useState(false)
    const p = o.page
    return (
        <div className="space-y-6">
            <StatGrid
                items={[
                    { label: 'Members', value: o.members, hint: `${o.inTheApp} use the app` },
                    { label: 'Visitors to follow up', value: o.visitors },
                    { label: 'Waiting for you', value: o.waiting, tone: o.waiting ? 'warning' : 'default' },
                    { label: 'Groups', value: o.groups },
                ]}
            />
            {o.waiting > 0 && o.can.members && (
                <Notice tone="attention">
                    {o.waiting === 1 ? 'One person has' : `${o.waiting} people have`} asked to join.{' '}
                    <button className="font-medium underline" onClick={() => go('members')}>
                        See who
                    </button>
                </Notice>
            )}
            <Panel title="Your page in the app" actions={o.can.members && <Button outline onClick={() => setEditing(true)}>Edit the page</Button>}>
                <Notice tone={p.findable ? 'success' : 'info'} className="mb-4">
                    {o.searchNote}
                </Notice>
                <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    <Row label="Name" value={p.name} />
                    <Row label="Kind" value={[p.kind, p.tradition].filter(Boolean).join(' · ')} />
                    <Row label="Where" value={[p.address, p.area, p.city].filter(Boolean).join(', ')} />
                    <Row label="Contact" value={[p.phone, p.email].filter(Boolean).join(' · ')} />
                    <Row label="Website" value={p.website} />
                    <Row label="Joining" value={JOIN_LABEL[p.joinMode]} />
                    <Row label="About" value={p.about} wide />
                </dl>
            </Panel>
            {o.can.members && <SharePanel />}
            <Panel title="Belonging is private">
                <p className="text-sm text-ink-muted">
                    Belonging to a congregation shows a person&apos;s religion, so the law treats it as sensitive. People join only by agreeing in the app, or by telling you in
                    person that they agree before you record them. Only staff you allow see the member list; members never see who else belongs. When someone leaves,
                    they&apos;re taken out of every group and your notes on them are deleted.
                </p>
            </Panel>
            {editing && <EditPage o={o} onClose={() => setEditing(false)} />}
        </div>
    )
}

const JOIN_LABEL: Record<JoinMode, string> = {
    open: 'Anyone can join from the app',
    approval: 'People ask to join; you approve them',
    invite: 'Only people you add',
}

function Row({ label, value, wide }: { label: string; value: string | null | undefined; wide?: boolean }) {
    return (
        <div className={wide ? 'sm:col-span-2' : ''}>
            <dt className="text-xs text-zinc-500">{label}</dt>
            <dd className="text-ink whitespace-pre-line">{value || '—'}</dd>
        </div>
    )
}

/** The join link and QR code: for the screen at a service, a newsletter or WhatsApp */
function SharePanel() {
    const q = useQuery({ queryKey: [...OVERVIEW_KEY, 'share'], queryFn: faithApi.share })
    const [copied, setCopied] = useState(false)
    const s = q.data
    const download = () => {
        if (!s) return
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${s.svg}`], { type: 'image/svg+xml' }))
        a.download = `${s.name} - join on Kastaem.svg`
        a.click()
        URL.revokeObjectURL(a.href)
    }
    return (
        <Panel title="Share your page">
            {q.isLoading && <LoadingRows rows={2} />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {s && (
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                    <div className="w-40 shrink-0 rounded-lg bg-white p-2 ring-1 ring-line [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: s.svg }} />
                    <div className="min-w-0 space-y-3 text-sm">
                        <p className="text-ink-muted">
                            People join from this code or link: put it on the screen at a service, in a newsletter or on WhatsApp. Scanning it with a phone opens your page in
                            the Spreang app. The Faith tab only appears for people who belong somewhere, so this is how most new members will find you.
                        </p>
                        <Notice tone={s.works ? 'info' : 'attention'}>{s.note}</Notice>
                        <code className="block truncate rounded bg-line-soft px-2 py-1">{s.url}</code>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                outline
                                onClick={() => navigator.clipboard.writeText(s.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) })}
                            >
                                {copied ? 'Copied' : 'Copy the link'}
                            </Button>
                            <Button outline onClick={download}>Download the QR code</Button>
                        </div>
                    </div>
                </div>
            )}
        </Panel>
    )
}

function EditPage({ o, onClose }: { o: FaithOverview; onClose: () => void }) {
    const qc = useQueryClient()
    const p = o.page
    const [f, setF] = useState({
        displayName: p.name,
        tradition: p.tradition ?? '',
        about: p.about ?? '',
        phone: p.phone ?? '',
        email: p.email ?? '',
        area: p.area ?? '',
        city: p.city ?? '',
        address: p.address ?? '',
        latitude: p.latitude?.toString() ?? '',
        longitude: p.longitude?.toString() ?? '',
        website: p.website ?? '',
        joinMode: p.joinMode,
        listed: p.listed,
    })
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
    const save = useMutation({
        mutationFn: () =>
            faithApi.savePage({
                ...f,
                tradition: f.tradition || null,
                about: f.about || null,
                phone: f.phone || null,
                email: f.email || null,
                area: f.area || null,
                city: f.city || null,
                address: f.address || null,
                website: f.website || null,
                latitude: f.latitude && f.longitude ? Number(f.latitude) : null,
                longitude: f.latitude && f.longitude ? Number(f.longitude) : null,
            }),
        onSuccess: (r) => {
            qc.setQueryData(OVERVIEW_KEY, r)
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose} size="2xl">
            <DialogTitle>Your page in the app</DialogTitle>
            <DialogBody>
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Name members know" wide>
                        <Input value={f.displayName} onChange={set('displayName')} />
                    </Field>
                    <Field label="Tradition or denomination" hint="Like Anglican, Pentecostal, Sunni">
                        <Input value={f.tradition} onChange={set('tradition')} />
                    </Field>
                    <Field label="Website">
                        <Input value={f.website} onChange={set('website')} placeholder="https://" />
                    </Field>
                    <Field label="About" wide>
                        <Textarea rows={3} value={f.about} onChange={set('about')} />
                    </Field>
                    <Field label="Phone">
                        <Input value={f.phone} onChange={set('phone')} />
                    </Field>
                    <Field label="Email">
                        <Input value={f.email} onChange={set('email')} />
                    </Field>
                    <Field label="Address" wide>
                        <Input value={f.address} onChange={set('address')} placeholder="Ngong Road, opposite the stadium" />
                    </Field>
                    <Field label="Area">
                        <Input value={f.area} onChange={set('area')} placeholder="Kilimani" />
                    </Field>
                    <Field label="Town or city">
                        <Input value={f.city} onChange={set('city')} placeholder="Nairobi" />
                    </Field>
                    <Field label="Latitude" hint="So members nearby find you first">
                        <Input value={f.latitude} onChange={set('latitude')} placeholder="-1.2921" />
                    </Field>
                    <Field label="Longitude">
                        <Input value={f.longitude} onChange={set('longitude')} placeholder="36.8219" />
                    </Field>
                    <Field label="Joining" wide>
                        <Select value={f.joinMode} onChange={set('joinMode')}>
                            {(Object.keys(JOIN_LABEL) as JoinMode[]).map((m) => (
                                <option key={m} value={m}>
                                    {JOIN_LABEL[m]}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <label className="col-span-2 flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.listed} onChange={(e) => setF({ ...f, listed: e.target.checked })} />
                        Members can find this page in the app&apos;s search
                    </label>
                </div>
                {save.error && <Notice tone="error" className="mt-4">{msg(save.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------------

const GATHERINGS_KEY = ['faith', 'gatherings']

function Services({ canEdit }: { canEdit: boolean }) {
    const q = useQuery({ queryKey: GATHERINGS_KEY, queryFn: faithApi.gatherings })
    const [editing, setEditing] = useState<Gathering | 'new' | null>(null)
    const list = q.data ?? []
    return (
        <Panel
            title="Services and gatherings"
            actions={
                canEdit && (
                    <Button color="dark/zinc" onClick={() => setEditing('new')}>
                        <PlusIcon /> Add one
                    </Button>
                )
            }
        >
            <p className="-mt-3 mb-4 text-sm text-zinc-500">Weekly ones or a single date. Members see this week&apos;s in the app.</p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {!q.isLoading && list.length === 0 && <EmptyState title="No services yet" text="Add your services, prayer meetings and studies, with times and the livestream link." />}
            {list.length > 0 && (
                <table className="w-full text-left text-sm">
                    <thead className="text-xs text-zinc-500">
                        <tr>
                            <th className="py-2 pr-4 font-medium">Name</th>
                            <th className="py-2 pr-4 font-medium">When</th>
                            <th className="py-2 pr-4 font-medium">Where</th>
                            <th className="py-2 font-medium" />
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((g) => (
                            <tr key={g.id} className={`border-t border-line align-top ${g.active ? '' : 'opacity-50'}`}>
                                <td className="py-2 pr-4">
                                    <p className="font-medium text-ink">{g.name}</p>
                                    <p className="text-xs text-zinc-500">
                                        {KIND_LABEL[g.kind]}
                                        {g.language ? ` · ${g.language}` : ''}
                                    </p>
                                </td>
                                <td className="py-2 pr-4">{g.when}</td>
                                <td className="py-2 pr-4">
                                    {g.place ?? '—'}
                                    {g.onlineUrl && <p className="text-xs text-zinc-500">Livestream</p>}
                                </td>
                                <td className="py-2 text-right">
                                    {!g.active && <Badge color="zinc">Off</Badge>}
                                    {canEdit && (
                                        <Button plain onClick={() => setEditing(g)}>
                                            Edit
                                        </Button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {editing && <EditGathering g={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        </Panel>
    )
}

function EditGathering({ g, onClose }: { g: Gathering | null; onClose: () => void }) {
    const qc = useQueryClient()
    const [weekly, setWeekly] = useState(g ? g.weekday != null : true)
    const [f, setF] = useState({
        name: g?.name ?? '',
        kind: (g?.kind ?? 'service') as GatheringKind,
        weekday: String(g?.weekday ?? 7),
        onDate: g?.onDate ?? '',
        startsAt: g?.startsAt ?? '09:00',
        endsAt: g?.endsAt ?? '',
        place: g?.place ?? '',
        language: g?.language ?? '',
        onlineUrl: g?.onlineUrl ?? '',
        active: g?.active ?? true,
    })
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
    const save = useMutation({
        mutationFn: () => {
            const body: GatheringInput = {
                name: f.name,
                kind: f.kind,
                weekday: weekly ? Number(f.weekday) : null,
                onDate: weekly ? null : f.onDate || null,
                startsAt: f.startsAt,
                endsAt: f.endsAt || null,
                place: f.place || null,
                language: f.language || null,
                onlineUrl: f.onlineUrl || null,
                active: f.active,
            }
            return g ? faithApi.editGathering(g.id, body) : faithApi.addGathering(body)
        },
        onSuccess: (list) => {
            qc.setQueryData(GATHERINGS_KEY, list)
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{g ? 'Edit' : 'Add a service or gathering'}</DialogTitle>
            <DialogBody>
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Name" wide>
                        <Input value={f.name} onChange={set('name')} placeholder="Sunday first service" autoFocus />
                    </Field>
                    <Field label="Kind">
                        <Select value={f.kind} onChange={set('kind')}>
                            {(Object.keys(KIND_LABEL) as GatheringKind[]).map((k) => (
                                <option key={k} value={k}>
                                    {KIND_LABEL[k]}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="How often">
                        <Select value={weekly ? 'weekly' : 'once'} onChange={(e) => setWeekly(e.target.value === 'weekly')}>
                            <option value="weekly">Every week</option>
                            <option value="once">One date</option>
                        </Select>
                    </Field>
                    {weekly ? (
                        <Field label="Day" wide>
                            <Select value={f.weekday} onChange={set('weekday')}>
                                {WEEKDAYS.map((d, i) => (
                                    <option key={d} value={i + 1}>
                                        {d}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    ) : (
                        <Field label="Date" wide>
                            <Input type="date" value={f.onDate} onChange={set('onDate')} />
                        </Field>
                    )}
                    <Field label="Starts">
                        <Input type="time" value={f.startsAt} onChange={set('startsAt')} />
                    </Field>
                    <Field label="Ends">
                        <Input type="time" value={f.endsAt} onChange={set('endsAt')} />
                    </Field>
                    <Field label="Where">
                        <Input value={f.place} onChange={set('place')} placeholder="Main sanctuary" />
                    </Field>
                    <Field label="Language">
                        <Input value={f.language} onChange={set('language')} placeholder="English, Kiswahili" />
                    </Field>
                    <Field label="Livestream link" wide>
                        <Input value={f.onlineUrl} onChange={set('onlineUrl')} placeholder="https://youtube.com/…" />
                    </Field>
                    {g && (
                        <label className="col-span-2 flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
                            Show it to members
                        </label>
                    )}
                </div>
                {save.error && <Notice tone="error" className="mt-4">{msg(save.error)}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// Notices
// ---------------------------------------------------------------------------------

const NOTICES_KEY = ['faith', 'notices']

const NOTICE_BADGE: Record<FaithNotice['state'], { color: 'green' | 'amber' | 'zinc' | 'red'; label: string }> = {
    showing: { color: 'green', label: 'Showing' },
    scheduled: { color: 'amber', label: 'Scheduled' },
    ended: { color: 'zinc', label: 'Ended' },
    withdrawn: { color: 'red', label: 'Withdrawn' },
}

function Notices() {
    const qc = useQueryClient()
    const q = useQuery({ queryKey: NOTICES_KEY, queryFn: faithApi.notices, refetchInterval: 30_000 })
    const [posting, setPosting] = useState(false)
    const withdraw = useMutation({
        mutationFn: faithApi.withdrawNotice,
        onSuccess: (notices) => qc.setQueryData(NOTICES_KEY, { notices, canPost: q.data?.canPost ?? true }),
    })
    const list = q.data?.notices ?? []
    return (
        <Panel
            title="Notices"
            actions={
                q.data?.canPost && (
                    <Button color="dark/zinc" onClick={() => setPosting(true)}>
                        <PlusIcon /> Post a notice
                    </Button>
                )
            }
        >
            <p className="-mt-3 mb-4 text-sm text-zinc-500">To everyone or one group, now or scheduled. Members get a phone alert when it&apos;s published, unless you switch it off.</p>
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {withdraw.error && <Notice tone="error">{msg(withdraw.error)}</Notice>}
            {!q.isLoading && list.length === 0 && <EmptyState title="No notices yet" text="Announcements, events and reminders for your members." />}
            <ul className="divide-y divide-line">
                {list.map((n) => (
                    <li key={n.id} className="py-3">
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="font-medium text-ink">
                                    {n.pinned && '📌 '}
                                    {n.title}
                                </p>
                                <p className="mt-1 text-sm whitespace-pre-line text-ink-muted">{n.body}</p>
                                <p className="mt-1 text-xs text-zinc-500">
                                    {n.groupName ? `To ${n.groupName}` : 'To everyone'} · {when(n.publishAt)}
                                    {n.expiresAt ? ` until ${when(n.expiresAt)}` : ''} · {n.notify ? (n.pushed ? 'Alert sent' : 'Alert when published') : 'No alert'}
                                    {n.postedBy ? ` · ${n.postedBy}` : ''}
                                </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                                <Badge color={NOTICE_BADGE[n.state].color}>{NOTICE_BADGE[n.state].label}</Badge>
                                {q.data?.canPost && (n.state === 'showing' || n.state === 'scheduled') && (
                                    <Button plain disabled={withdraw.isPending} onClick={() => confirm(`Withdraw “${n.title}”?`) && withdraw.mutate(n.id)}>
                                        Withdraw
                                    </Button>
                                )}
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
            {posting && <PostNotice onClose={() => setPosting(false)} />}
        </Panel>
    )
}

function PostNotice({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const groups = useQuery({ queryKey: ['faith', 'groups'], queryFn: faithApi.groups })
    const [f, setF] = useState({ title: '', body: '', groupId: '', pinned: false, later: false, publishAt: '', expiresAt: '', notify: true })
    const post = useMutation({
        mutationFn: () =>
            faithApi.postNotice({
                title: f.title,
                body: f.body,
                groupId: f.groupId || null,
                pinned: f.pinned,
                publishAt: f.later && f.publishAt ? new Date(f.publishAt).toISOString() : null,
                expiresAt: f.expiresAt ? new Date(f.expiresAt).toISOString() : null,
                notify: f.notify,
            }),
        onSuccess: (notices) => {
            qc.setQueryData(NOTICES_KEY, { notices, canPost: true })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Post a notice</DialogTitle>
            <DialogBody>
                <div className="space-y-4">
                    <Field label="Title">
                        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Harvest Sunday" autoFocus />
                    </Field>
                    <Field label="Notice">
                        <Textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
                    </Field>
                    <Field label="Who sees it">
                        <Select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}>
                            <option value="">Everyone</option>
                            {(groups.data ?? [])
                                .filter((g) => g.active)
                                .map((g) => (
                                    <option key={g.id} value={g.id}>
                                        {g.name} only
                                    </option>
                                ))}
                        </Select>
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.later} onChange={(e) => setF({ ...f, later: e.target.checked })} />
                        Publish it later
                    </label>
                    <div className="grid grid-cols-2 gap-4">
                        {f.later && (
                            <Field label="Publish on">
                                <Input type="datetime-local" value={f.publishAt} onChange={(e) => setF({ ...f, publishAt: e.target.value })} />
                            </Field>
                        )}
                        <Field label="Stop showing it on" hint="Optional">
                            <Input type="datetime-local" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} />
                        </Field>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />
                        Pin it to the top
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={f.notify} onChange={(e) => setF({ ...f, notify: e.target.checked })} />
                        Send members a phone alert (10 a day at most)
                    </label>
                    {post.error && <Notice tone="error">{msg(post.error)}</Notice>}
                </div>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button color="dark/zinc" disabled={post.isPending || !f.title.trim() || !f.body.trim()} onClick={() => post.mutate()}>
                    {post.isPending ? 'Posting…' : f.later ? 'Schedule' : 'Post'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
