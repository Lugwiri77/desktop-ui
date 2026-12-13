'use client'

/**
 * An organisation's adverts: write one, send it for review, pay, watch the results.
 * Used by the desktop app (app/adverts) and the website (kastaem-ui
 * app/organization/adverts); the two copies of this file are kept the same, and each app
 * passes its own `api`.
 *
 * How it works for the organisation:
 *   1. Write the advert: picture or video, headline, button, where it shows, who sees
 *      it, dates and budget. Nothing is charged.
 *   2. Send it for review. Kastaem checks it (usually within a working day).
 *   3. Once approved, pay the budget: ad credit first, the rest by M-Pesa.
 *   4. It runs between its dates. Each view costs the place's price per 1,000 views.
 *   5. When it ends, what it didn't use comes back as ad credit, for the next advert or
 *      a refund.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Advert, AdvertInput, AdvertStatus, AdvertsApi, Credit, DayStats, Payment, PayMethod, Receipt, Setup } from '@/lib/adverts-api'
import { mediaRatio, shapeWarnings } from '@/lib/adverts-api'

const STATUS: Record<AdvertStatus, { label: string; tone: string }> = {
    draft: { label: 'Draft', tone: 'bg-zinc-100 text-zinc-700' },
    in_review: { label: 'Being reviewed', tone: 'bg-amber-100 text-amber-800' },
    rejected: { label: 'Needs changes', tone: 'bg-red-100 text-red-700' },
    awaiting_payment: { label: 'Approved: pay to start', tone: 'bg-sky-100 text-sky-800' },
    live: { label: 'Running', tone: 'bg-green-100 text-green-800' },
    paused: { label: 'Paused', tone: 'bg-orange-100 text-orange-800' },
    stopped: { label: 'Stopped by Kastaem', tone: 'bg-red-100 text-red-700' },
    finished: { label: 'Finished', tone: 'bg-zinc-100 text-zinc-600' },
}

const kes = (n: number | null | undefined) => `KES ${(n ?? 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
const toLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

const card = 'rounded-xl bg-white p-5 shadow-sm ring-1 ring-zinc-200'
const btn = 'inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${btn} bg-zinc-900 text-white hover:bg-zinc-700`
const outline = `${btn} ring-1 ring-zinc-300 text-zinc-800 hover:bg-zinc-50`
const danger = `${btn} bg-red-600 text-white hover:bg-red-500`
const input = 'block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none'
const labelCls = 'block text-sm font-medium text-zinc-800'
const hint = 'mt-1 text-xs text-zinc-500'

function Badge({ status }: { status: AdvertStatus }) {
    return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[status].tone}`}>{STATUS[status].label}</span>
}

function useToast() {
    const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
    useEffect(() => {
        if (!msg) return
        const t = setTimeout(() => setMsg(null), 5000)
        return () => clearTimeout(t)
    }, [msg])
    const view = msg ? (
        <div className={`fixed bottom-6 right-6 z-50 max-w-sm rounded-lg px-4 py-3 text-sm text-white shadow-lg ${msg.bad ? 'bg-red-600' : 'bg-zinc-900'}`}>{msg.text}</div>
    ) : null
    return { say: (text: string, bad = false) => setMsg({ text, bad }), view }
}

export function AdvertsManager({ api }: { api: AdvertsApi }) {
    const [setup, setSetup] = useState<Setup | null>(null)
    const [items, setItems] = useState<Advert[] | null>(null)
    const [credit, setCredit] = useState<Credit | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [view, setView] = useState<{ kind: 'list' } | { kind: 'edit'; advert?: Advert } | { kind: 'detail'; id: string } | { kind: 'credit' }>({ kind: 'list' })
    const toast = useToast()

    const load = useCallback(async () => {
        try {
            const [s, l, c] = await Promise.all([api.setup(), api.list(), api.credit()])
            setSetup(s)
            setItems(l.items)
            setCredit(c)
            setError(null)
        } catch (e) {
            setError((e as Error).message)
        }
    }, [api])
    useEffect(() => {
        load()
    }, [load])

    if (error) return <div className={card}><p className="text-sm text-red-600">{error}</p></div>
    if (!setup || !items || !credit) return <div className={card}><p className="text-sm text-zinc-500">Loading…</p></div>

    const running = items.filter((a) => a.status === 'live')
    const views = items.reduce((n, a) => n + a.views, 0)
    const spent = items.reduce((n, a) => n + a.spent_kes, 0)

    return (
        <div className="space-y-6">
            {toast.view}
            {!setup.organisation.verified && (
                <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
                    Only verified organisations can run adverts. You can write adverts now; send your organisation’s documents for verification
                    first, then send the advert for review.
                </div>
            )}
            {!setup.settings.accepting_adverts && (
                <div className="rounded-xl bg-zinc-50 p-4 text-sm text-zinc-700 ring-1 ring-zinc-200">
                    Kastaem isn’t taking new adverts at the moment. Running adverts carry on.
                </div>
            )}

            {view.kind === 'list' && (
                <>
                    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                        <Figure label="Running now" value={String(running.length)} />
                        <Figure label="Views, all adverts" value={views.toLocaleString()} />
                        <Figure label="Spent" value={kes(spent)} />
                        <Figure label="Ad credit" value={kes(credit.balance_kes)} action={<button className="text-xs font-medium text-zinc-700 underline" onClick={() => setView({ kind: 'credit' })}>Details</button>} />
                    </div>
                    <div className="flex items-center justify-between">
                        <p className="text-sm text-zinc-600">
                            Adverts show in Spreang, on the ride booking screen and in the events list, to people 18 and over.
                        </p>
                        <button className={primary} onClick={() => setView({ kind: 'edit' })}>New advert</button>
                    </div>
                    <div className={`${card} p-0`}>
                        {items.length === 0 ? (
                            <p className="p-8 text-center text-sm text-zinc-500">No adverts yet. Start with “New advert”.</p>
                        ) : (
                            <ul className="divide-y divide-zinc-200">
                                {items.map((a) => (
                                    <li key={a.id}>
                                        <button className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-zinc-50" onClick={() => setView({ kind: 'detail', id: a.id })}>
                                            <Thumb a={a} />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate font-medium text-zinc-900">{a.name}</p>
                                                <p className="truncate text-xs text-zinc-500">{a.headline} · {when(a.starts_at)} – {when(a.ends_at)}</p>
                                            </div>
                                            <div className="hidden text-right text-xs text-zinc-500 sm:block">
                                                <p>{a.views.toLocaleString()} views · {a.clicks.toLocaleString()} taps</p>
                                                <p>{kes(a.spent_kes)} of {kes(a.budget_kes)}</p>
                                            </div>
                                            <Badge status={a.status} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </>
            )}

            {view.kind === 'edit' && (
                <Editor
                    api={api}
                    setup={setup}
                    advert={view.advert}
                    onCancel={() => setView(view.advert ? { kind: 'detail', id: view.advert.id } : { kind: 'list' })}
                    onSaved={(a) => {
                        toast.say('Saved as a draft. Send it for review when it’s ready.')
                        load()
                        setView({ kind: 'detail', id: a.id })
                    }}
                />
            )}

            {view.kind === 'detail' && (
                <Detail
                    key={view.id}
                    api={api}
                    id={view.id}
                    setup={setup}
                    say={toast.say}
                    onBack={() => {
                        load()
                        setView({ kind: 'list' })
                    }}
                    onEdit={(a) => setView({ kind: 'edit', advert: a })}
                    onChanged={load}
                />
            )}

            {view.kind === 'credit' && <CreditView api={api} credit={credit} say={toast.say} onBack={() => setView({ kind: 'list' })} onChanged={load} />}
        </div>
    )
}

function Figure({ label, value, action }: { label: string; value: string; action?: React.ReactNode }) {
    return (
        <div className={card}>
            <div className="flex items-center justify-between">
                <p className="text-sm text-zinc-500">{label}</p>
                {action}
            </div>
            <p className="mt-1 text-2xl font-semibold text-zinc-900 tabular-nums">{value}</p>
        </div>
    )
}

function Thumb({ a }: { a: Pick<Advert, 'format' | 'media_url'> }) {
    return (
        <div className="size-14 shrink-0 overflow-hidden rounded-lg bg-zinc-100 ring-1 ring-zinc-200">
            {a.media_url && (a.format === 'video' ? <video src={a.media_url} muted className="size-full object-cover" /> : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.media_url} alt="" className="size-full object-cover" />
            ))}
        </div>
    )
}

/** How people will see it. */
function Preview({ a }: { a: { format: string; media_url: string | null; headline: string; body?: string | null; sponsor_name: string; button_label: string } }) {
    return (
        <div className="mx-auto w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow ring-1 ring-zinc-200">
            <div className="flex items-center justify-between px-3 py-2">
                <span className="text-sm font-semibold text-zinc-900">{a.sponsor_name || 'Your organisation'}</span>
                <span className="text-xs text-zinc-500">Sponsored</span>
            </div>
            <div className="aspect-[4/3] bg-zinc-100">
                {a.media_url ? (
                    a.format === 'video' ? <video src={a.media_url} controls muted className="size-full object-cover" /> : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={a.media_url} alt="" className="size-full object-cover" />
                    )
                ) : (
                    <div className="flex size-full items-center justify-center text-xs text-zinc-400">Your picture or video</div>
                )}
            </div>
            <div className="space-y-1 px-3 py-3">
                <p className="font-semibold text-zinc-900">{a.headline || 'Your headline'}</p>
                {a.body && <p className="text-sm text-zinc-600">{a.body}</p>}
                <span className="mt-1 inline-block rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white">{a.button_label}</span>
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------
// Writing an advert
// ---------------------------------------------------------------------------

function Editor({ api, setup, advert, onCancel, onSaved }: { api: AdvertsApi; setup: Setup; advert?: Advert; onCancel: () => void; onSaved: (a: Advert) => void }) {
    const [f, setF] = useState(() => ({
        name: advert?.name ?? '',
        format: (advert?.format ?? 'image') as 'image' | 'video',
        media_id: advert?.media_id ?? null,
        media_url: advert?.media_url ?? null,
        headline: advert?.headline ?? '',
        body: advert?.body ?? '',
        sponsor_name: advert?.sponsor_name ?? setup.organisation.name,
        button_label: advert?.button_label ?? 'Learn more',
        destination_kind: (advert?.destination_kind ?? 'link') as AdvertInput['destination_kind'],
        destination: advert && advert.destination_kind !== 'org' ? advert.destination : 'https://',
        slots: advert?.slots ?? [],
        starts_at: toLocal(advert ? new Date(advert.starts_at) : new Date(Date.now() + 86_400_000)),
        ends_at: toLocal(advert ? new Date(advert.ends_at) : new Date(Date.now() + 15 * 86_400_000)),
        countries: (advert?.country_codes ?? ['KE']).join(', '),
        near: advert?.near_lat != null,
        near_label: advert?.near_label ?? '',
        near_lat: advert?.near_lat != null ? String(advert.near_lat) : '',
        near_lng: advert?.near_lng != null ? String(advert.near_lng) : '',
        near_radius: String(advert?.near_radius_km ?? 20),
        age_min: String(advert?.age_min ?? 18),
        age_max: advert?.age_max != null ? String(advert.age_max) : '',
        platforms: advert?.platforms ?? [],
        budget: String(advert?.budget_kes ?? Math.max(setup.settings.min_budget_kes, 1000)),
    }))
    const [uploading, setUploading] = useState(false)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
    const usable = setup.slots.filter((s) => s.formats.includes(f.format))
    // The file's shape, to warn when it doesn't suit a chosen place
    const [ratio, setRatio] = useState<number | null>(null)
    useEffect(() => {
        let live = true
        setRatio(null)
        if (f.media_url) mediaRatio(f.media_url, f.format).then((r) => live && setRatio(r))
        return () => {
            live = false
        }
    }, [f.media_url, f.format])
    const warnings = shapeWarnings(setup.slots, f.slots, ratio)

    // Roughly how many views the budget buys, at the chosen places' average price
    const estimate = useMemo(() => {
        const chosen = setup.slots.filter((s) => f.slots.includes(s.slot))
        if (!chosen.length) return null
        const avg = chosen.reduce((n, s) => n + s.price_per_1000, 0) / chosen.length
        return avg > 0 ? Math.floor((Number(f.budget) / avg) * 1000) : null
    }, [f.slots, f.budget, setup.slots])

    const findPlace = () => {
        if (!navigator.geolocation) return setError('This browser can’t share its location. Enter the coordinates instead.')
        navigator.geolocation.getCurrentPosition(
            (p) => set({ near_lat: p.coords.latitude.toFixed(5), near_lng: p.coords.longitude.toFixed(5) }),
            () => setError('Couldn’t get your location. Enter the coordinates instead.'),
        )
    }

    const save = async () => {
        setSaving(true)
        setError(null)
        const body: AdvertInput = {
            name: f.name,
            format: f.format,
            media_id: f.media_id,
            headline: f.headline,
            body: f.body || undefined,
            sponsor_name: f.sponsor_name,
            button_label: f.button_label,
            destination_kind: f.destination_kind,
            destination: f.destination_kind === 'org' ? undefined : f.destination,
            slots: f.slots,
            starts_at: new Date(f.starts_at).toISOString(),
            ends_at: new Date(f.ends_at).toISOString(),
            country_codes: f.countries.split(/[\s,]+/).map((c) => c.trim()).filter(Boolean),
            near: f.near ? { lat: Number(f.near_lat), lng: Number(f.near_lng), radius_km: Number(f.near_radius), label: f.near_label || undefined } : null,
            age_min: Number(f.age_min) || 18,
            age_max: f.age_max ? Number(f.age_max) : null,
            platforms: f.platforms,
            budget_kes: Math.round(Number(f.budget)),
        }
        try {
            onSaved(advert ? await api.update(advert.id, body) : await api.create(body))
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setSaving(false)
        }
    }

    const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

    return (
        <div className="grid gap-6 lg:grid-cols-5">
            <div className={`${card} space-y-5 lg:col-span-3`}>
                <h2 className="text-lg font-semibold text-zinc-900">{advert ? 'Change the advert' : 'New advert'}</h2>
                <div>
                    <label className={labelCls}>Name</label>
                    <input className={input} maxLength={80} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="December offer" />
                    <p className={hint}>Only you see it.</p>
                </div>

                <div>
                    <label className={labelCls}>Picture or video</label>
                    <div className="mt-1 flex gap-2">
                        {(['image', 'video'] as const).map((k) => (
                            <button key={k} type="button" className={f.format === k ? primary : outline} onClick={() => set({ format: k, media_id: null, media_url: null, slots: [] })}>
                                {k === 'image' ? 'Picture' : 'Video'}
                            </button>
                        ))}
                    </div>
                    <label
                        className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 px-4 py-6 text-center hover:border-zinc-400 ${uploading ? 'pointer-events-none opacity-60' : ''}`}
                    >
                        {f.media_url ? (
                            f.format === 'video'
                                ? <video src={f.media_url} muted autoPlay loop playsInline className="max-h-40 rounded-lg" />
                                // eslint-disable-next-line @next/next/no-img-element
                                : <img src={f.media_url} alt="" className="max-h-40 rounded-lg" />
                        ) : null}
                        <span className="text-sm font-medium text-zinc-900">
                            {uploading ? 'Uploading…' : f.media_url ? 'Choose a different file' : f.format === 'image' ? 'Choose a picture' : 'Choose a video'}
                        </span>
                        <span className="text-xs text-zinc-500">{f.format === 'image' ? 'JPG, PNG or WebP' : 'MP4'}, 10 MB at most</span>
                        <input
                            type="file"
                            className="sr-only"
                            // What the server takes (backend advertisement_content_uploads.rs)
                            accept={f.format === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4'}
                            disabled={uploading}
                            onChange={async (e) => {
                                const file = e.target.files?.[0]
                                e.target.value = ''
                                if (!file) return
                                if (file.size > 10 * 1024 * 1024) {
                                    setError('That file is over 10 MB.')
                                    return
                                }
                                setUploading(true)
                                setError(null)
                                try {
                                    const r = await api.upload(file)
                                    set({ media_id: r.media_id, media_url: r.file_url })
                                } catch (err) {
                                    setError((err as Error).message)
                                } finally {
                                    setUploading(false)
                                }
                            }}
                        />
                    </label>
                    <p className={hint}>{uploading ? 'Uploading…' : f.format === 'image' ? 'A clear picture, landscape works best. No more than a little text on it.' : 'Up to 2 minutes; short ones work best. It plays muted.'}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className={labelCls}>Headline</label>
                        <input className={input} maxLength={60} value={f.headline} onChange={(e) => set({ headline: e.target.value })} />
                        <p className={hint}>{f.headline.length}/60</p>
                    </div>
                    <div>
                        <label className={labelCls}>Shown as</label>
                        <input className={input} maxLength={80} value={f.sponsor_name} onChange={(e) => set({ sponsor_name: e.target.value })} />
                    </div>
                </div>
                <div>
                    <label className={labelCls}>Text (optional)</label>
                    <textarea className={input} rows={2} maxLength={200} value={f.body} onChange={(e) => set({ body: e.target.value })} />
                    <p className={hint}>{f.body.length}/200</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                        <label className={labelCls}>Button</label>
                        <select className={input} value={f.button_label} onChange={(e) => set({ button_label: e.target.value })}>
                            {setup.button_labels.map((b) => <option key={b}>{b}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className={labelCls}>The button opens</label>
                        <select className={input} value={f.destination_kind} onChange={(e) => set({ destination_kind: e.target.value as AdvertInput['destination_kind'] })}>
                            <option value="org">Our Kastaem page</option>
                            <option value="link">A web page</option>
                            <option value="call">A phone call</option>
                            <option value="whatsapp">WhatsApp</option>
                        </select>
                    </div>
                    {f.destination_kind !== 'org' && (
                        <div>
                            <label className={labelCls}>{f.destination_kind === 'link' ? 'Link' : 'Phone number'}</label>
                            <input className={input} value={f.destination} onChange={(e) => set({ destination: e.target.value })} placeholder={f.destination_kind === 'link' ? 'https://' : '+254…'} />
                        </div>
                    )}
                </div>

                <div>
                    <label className={labelCls}>Where it shows</label>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {usable.map((s) => (
                            <label key={s.slot} className={`flex cursor-pointer gap-3 rounded-lg p-3 ring-1 ${f.slots.includes(s.slot) ? 'bg-zinc-50 ring-zinc-900' : 'ring-zinc-200'}`}>
                                <input type="checkbox" checked={f.slots.includes(s.slot)} onChange={() => set({ slots: toggle(f.slots, s.slot) })} />
                                <span>
                                    <span className="block text-sm font-medium text-zinc-900">{s.label} · {kes(s.price_per_1000)} per 1,000 views</span>
                                    <span className="block text-xs text-zinc-500">{s.description}</span>
                                    {s.best_size && <span className="mt-0.5 block text-xs text-zinc-500">Best: {s.best_size}</span>}
                                </span>
                            </label>
                        ))}
                    </div>
                    {f.format === 'image' && <p className={hint}>Cine shows videos only.</p>}
                    {warnings.map((w) => (
                        <p key={w} className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 ring-1 ring-amber-200">
                            {w}
                        </p>
                    ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className={labelCls}>Starts</label>
                        <input type="datetime-local" className={input} value={f.starts_at} onChange={(e) => set({ starts_at: e.target.value })} />
                    </div>
                    <div>
                        <label className={labelCls}>Ends</label>
                        <input type="datetime-local" className={input} value={f.ends_at} onChange={(e) => set({ ends_at: e.target.value })} />
                        <p className={hint}>At most 90 days.</p>
                    </div>
                </div>

                <fieldset className="space-y-4 rounded-lg p-4 ring-1 ring-zinc-200">
                    <legend className="px-1 text-sm font-medium text-zinc-800">Who sees it</legend>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <div>
                            <label className={labelCls}>Countries</label>
                            <input className={input} value={f.countries} onChange={(e) => set({ countries: e.target.value })} placeholder="KE, UG" />
                            <p className={hint}>Empty: everywhere.</p>
                        </div>
                        <div>
                            <label className={labelCls}>Youngest</label>
                            <input type="number" min={18} className={input} value={f.age_min} onChange={(e) => set({ age_min: e.target.value })} />
                        </div>
                        <div>
                            <label className={labelCls}>Oldest</label>
                            <input type="number" min={18} className={input} value={f.age_max} onChange={(e) => set({ age_max: e.target.value })} placeholder="Any" />
                        </div>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-zinc-800">
                        <input type="checkbox" checked={f.near} onChange={(e) => set({ near: e.target.checked })} /> Only near a place
                    </label>
                    {f.near && (
                        <div className="grid gap-4 sm:grid-cols-4">
                            <div className="sm:col-span-2">
                                <label className={labelCls}>Place name</label>
                                <input className={input} value={f.near_label} onChange={(e) => set({ near_label: e.target.value })} placeholder="Westlands, Nairobi" />
                            </div>
                            <div>
                                <label className={labelCls}>Within (km)</label>
                                <input type="number" min={1} max={500} className={input} value={f.near_radius} onChange={(e) => set({ near_radius: e.target.value })} />
                            </div>
                            <div className="flex items-end">
                                <button type="button" className={outline} onClick={findPlace}>Use my location</button>
                            </div>
                            <div>
                                <label className={labelCls}>Latitude</label>
                                <input className={input} value={f.near_lat} onChange={(e) => set({ near_lat: e.target.value })} />
                            </div>
                            <div>
                                <label className={labelCls}>Longitude</label>
                                <input className={input} value={f.near_lng} onChange={(e) => set({ near_lng: e.target.value })} />
                            </div>
                        </div>
                    )}
                    <div>
                        <span className={labelCls}>Apps</span>
                        <div className="mt-1 flex gap-4">
                            {setup.platforms.map((p) => (
                                <label key={p} className="flex items-center gap-2 text-sm text-zinc-800">
                                    <input type="checkbox" checked={f.platforms.includes(p)} onChange={() => set({ platforms: toggle(f.platforms, p) })} />
                                    {p === 'ios' ? 'iPhone' : p === 'android' ? 'Android' : 'Website'}
                                </label>
                            ))}
                        </div>
                        <p className={hint}>None ticked: all of them. Adverts are never shown to anyone under 18.</p>
                    </div>
                </fieldset>

                <div>
                    <label className={labelCls}>Budget (KES)</label>
                    <input type="number" className={input} min={setup.settings.min_budget_kes} max={setup.settings.max_budget_kes} value={f.budget} onChange={(e) => set({ budget: e.target.value })} />
                    <p className={hint}>
                        {kes(setup.settings.min_budget_kes)} to {kes(setup.settings.max_budget_kes)}, paid once the advert is approved.
                        {estimate != null && ` About ${estimate.toLocaleString()} views.`} What isn’t used comes back as ad credit.
                    </p>
                </div>

                {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
                <div className="flex justify-end gap-3">
                    <button className={outline} onClick={onCancel}>Cancel</button>
                    <button className={primary} disabled={saving || uploading} onClick={save}>{saving ? 'Saving…' : 'Save draft'}</button>
                </div>
            </div>
            <div className="lg:col-span-2">
                <div className="sticky top-6 space-y-2">
                    <p className="text-xs font-medium uppercase text-zinc-500">Preview</p>
                    <Preview a={f} />
                </div>
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------
// One advert
// ---------------------------------------------------------------------------

function Detail({
    api, id, setup, say, onBack, onEdit, onChanged,
}: {
    api: AdvertsApi
    id: string
    setup: Setup
    say: (t: string, bad?: boolean) => void
    onBack: () => void
    onEdit: (a: Advert) => void
    onChanged: () => void
}) {
    const [data, setData] = useState<{ advert: Advert; days: DayStats[]; payment: Payment | null } | null>(null)
    const [busy, setBusy] = useState(false)
    const [phone, setPhone] = useState('')
    const [method, setMethod] = useState<PayMethod>('mpesa')
    const [waiting, setWaiting] = useState(false)
    const [confirmEnd, setConfirmEnd] = useState(false)
    const [showReceipt, setShowReceipt] = useState(false)
    const closeReceipt = useCallback(() => setShowReceipt(false), [])

    const load = useCallback(async () => {
        try {
            const d = await api.get(id)
            setData(d)
            // Back from Paystack (or reopened while a payment is under way): keep checking
            if (d.advert.status === 'awaiting_payment' && d.payment?.status === 'pending') setWaiting(true)
        } catch (e) {
            say((e as Error).message, true)
        }
    }, [api, id, say])
    useEffect(() => {
        load()
    }, [load])

    // After a payment starts: check every 4 s, for up to 2 minutes for M-Pesa and 15 for
    // Paystack (typing card details takes longer)
    const paystackPending = data?.payment?.status === 'pending' && data.payment.gateway === 'paystack'
    useEffect(() => {
        if (!waiting) return
        const tries = paystackPending ? 225 : 30
        let n = 0
        const t = setInterval(async () => {
            n += 1
            try {
                const p = await api.payment(id)
                if (p.status === 'live' || p.payment?.status === 'failed' || n > tries) {
                    setWaiting(false)
                    if (p.status === 'live') say('Paid. Your advert is running.')
                    else if (p.payment?.status === 'failed') say(p.payment.message || 'The payment didn’t go through. Try again.', true)
                    load()
                    onChanged()
                }
            } catch {
                /* keep trying */
            }
        }, 4000)
        return () => clearInterval(t)
    }, [waiting, paystackPending, api, id, say, load, onChanged])

    const act = async (fn: () => Promise<unknown>, done: string) => {
        setBusy(true)
        try {
            await fn()
            say(done)
            await load()
            onChanged()
        } catch (e) {
            say((e as Error).message, true)
        } finally {
            setBusy(false)
        }
    }

    if (!data) return <div className={card}><p className="text-sm text-zinc-500">Loading…</p></div>
    const { advert: a, days } = data
    const labels = Object.fromEntries(setup.slots.map((s) => [s.slot, s.label]))
    const left = Math.max(0, a.budget_kes - a.spent_kes)
    // As the server works it out: whole shillings of credit, the rest by M-Pesa
    const credit = Math.floor(Math.min(setup.credit_kes, a.budget_kes))
    const due = Math.ceil(a.budget_kes - credit)

    return (
        <div className="space-y-6">
            <button className="text-sm text-zinc-600 hover:text-zinc-900" onClick={onBack}>← All adverts</button>
            <div className="grid gap-6 lg:grid-cols-5">
                <div className="space-y-6 lg:col-span-3">
                    <div className={card}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h2 className="text-lg font-semibold text-zinc-900">{a.name}</h2>
                                <p className="text-sm text-zinc-500">{a.slots.map((s) => labels[s] ?? s).join(', ')} · {when(a.starts_at)} – {when(a.ends_at)}</p>
                            </div>
                            <Badge status={a.status} />
                        </div>

                        {a.status === 'rejected' && a.review_note && (
                            <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><strong>What to change:</strong> {a.review_note}</div>
                        )}
                        {a.status === 'stopped' && a.review_note && (
                            <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><strong>Why it was stopped:</strong> {a.review_note}</div>
                        )}
                        {a.status === 'awaiting_payment' && a.review_note && (
                            <div className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-900"><strong>From Kastaem:</strong> {a.review_note}</div>
                        )}

                        <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <Stat label="Views" value={a.views.toLocaleString()} />
                            <Stat label="Taps" value={`${a.clicks.toLocaleString()}${a.views ? ` (${((a.clicks / a.views) * 100).toFixed(1)}%)` : ''}`} />
                            <Stat label="Spent" value={kes(a.spent_kes)} />
                            <Stat label="Budget" value={kes(a.budget_kes)} />
                        </dl>
                        {(a.status === 'live' || a.status === 'paused') && (
                            <div className="mt-4 h-2 overflow-hidden rounded-full bg-zinc-100">
                                <div className="h-full bg-zinc-900" style={{ width: `${Math.min(100, (a.spent_kes / a.budget_kes) * 100)}%` }} />
                            </div>
                        )}
                        {a.returned_kes != null && a.returned_kes > 0 && <p className="mt-3 text-sm text-zinc-600">{kes(a.returned_kes)} came back as ad credit.</p>}
                    </div>

                    {a.status === 'awaiting_payment' && (
                        <div className={`${card} space-y-3`}>
                            <h3 className="font-semibold text-zinc-900">Pay to start</h3>
                            <p className="text-sm text-zinc-600">
                                Budget {kes(a.budget_kes)}
                                {credit > 0 && <> · {kes(credit)} from your ad credit</>}
                                {due > 0 && <> · <strong>{kes(due)} by M-Pesa</strong></>}
                            </p>
                            {due > 0 && !waiting && setup.paystack && (
                                <div className="flex flex-wrap gap-4 text-sm text-zinc-800">
                                    <label className="flex items-center gap-2">
                                        <input type="radio" name="pay-method" checked={method === 'mpesa'} onChange={() => setMethod('mpesa')} />
                                        M-Pesa
                                    </label>
                                    <label className="flex items-center gap-2">
                                        <input type="radio" name="pay-method" checked={method === 'paystack'} onChange={() => setMethod('paystack')} />
                                        Card, Airtel Money or PesaLink
                                    </label>
                                </div>
                            )}
                            {due > 0 && !waiting && method === 'mpesa' && (
                                <div>
                                    <label className={labelCls}>M-Pesa number</label>
                                    <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Leave empty to use your own number" />
                                </div>
                            )}
                            {due > 0 && !waiting && method === 'paystack' && (
                                <p className="text-sm text-zinc-600">You’ll finish on Paystack’s secure page. Kastaem never sees your card details.</p>
                            )}
                            {waiting ? (
                                paystackPending ? (
                                    <div className="space-y-2 text-sm text-zinc-700">
                                        <p>Finish paying on the Paystack page. This updates by itself once it’s paid.</p>
                                        <button className={outline} onClick={() => setWaiting(false)}>Pay another way</button>
                                    </div>
                                ) : (
                                    <p className="text-sm text-zinc-700">Check your phone and enter your M-Pesa PIN. Waiting for M-Pesa…</p>
                                )
                            ) : (
                                <button
                                    className={primary}
                                    disabled={busy}
                                    onClick={async () => {
                                        setBusy(true)
                                        try {
                                            const r = await api.pay(a.id, phone.trim() || undefined, due > 0 ? method : 'mpesa')
                                            if (r.paid) {
                                                say('Paid from your ad credit. Your advert is running.')
                                                await load()
                                                onChanged()
                                            } else if (r.checkout_url) {
                                                await load() // shows the Paystack payment as pending
                                                await api.openCheckout(r.checkout_url)
                                            } else {
                                                setWaiting(true)
                                            }
                                        } catch (e) {
                                            say((e as Error).message, true)
                                        } finally {
                                            setBusy(false)
                                        }
                                    }}
                                >
                                    {due > 0 ? `Pay ${kes(due)}${method === 'paystack' ? ' on Paystack' : ''}` : 'Pay with ad credit'}
                                </button>
                            )}
                        </div>
                    )}

                    {days.length > 0 && (
                        <div className={card}>
                            <h3 className="mb-3 font-semibold text-zinc-900">By day</h3>
                            <table className="w-full text-sm">
                                <thead className="text-left text-xs text-zinc-500"><tr><th className="pb-2">Day</th><th>Views</th><th>Taps</th><th>Spent</th></tr></thead>
                                <tbody>
                                    {days.slice(-30).reverse().map((d) => (
                                        <tr key={d.day} className="border-t border-zinc-100">
                                            <td className="py-1.5">{new Date(d.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td>
                                            <td>{d.views}</td><td>{d.clicks}</td><td>{kes(d.spent_kes)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                        {(a.status === 'draft' || a.status === 'rejected') && <button className={outline} disabled={busy} onClick={() => onEdit(a)}>Change</button>}
                        {a.status === 'draft' && (
                            <button className={primary} disabled={busy || !setup.organisation.verified || !setup.settings.accepting_adverts} onClick={() => act(() => api.submit(a.id), 'Sent for review. We’ll email you when it’s checked.')}>
                                Send for review
                            </button>
                        )}
                        {(a.status === 'in_review' || a.status === 'awaiting_payment') && (
                            <button className={outline} disabled={busy || waiting} onClick={() => act(() => api.withdraw(a.id), 'Back to draft')}>Withdraw</button>
                        )}
                        {a.paid_at && <button className={outline} onClick={() => setShowReceipt(true)}>Receipt</button>}
                        {a.status === 'live' && <button className={outline} disabled={busy} onClick={() => act(() => api.pause(a.id), 'Paused')}>Pause</button>}
                        {a.status === 'paused' && <button className={primary} disabled={busy} onClick={() => act(() => api.resume(a.id), 'Running again')}>Resume</button>}
                        {(a.status === 'live' || a.status === 'paused') && (
                            confirmEnd ? (
                                <>
                                    <span className="self-center text-sm text-zinc-700">End now? {kes(left)} comes back as ad credit.</span>
                                    <button className={danger} disabled={busy} onClick={() => act(() => api.end(a.id), 'Ended. What it didn’t use is back as ad credit.')}>End advert</button>
                                    <button className={outline} onClick={() => setConfirmEnd(false)}>Keep it</button>
                                </>
                            ) : (
                                <button className={outline} onClick={() => setConfirmEnd(true)}>End now</button>
                            )
                        )}
                        {(a.status === 'draft' || a.status === 'rejected') && (
                            <button className={`${btn} text-red-600 hover:bg-red-50`} disabled={busy} onClick={() => act(async () => { await api.remove(a.id); onBack() }, 'Deleted')}>Delete</button>
                        )}
                    </div>
                </div>
                <div className="lg:col-span-2">
                    <Preview a={a} />
                    <p className="mt-3 text-center text-xs text-zinc-500">
                        {a.destination_kind === 'org' ? 'Opens your Kastaem page' : `Opens ${a.destination}`}
                        {a.country_codes?.length ? ` · ${a.country_codes.join(', ')}` : ''}
                        {a.near_label ? ` · within ${a.near_radius_km} km of ${a.near_label}` : ''} · ages {a.age_min}{a.age_max ? `–${a.age_max}` : '+'}
                    </p>
                </div>
            </div>
            {showReceipt && <ReceiptView api={api} id={a.id} say={say} onClose={closeReceipt} />}
        </div>
    )
}

/** A paid advert's receipt, over the page, ready to print or save as PDF. */
function ReceiptView({ api, id, say, onClose }: { api: AdvertsApi; id: string; say: (t: string, bad?: boolean) => void; onClose: () => void }) {
    const [r, setR] = useState<Receipt | null>(null)
    useEffect(() => {
        api.receipt(id).then(setR).catch((e) => { say((e as Error).message, true); onClose() })
    }, [api, id, say, onClose])
    const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-zinc-900/40 p-4 print:static print:bg-white print:p-0">
            {/* When printing, only the receipt is shown */}
            <style>{`@media print { body * { visibility: hidden !important; } #advert-receipt, #advert-receipt * { visibility: visible !important; } #advert-receipt { position: absolute; left: 0; top: 0; width: 100%; box-shadow: none; } }`}</style>
            <div id="advert-receipt" className="mx-auto max-w-2xl rounded-xl bg-white p-8 shadow-xl">
                {!r ? (
                    <p className="text-sm text-zinc-500">Loading…</p>
                ) : (
                    <div className="space-y-6 text-sm text-zinc-800">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-xl font-semibold text-zinc-900">{r.seller.name}</p>
                                {r.seller.address && <p className="text-zinc-600">{r.seller.address}</p>}
                                {r.seller.email && <p className="text-zinc-600">{r.seller.email}</p>}
                                {r.seller.kra_pin && <p className="text-zinc-600">KRA PIN {r.seller.kra_pin}</p>}
                            </div>
                            <div className="text-right">
                                <p className="text-lg font-semibold uppercase tracking-wide text-zinc-900">Receipt</p>
                                <p className="text-zinc-600">{r.number}</p>
                                <p className="text-zinc-600">{day(r.issued_at)}</p>
                            </div>
                        </div>
                        <div>
                            <p className="text-xs uppercase tracking-wide text-zinc-500">Received from</p>
                            <p className="font-medium text-zinc-900">{r.billed_to.name}</p>
                            {r.billed_to.email && <p className="text-zinc-600">{r.billed_to.email}</p>}
                            {r.billed_to.kra_pin && <p className="text-zinc-600">KRA PIN {r.billed_to.kra_pin}</p>}
                        </div>
                        <table className="w-full">
                            <thead className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500">
                                <tr><th className="pb-2">Description</th><th className="pb-2 text-right">Amount</th></tr>
                            </thead>
                            <tbody>
                                {r.items.map((it, i) => (
                                    <tr key={i} className="border-b border-zinc-100 align-top">
                                        <td className="py-3">
                                            <p className="font-medium text-zinc-900">{it.description}</p>
                                            <p className="text-zinc-600">{it.detail}</p>
                                            <p className="text-zinc-600">{day(it.starts_at)} – {day(it.ends_at)}</p>
                                        </td>
                                        <td className="py-3 text-right">{kes(it.amount_kes)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr><td className="pt-3 font-semibold text-zinc-900">Total</td><td className="pt-3 text-right font-semibold text-zinc-900">{kes(r.total_kes)}</td></tr>
                            </tfoot>
                        </table>
                        <div>
                            <p className="mb-1 text-xs uppercase tracking-wide text-zinc-500">Paid by</p>
                            {r.payments.map((p, i) => (
                                <div key={i} className="flex justify-between">
                                    <span>{p.method}{p.reference ? ` · ${p.reference}` : ''} · {day(p.paid_at)}</span>
                                    <span>{kes(p.amount_kes)}</span>
                                </div>
                            ))}
                        </div>
                        <p className="text-xs text-zinc-500">{r.note}</p>
                        <div className="flex justify-end gap-3 print:hidden">
                            <button className={outline} onClick={onClose}>Close</button>
                            <button className={primary} onClick={() => window.print()}>Print / Save as PDF</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-xs text-zinc-500">{label}</dt>
            <dd className="mt-0.5 font-semibold text-zinc-900 tabular-nums">{value}</dd>
        </div>
    )
}

// ---------------------------------------------------------------------------
// Ad credit
// ---------------------------------------------------------------------------

const CREDIT_KIND: Record<string, string> = {
    returned: 'Came back',
    used: 'Used',
    refunded: 'Refund',
    released: 'Refund declined, credit back',
}

function CreditView({ api, credit, say, onBack, onChanged }: { api: AdvertsApi; credit: Credit; say: (t: string, bad?: boolean) => void; onBack: () => void; onChanged: () => void }) {
    const [sendTo, setSendTo] = useState('')
    const [busy, setBusy] = useState(false)
    const waitingRefund = credit.refunds.some((r) => r.status === 'requested')
    return (
        <div className="space-y-6">
            <button className="text-sm text-zinc-600 hover:text-zinc-900" onClick={onBack}>← All adverts</button>
            <div className={card}>
                <p className="text-sm text-zinc-500">Ad credit</p>
                <p className="mt-1 text-3xl font-semibold text-zinc-900">{kes(credit.balance_kes)}</p>
                <p className="mt-2 text-sm text-zinc-600">
                    What your adverts didn’t use. It’s used first when you pay for your next advert, or you can ask for it back.
                </p>
                {credit.balance_kes >= 1 && !waitingRefund && (
                    <div className="mt-4 flex flex-wrap items-end gap-3">
                        <div className="min-w-64 flex-1">
                            <label className={labelCls}>Send it to</label>
                            <input className={input} value={sendTo} onChange={(e) => setSendTo(e.target.value)} placeholder="M-Pesa number, or bank name and account number" />
                        </div>
                        <button
                            className={outline}
                            disabled={busy || sendTo.trim().length < 5}
                            onClick={async () => {
                                setBusy(true)
                                try {
                                    await api.askRefund(sendTo.trim())
                                    say('Asked. Kastaem sends refunds within 5 working days.')
                                    onChanged()
                                } catch (e) {
                                    say((e as Error).message, true)
                                } finally {
                                    setBusy(false)
                                }
                            }}
                        >
                            Ask for a refund
                        </button>
                    </div>
                )}
                {waitingRefund && <p className="mt-3 text-sm text-amber-800">A refund is on its way. Kastaem sends refunds within 5 working days.</p>}
            </div>
            {credit.refunds.length > 0 && (
                <div className={card}>
                    <h3 className="mb-2 font-semibold text-zinc-900">Refunds</h3>
                    <ul className="space-y-1 text-sm text-zinc-700">
                        {credit.refunds.map((r) => (
                            <li key={r.id}>
                                {when(r.created_at)} · {kes(r.amount_kes)} · {r.status === 'requested' ? 'on its way' : r.status === 'sent' ? `sent (${r.method} ${r.reference})` : `declined${r.note ? `: ${r.note}` : ''}`}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div className={card}>
                <h3 className="mb-2 font-semibold text-zinc-900">History</h3>
                {credit.history.length === 0 ? <p className="text-sm text-zinc-500">Nothing yet.</p> : (
                    <ul className="divide-y divide-zinc-100 text-sm">
                        {credit.history.map((h, i) => (
                            <li key={i} className="flex justify-between py-2">
                                <span className="text-zinc-700">{when(h.created_at)} · {CREDIT_KIND[h.kind] ?? h.kind}{h.advert_name ? ` · ${h.advert_name}` : ''}</span>
                                <span className={h.amount_kes < 0 ? 'text-zinc-900' : 'text-green-700'}>{h.amount_kes > 0 ? '+' : ''}{kes(h.amount_kes)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
