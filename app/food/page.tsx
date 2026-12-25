'use client'

/**
 * Food ordering, for restaurants, cafés and fast food (backend src/food/kitchen.rs;
 * docs/food-ordering.md). Customers find the restaurant in the Spreang app, order from the
 * menu, and pay Kastaem (M-Pesa, card, later the wallet). The kitchen accepts each order
 * here, marks it ready, hands it over against the customer's 4-digit code (or QR), or sends
 * it with its own rider. Kastaem pays the restaurant once the order is complete.
 *
 * Who: the administrator everything; staff with Manage food for the menu, the restaurant's
 * details and reports; staff with Handle food orders for the orders board and marking dishes
 * sold out. Only Food & beverage businesses may sell; they ask Kastaem with their food
 * hygiene licence and business permit, and can set up the menu while they wait.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownIcon, ArrowUpIcon, MagnifyingGlassIcon, PlusIcon, TrashIcon } from '@heroicons/react/16/solid'
import { AccountType } from '@/lib/roles'
import {
    type FoodReport,
    type ItemInput,
    type KitchenOrder,
    type KitchenStatus,
    type MenuItem,
    type MenuSection,
    type Opening,
    type OptionGroup,
    type ProfileInput,
    DAY_LABEL,
    foodApi,
    kes,
    METHOD_LABEL,
    MODE_LABEL,
    ORDER_COLOR,
    TAG_LABEL,
} from '@/lib/food-api'
import { usePhoto } from '@/components/door/PassHolderCard'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../components/kastaem-kit'
import { Button } from '../components/button'
import { Input } from '../components/input'
import { Textarea } from '../components/textarea'
import { Select } from '../components/select'
import { Badge } from '../components/badge'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../components/dialog'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')
const time = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : '')
const when = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
const isoDay = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const }
const STATUS_KEY = ['food', 'status']
const MENU_KEY = ['food', 'menu']

type View = 'orders' | 'menu' | 'restaurant' | 'reports'

export default function FoodPage() {
    return (
        <DesktopPage allow={(u) => u.accountType === AccountType.Business} elsewhere="/dashboard">
            {() => <Food />}
        </DesktopPage>
    )
}

function Food() {
    const q = useQuery({
        queryKey: STATUS_KEY,
        queryFn: foodApi.status,
        ...FRESH,
        // While Kastaem looks at the request, check every 30 seconds
        refetchInterval: (x) => (x.state.data?.restaurant?.status === 'pending' ? 30_000 : 60_000),
    })
    const s = q.data
    const [view, setView] = useState<View>('orders')
    const tabs = useMemo(() => {
        if (!s?.eligible) return []
        const p = s.permissions
        const t: { id: View; label: string; count?: number }[] = []
        if (s.enabled && (p.orders || p.manage)) t.push({ id: 'orders', label: 'Orders', count: s.counts.waiting || undefined })
        if (p.manage || p.orders) t.push({ id: 'menu', label: 'Menu' })
        if (p.manage) t.push({ id: 'restaurant', label: 'Restaurant' })
        if (s.enabled && p.manage) t.push({ id: 'reports', label: 'Reports' })
        return t
    }, [s])
    const current = tabs.some((t) => t.id === view) ? view : tabs[0]?.id

    return (
        <div className="space-y-6">
            <PageHeader
                title="Food orders"
                description="Customers order from your menu in the Spreang app and pay Kastaem. Accept each order here, mark it ready, and hand it over against the customer's code. Kastaem pays you once it's complete."
            />
            {q.isLoading && <LoadingRows />}
            {q.error && <Notice tone="error">{msg(q.error)}</Notice>}
            {s && !s.eligible && <Notice>{s.notEligibleText}</Notice>}
            {s?.eligible && (
                <>
                    {s.enabled && !s.settings.ordersEnabled && <Notice tone="attention">Kastaem has paused food ordering for now. Orders already placed carry on.</Notice>}
                    {!s.enabled && <AskKastaem status={s} />}
                    {s.enabled && (s.permissions.orders || s.permissions.manage) && <OpenBar status={s} />}
                    {tabs.length === 0 && <Notice>Ask your administrator for the Manage food or Handle food orders permission.</Notice>}
                    {current && <Tabs<View> tabs={tabs} value={current} onChange={setView} />}
                    {current === 'orders' && <OrdersBoard status={s} />}
                    {current === 'menu' && <MenuEditor status={s} />}
                    {current === 'restaurant' && <RestaurantForm status={s} />}
                    {current === 'reports' && <Reports />}
                </>
            )}
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Asking Kastaem
// ---------------------------------------------------------------------------------

function AskKastaem({ status }: { status: KitchenStatus }) {
    const qc = useQueryClient()
    const r = status.restaurant
    const [form, setForm] = useState({ hygieneLicenceNo: r?.hygieneLicenceNo ?? '', businessPermitNo: r?.businessPermitNo ?? '', note: '' })
    const [error, setError] = useState<string | null>(null)
    const send = useMutation({
        mutationFn: (fn: () => Promise<KitchenStatus>) => fn(),
        onMutate: () => setError(null),
        onSuccess: (next) => qc.setQueryData(STATUS_KEY, next),
        onError: (e) => setError(msg(e)),
    })
    if (r?.status === 'pending') {
        return (
            <Panel title="Your request is with Kastaem">
                <p className="text-sm text-zinc-600 dark:text-zinc-300">
                    Sent {when(r.requestedAt)} with hygiene licence {r.hygieneLicenceNo} and business permit {r.businessPermitNo}. Kastaem checks them and looks
                    at your menu, usually within two working days, and emails you. You can keep working on the menu meanwhile.
                </p>
                {error && <Notice tone="error">{error}</Notice>}
                {status.permissions.admin && (
                    <Button plain className="mt-3" disabled={send.isPending} onClick={() => confirm('Withdraw your request?') && send.mutate(foodApi.withdraw)}>
                        Withdraw request
                    </Button>
                )}
            </Panel>
        )
    }
    if (r?.status === 'suspended') {
        return <Notice tone="attention">Kastaem has paused food ordering for {status.businessName}{r.decisionNote ? `: ${r.decisionNote}` : ''}. Contact Kastaem support.</Notice>
    }
    return (
        <Panel title="Sell food on Kastaem">
            {r?.status === 'declined' && <Notice tone="attention">Kastaem couldn&apos;t switch ordering on last time: {r.decisionNote}. Sort that out, then ask again.</Notice>}
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
                <li>Fill in the Restaurant tab: name, where you are, opening hours, a phone number, pickup or delivery.</li>
                <li>Add at least 3 dishes on the Menu tab, with prices and photos.</li>
                <li>Send Kastaem your county food hygiene licence (or health certificate) and single business permit numbers below.</li>
            </ol>
            {status.missing.length > 0 && <Notice>Still to add: {status.missing.join('; ')}.</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
            {status.permissions.admin ? (
                <>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <Field label="Food hygiene licence or health certificate number">
                            <Input value={form.hygieneLicenceNo} onChange={(e) => setForm({ ...form, hygieneLicenceNo: e.target.value })} />
                        </Field>
                        <Field label="Single business permit number">
                            <Input value={form.businessPermitNo} onChange={(e) => setForm({ ...form, businessPermitNo: e.target.value })} />
                        </Field>
                        <Field label="Anything Kastaem should know (optional)" wide>
                            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                        </Field>
                    </div>
                    <Button color="dark/zinc" className="mt-4" disabled={send.isPending || status.missing.length > 0} onClick={() => send.mutate(() => foodApi.request(form))}>
                        Send request
                    </Button>
                </>
            ) : (
                <p className="mt-3 text-sm text-zinc-500">Your administrator sends the request once the restaurant and menu are ready.</p>
            )}
        </Panel>
    )
}

/** Taking orders right now, and what's waiting */
function OpenBar({ status }: { status: KitchenStatus }) {
    const qc = useQueryClient()
    const r = status.restaurant!
    const toggle = useMutation({ mutationFn: foodApi.accepting, onSuccess: (next) => qc.setQueryData(STATUS_KEY, next) })
    return (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
                <span className={r.acceptingOrders && r.openNow ? 'size-3 rounded-full bg-green-500' : 'size-3 rounded-full bg-zinc-400'} />
                <div>
                    <p className="font-medium text-ink">{!r.acceptingOrders ? 'Not taking orders' : r.openNow ? 'Taking orders' : 'Closed now'}</p>
                    <p className="text-sm text-zinc-500">{r.acceptingOrders ? r.openText : 'Customers see you as closed until you switch orders back on.'}</p>
                </div>
            </div>
            <div className="flex items-center gap-6 text-sm text-zinc-600 dark:text-zinc-300">
                <span>
                    <b className="text-ink">{status.counts.waiting}</b> waiting
                </span>
                <span>
                    <b className="text-ink">{status.counts.inProgress}</b> in progress
                </span>
                <span>
                    <b className="text-ink">{status.counts.completedToday}</b> done today
                </span>
                <Button
                    {...(r.acceptingOrders ? { outline: true } : { color: 'green' as const })}
                    disabled={toggle.isPending}
                    onClick={() => (!r.acceptingOrders || confirm('Stop taking new orders? Orders already placed carry on.')) && toggle.mutate(!r.acceptingOrders)}
                >
                    {r.acceptingOrders ? 'Pause new orders' : 'Take orders'}
                </Button>
            </div>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------------

/** A short chime when a new order arrives */
function chime() {
    try {
        const ctx = new AudioContext()
        ;[0, 0.18].forEach((t, i) => {
            const o = ctx.createOscillator()
            const g = ctx.createGain()
            o.frequency.value = i ? 1046 : 784
            g.gain.setValueAtTime(0.2, ctx.currentTime + t)
            g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.35)
            o.connect(g).connect(ctx.destination)
            o.start(ctx.currentTime + t)
            o.stop(ctx.currentTime + t + 0.4)
        })
    } catch {
        // no sound on this computer
    }
}

function OrdersBoard({ status }: { status: KitchenStatus }) {
    const qc = useQueryClient()
    const [view, setView] = useState<'live' | 'today' | 'past'>('live')
    const [search, setSearch] = useState('')
    const [q, setQ] = useState('')
    const orders = useQuery({
        queryKey: ['food', 'orders', view, q],
        queryFn: () => foodApi.orders(view, q || undefined),
        ...FRESH,
        refetchInterval: view === 'live' ? 10_000 : false,
    })
    const seen = useRef<Set<string> | null>(null)
    useEffect(() => {
        if (view !== 'live' || !orders.data) return
        const placed = orders.data.filter((o) => o.status === 'placed').map((o) => o.id)
        if (seen.current && placed.some((id) => !seen.current!.has(id))) {
            chime()
            qc.invalidateQueries({ queryKey: STATUS_KEY })
        }
        seen.current = new Set(placed)
    }, [orders.data, view, qc])
    const list = orders.data ?? []
    const columns: { title: string; hint: string; items: KitchenOrder[] }[] = [
        { title: 'New', hint: `Accept within ${status.settings.acceptWithinMinutes} minutes or Kastaem refunds the customer`, items: list.filter((o) => o.status === 'placed') },
        { title: 'Preparing', hint: 'Mark ready when the food is packed', items: list.filter((o) => o.status === 'preparing') },
        { title: 'Ready and on the way', hint: 'Hand over against the customer’s code', items: list.filter((o) => o.status === 'ready' || o.status === 'on_the_way') },
    ]
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                    {(['live', 'today', 'past'] as const).map((v) => (
                        <Button key={v} {...(view === v ? { color: 'dark/zinc' as const } : { plain: true })} onClick={() => setView(v)}>
                            {v === 'live' ? 'Now' : v === 'today' ? 'Today' : 'Past'}
                        </Button>
                    ))}
                </div>
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault()
                        setQ(search.trim())
                    }}
                >
                    <Input placeholder="Order code, name or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
                    <Button type="submit" outline>
                        <MagnifyingGlassIcon />
                    </Button>
                </form>
            </div>
            {orders.error && <Notice tone="error">{msg(orders.error)}</Notice>}
            {orders.isLoading && <LoadingRows />}
            {view === 'live' && !q ? (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {columns.map((c) => (
                        <div key={c.title} className="space-y-3">
                            <div>
                                <h3 className="font-display font-semibold text-ink">
                                    {c.title} <span className="text-zinc-400">{c.items.length}</span>
                                </h3>
                                <p className="text-xs text-zinc-500">{c.hint}</p>
                            </div>
                            {c.items.length === 0 && <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-zinc-400">Nothing here</div>}
                            {c.items.map((o) => (
                                <OrderCard key={o.id} order={o} status={status} />
                            ))}
                        </div>
                    ))}
                </div>
            ) : list.length === 0 && !orders.isLoading ? (
                <EmptyState title="No orders" text={q ? 'Nothing matches that search.' : 'Orders show here once customers pay.'} />
            ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {list.map((o) => (
                        <OrderCard key={o.id} order={o} status={status} />
                    ))}
                </div>
            )}
        </div>
    )
}

function Minutes({ until }: { until: string | null }) {
    const [, tick] = useState(0)
    useEffect(() => {
        const t = setInterval(() => tick((n) => n + 1), 15_000)
        return () => clearInterval(t)
    }, [])
    if (!until) return null
    const m = Math.round((new Date(until).getTime() - Date.now()) / 60_000)
    return <span className={m <= 2 ? 'font-semibold text-red-600' : 'text-zinc-500'}>{m > 0 ? `${m} min left` : 'time is up'}</span>
}

type Act = 'accept' | 'reject' | 'cancel' | 'send' | 'complete' | null

function OrderCard({ order: o, status }: { order: KitchenOrder; status: KitchenStatus }) {
    const qc = useQueryClient()
    const [act, setAct] = useState<Act>(null)
    const [error, setError] = useState<string | null>(null)
    const run = useMutation({
        mutationFn: (fn: () => Promise<KitchenOrder>) => fn(),
        onMutate: () => setError(null),
        onSuccess: () => {
            setAct(null)
            qc.invalidateQueries({ queryKey: ['food', 'orders'] })
            qc.invalidateQueries({ queryKey: STATUS_KEY })
        },
        onError: (e) => setError(msg(e)),
    })
    const live = ['placed', 'preparing', 'ready', 'on_the_way'].includes(o.status)
    return (
        <div className={o.status === 'placed' ? 'card p-4 ring-2 ring-orange-400' : 'card p-4'}>
            <div className="flex items-start justify-between gap-2">
                <div>
                    <p className="font-display text-lg font-semibold tracking-wider text-ink">{o.code}</p>
                    <p className="text-xs text-zinc-500">
                        {time(o.paidAt ?? o.createdAt)} · {MODE_LABEL[o.mode]} · {METHOD_LABEL[o.method]}
                    </p>
                </div>
                <div className="text-right">
                    <Badge color={ORDER_COLOR[o.status]}>{o.statusText}</Badge>
                    {o.status === 'placed' && (
                        <p className="mt-1 text-xs">
                            <Minutes until={o.acceptBy} />
                        </p>
                    )}
                    {o.status === 'preparing' && o.readyEstimate && <p className="mt-1 text-xs text-zinc-500">ready by {time(o.readyEstimate)}</p>}
                </div>
            </div>
            <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                {o.items.map((i) => (
                    <li key={i.line}>
                        <span className="font-semibold">{i.quantity}×</span> {i.name}
                        {i.choices.length > 0 && <span className="text-zinc-500"> · {i.choices.join(', ')}</span>}
                        {i.note && <span className="block pl-5 text-xs text-amber-700 dark:text-amber-400">“{i.note}”</span>}
                    </li>
                ))}
            </ul>
            {o.note && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Note: {o.note}</p>}
            <div className="mt-3 space-y-0.5 text-sm text-zinc-600 dark:text-zinc-300">
                <p>
                    {o.customer.name} · <a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a>
                </p>
                {o.mode !== 'pickup' && (
                    <p>
                        {o.address}
                        {o.addressNotes ? ` (${o.addressNotes})` : ''}
                        {o.km != null ? ` · ${Number(o.km).toFixed(1)} km` : ''}
                        {o.latitude != null && (
                            <>
                                {' · '}
                                <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${o.latitude},${o.longitude}`}>
                                    directions
                                </a>
                            </>
                        )}
                    </p>
                )}
                {o.riderName && !o.kastaemDelivery?.rider && (
                    <p>
                        Rider: {o.riderName} {o.riderPhone}
                    </p>
                )}
                {o.mode === 'kastaem' && live && <KastaemRider order={o} />}
                <p className="font-medium text-ink">
                    {kes(o.totalKes)} paid · you get {kes(o.earnedKes)}
                    {Number(o.refundedKes) > 0 ? ` · ${kes(o.refundedKes)} refunded` : ''}
                </p>
                {o.cancelReason && <p className="text-red-600">{o.cancelReason}</p>}
                {o.rating && (
                    <p>
                        {'★'.repeat(o.rating)}
                        {'☆'.repeat(5 - o.rating)} {o.review}
                    </p>
                )}
            </div>
            {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            {live && (
                <div className="mt-4 flex flex-wrap gap-2">
                    {o.status === 'placed' && (
                        <>
                            <Button color="green" onClick={() => setAct('accept')}>
                                Accept
                            </Button>
                            <Button plain onClick={() => setAct('reject')}>
                                Can&apos;t do it
                            </Button>
                        </>
                    )}
                    {o.status === 'preparing' && (
                        <Button color="dark/zinc" disabled={run.isPending} onClick={() => run.mutate(() => foodApi.ready(o.id))}>
                            Ready
                        </Button>
                    )}
                    {(o.status === 'preparing' || o.status === 'ready') && o.mode === 'own' && (
                        <Button outline onClick={() => setAct('send')}>
                            Send with rider
                        </Button>
                    )}
                    {(o.status === 'preparing' || o.status === 'ready') && o.mode === 'kastaem' && ['expired', 'cancelled', 'failed'].includes(o.kastaemDelivery?.status ?? '') && (
                        <Button color="dark/zinc" disabled={run.isPending} onClick={() => run.mutate(() => foodApi.kastaemRider(o.id))}>
                            Find a Kastaem rider again
                        </Button>
                    )}
                    {(o.status === 'preparing' || o.status === 'ready') && o.mode === 'kastaem' && !['assigned', 'picked_up'].includes(o.kastaemDelivery?.status ?? '') && (
                        <Button outline onClick={() => setAct('send')}>
                            Send with our own rider
                        </Button>
                    )}
                    {/* A Kastaem rider collects with the order code and hands over at the door */}
                    {o.mode !== 'kastaem' && (o.status === 'ready' || o.status === 'on_the_way' || o.status === 'preparing') && (
                        <Button {...(o.status === 'preparing' ? { plain: true } : { color: 'dark/zinc' as const })} onClick={() => setAct('complete')}>
                            Hand over
                        </Button>
                    )}
                    {o.status !== 'placed' && (
                        <Button plain onClick={() => setAct('cancel')}>
                            Cancel
                        </Button>
                    )}
                </div>
            )}
            {act === 'accept' && (
                <AcceptDialog
                    defaultMinutes={status.restaurant?.prepMinutes ?? 20}
                    busy={run.isPending}
                    error={error}
                    onClose={() => setAct(null)}
                    onAccept={(m) => run.mutate(() => foodApi.accept(o.id, m))}
                />
            )}
            {(act === 'reject' || act === 'cancel') && (
                <ReasonDialog
                    title={act === 'reject' ? `Can’t take order ${o.code}` : `Cancel order ${o.code}`}
                    text={`The customer gets all ${kes(o.totalKes)} back and sees your reason.`}
                    busy={run.isPending}
                    error={error}
                    onClose={() => setAct(null)}
                    onSave={(r) => run.mutate(() => (act === 'reject' ? foodApi.reject(o.id, r) : foodApi.cancel(o.id, r)))}
                />
            )}
            {act === 'send' && <SendDialog code={o.code} busy={run.isPending} error={error} onClose={() => setAct(null)} onSend={(n, p) => run.mutate(() => foodApi.send(o.id, n, p))} />}
            {act === 'complete' && (
                <CompleteDialog order={o} busy={run.isPending} error={error} onClose={() => setAct(null)} onSave={(c) => run.mutate(() => foodApi.complete(o.id, c))} />
            )}
        </div>
    )
}

/** Where the Kastaem rider is with this order */
function KastaemRider({ order: o }: { order: KitchenOrder }) {
    const d = o.kastaemDelivery
    if (!d) return <p className="text-zinc-500">A Kastaem rider is found once you accept it.</p>
    const r = d.rider
    const text = (() => {
        switch (d.status) {
            case 'searching':
                return d.searchFrom && new Date(d.searchFrom) > new Date()
                    ? `Kastaem looks for a rider from ${time(d.searchFrom)}, a little before it's ready.`
                    : `Looking for a Kastaem rider${d.searchUntil ? ` until ${time(d.searchUntil)}` : ''}.`
            case 'assigned':
                return `${r?.name ?? 'A rider'}${r?.plate ? ` (${r.plate})` : ''} is coming to collect it. They give the order code ${o.code}.`
            case 'picked_up':
                return `${r?.name ?? 'The rider'} has it and is taking it to the customer.`
            case 'delivered':
                return 'Delivered.'
            case 'expired':
                return 'No Kastaem rider took it in time. Look again, or send it with your own rider (the delivery fee becomes yours).'
            default:
                return d.failure ?? d.statusText
        }
    })()
    return (
        <p className={d.status === 'expired' ? 'rounded-lg bg-amber-50 p-2 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : ''}>
            <span className="font-medium text-ink">Kastaem rider:</span> {text}
            {r?.phone && ['assigned', 'picked_up'].includes(d.status) && (
                <>
                    {' '}
                    <a className="underline" href={`tel:${r.phone}`}>
                        {r.phone}
                    </a>
                </>
            )}
        </p>
    )
}

type DialogBase = { busy: boolean; error: string | null; onClose: () => void }

function AcceptDialog({ defaultMinutes, onAccept, busy, error, onClose }: DialogBase & { defaultMinutes: number; onAccept: (m: number) => void }) {
    const [m, setM] = useState(defaultMinutes)
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Accept the order</DialogTitle>
            <DialogBody>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">How long until it&apos;s ready? The customer sees this.</p>
                <div className="flex flex-wrap gap-2">
                    {[10, 15, 20, 30, 45, 60].map((n) => (
                        <Button key={n} {...(m === n ? { color: 'dark/zinc' as const } : { outline: true })} onClick={() => setM(n)}>
                            {n} min
                        </Button>
                    ))}
                </div>
                <div className="mt-3 w-32">
                    <Input type="number" min={5} max={240} value={m} onChange={(e) => setM(Number(e.target.value))} />
                </div>
                {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Back
                </Button>
                <Button color="green" disabled={busy} onClick={() => onAccept(m)}>
                    Accept, ready in {m} min
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ReasonDialog({ title, text, onSave, busy, error, onClose }: DialogBase & { title: string; text: string; onSave: (r: string) => void }) {
    const [r, setR] = useState('')
    const quick = ['Sold out', 'Closing early today', 'Too busy right now', 'Can’t deliver there']
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{title}</DialogTitle>
            <DialogBody>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">{text}</p>
                <div className="mb-3 flex flex-wrap gap-2">
                    {quick.map((x) => (
                        <Button key={x} outline onClick={() => setR(x)}>
                            {x}
                        </Button>
                    ))}
                </div>
                <Textarea rows={2} value={r} onChange={(e) => setR(e.target.value)} placeholder="Why, in words the customer will see" />
                {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Back
                </Button>
                <Button color="red" disabled={busy || r.trim().length < 3} onClick={() => onSave(r.trim())}>
                    Refund and cancel
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function SendDialog({ code, onSend, busy, error, onClose }: DialogBase & { code: string; onSend: (name: string, phone: string) => void }) {
    const [name, setName] = useState('')
    const [phone, setPhone] = useState('')
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Send order {code}</DialogTitle>
            <DialogBody>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">
                    The customer sees who&apos;s coming. The rider takes the customer&apos;s 4-digit code at the door; enter it with Hand over, or the customer taps
                    &quot;Received&quot;.
                </p>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Rider's name">
                        <Input value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                    <Field label="Rider's phone (optional)">
                        <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                    </Field>
                </div>
                {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Back
                </Button>
                <Button color="dark/zinc" disabled={busy || name.trim().length < 2} onClick={() => onSend(name.trim(), phone.trim())}>
                    On the way
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function CompleteDialog({ order, onSave, busy, error, onClose }: DialogBase & { order: KitchenOrder; onSave: (code: string) => void }) {
    const [code, setCode] = useState('')
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Hand over order {order.code}</DialogTitle>
            <DialogBody>
                <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-300">
                    Ask the customer for the 4-digit code in their app, or scan their order QR with the desk scanner into the box.
                </p>
                <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && onSave(code.trim())} placeholder="1234" />
                {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Back
                </Button>
                <Button color="green" disabled={busy || !code.trim()} onClick={() => onSave(code.trim())}>
                    Handed over
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------------

function MenuEditor({ status }: { status: KitchenStatus }) {
    const qc = useQueryClient()
    const manage = status.permissions.manage
    const menu = useQuery({ queryKey: MENU_KEY, queryFn: foodApi.menu, ...FRESH })
    const [error, setError] = useState<string | null>(null)
    const [editing, setEditing] = useState<{ item: MenuItem | null; sectionId: string | null } | null>(null)
    const run = useMutation({
        mutationFn: (fn: () => Promise<{ sections: MenuSection[] }>) => fn(),
        onMutate: () => setError(null),
        onSuccess: (next) => {
            qc.setQueryData(MENU_KEY, (old: object | undefined) => ({ ...old, ...next }))
            qc.invalidateQueries({ queryKey: STATUS_KEY })
        },
        onError: (e) => setError(msg(e)),
    })
    const sections = menu.data?.sections ?? []
    const named = sections.filter((s) => s.id)
    const move = (i: number, by: number) => {
        const ids = named.map((s) => s.id!) as string[]
        const j = i + by
        if (j < 0 || j >= ids.length) return
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
        run.mutate(() => foodApi.orderSections(ids))
    }
    if (menu.isLoading) return <LoadingRows />
    if (menu.error) return <Notice tone="error">{msg(menu.error)}</Notice>
    return (
        <div className="space-y-4">
            {error && <Notice tone="error">{error}</Notice>}
            {!manage && <Notice>You can mark dishes sold out and back. Changing the menu needs the Manage food permission.</Notice>}
            {manage && (
                <div className="flex gap-2">
                    <Button
                        outline
                        onClick={() => {
                            const n = prompt('Section name (Breakfast, Mains, Drinks…)')
                            if (n?.trim()) run.mutate(() => foodApi.addSection(n.trim()))
                        }}
                    >
                        <PlusIcon /> Section
                    </Button>
                    <Button color="dark/zinc" onClick={() => setEditing({ item: null, sectionId: named[0]?.id ?? null })}>
                        <PlusIcon /> Dish
                    </Button>
                </div>
            )}
            {sections.length === 0 && <EmptyState title="No dishes yet" text="Add sections like Breakfast, Mains and Drinks, then the dishes in each, with a price and a photo." />}
            {sections.map((sec) => {
                const i = named.findIndex((s) => s.id === sec.id)
                return (
                    <Panel
                        key={sec.id ?? 'loose'}
                        title={sec.id ? sec.name : 'Not in a section'}
                        actions={
                            manage &&
                            sec.id && (
                                <div className="flex gap-1">
                                    <Button plain aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                                        <ArrowUpIcon />
                                    </Button>
                                    <Button plain aria-label="Move down" disabled={i === named.length - 1} onClick={() => move(i, 1)}>
                                        <ArrowDownIcon />
                                    </Button>
                                    <Button
                                        plain
                                        onClick={() => {
                                            const n = prompt('Section name', sec.name)
                                            if (n?.trim()) run.mutate(() => foodApi.renameSection(sec.id!, n.trim()))
                                        }}
                                    >
                                        Rename
                                    </Button>
                                    <Button plain onClick={() => setEditing({ item: null, sectionId: sec.id })}>
                                        <PlusIcon /> Dish
                                    </Button>
                                    <Button
                                        plain
                                        aria-label="Delete section"
                                        onClick={() => confirm(`Delete “${sec.name}”? Its dishes stay on the menu, not in a section.`) && run.mutate(() => foodApi.deleteSection(sec.id!))}
                                    >
                                        <TrashIcon />
                                    </Button>
                                </div>
                            )
                        }
                    >
                        {sec.items.length === 0 ? (
                            <p className="text-sm text-zinc-500">No dishes in this section yet.</p>
                        ) : (
                            <ul className="divide-y divide-line">
                                {sec.items.map((it) => (
                                    <li key={it.id} className="flex items-center gap-4 py-3">
                                        <DishPhoto url={it.photoUrl} />
                                        <div className="min-w-0 flex-1">
                                            <p className={it.available ? 'font-medium text-ink' : 'font-medium text-zinc-400 line-through'}>{it.name}</p>
                                            <p className="truncate text-sm text-zinc-500">{it.description}</p>
                                            <div className="mt-1 flex flex-wrap gap-1">
                                                {it.tags.map((t) => (
                                                    <Badge key={t}>{TAG_LABEL[t] ?? t}</Badge>
                                                ))}
                                                {it.options.map((g) => (
                                                    <Badge key={g.name} color="sky">
                                                        {g.name}: {g.choices.length}
                                                    </Badge>
                                                ))}
                                            </div>
                                        </div>
                                        <p className="font-medium tabular-nums text-ink">{kes(it.priceKes)}</p>
                                        <Button outline disabled={run.isPending} onClick={() => run.mutate(() => foodApi.available(it.id, !it.available))}>
                                            {it.available ? 'Sold out' : 'Back on'}
                                        </Button>
                                        {manage && (
                                            <Button plain onClick={() => setEditing({ item: it, sectionId: it.sectionId })}>
                                                Edit
                                            </Button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                )
            })}
            {editing && <ItemDialog item={editing.item} sectionId={editing.sectionId} sections={named} tags={status.tags} onClose={() => setEditing(null)} />}
        </div>
    )
}

function DishPhoto({ url }: { url: string | null }) {
    const src = usePhoto(url)
    return src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-16 shrink-0 rounded-lg object-cover" />
    ) : (
        <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-xs text-zinc-400 dark:bg-zinc-800">No photo</div>
    )
}

function ItemDialog({ item, sectionId, sections, tags, onClose }: { item: MenuItem | null; sectionId: string | null; sections: MenuSection[]; tags: string[]; onClose: () => void }) {
    const qc = useQueryClient()
    const [f, setF] = useState<ItemInput>({
        sectionId: item?.sectionId ?? sectionId,
        name: item?.name ?? '',
        description: item?.description ?? '',
        priceKes: Number(item?.priceKes ?? 0),
        options: item?.options.map((g) => ({ ...g, choices: g.choices.map((c) => ({ ...c, priceKes: Number(c.priceKes) })) })) ?? [],
        tags: item?.tags ?? [],
    })
    const [file, setFile] = useState<File | null>(null)
    const [error, setError] = useState<string | null>(null)
    const save = useMutation({
        mutationFn: async () => {
            let id = item?.id
            if (id) await foodApi.editItem(id, f)
            else id = (await foodApi.addItem(f)).id
            if (file) await foodApi.itemPhoto(id, file)
            return foodApi.menu()
        },
        onMutate: () => setError(null),
        onSuccess: (m) => {
            qc.setQueryData(MENU_KEY, m)
            qc.invalidateQueries({ queryKey: STATUS_KEY })
            onClose()
        },
        onError: (e) => setError(msg(e)),
    })
    const remove = useMutation({
        mutationFn: () => foodApi.deleteItem(item!.id),
        onSuccess: (m) => {
            qc.setQueryData(MENU_KEY, (old: object | undefined) => ({ ...old, ...m }))
            onClose()
        },
        onError: (e) => setError(msg(e)),
    })
    const group = (gi: number, g: Partial<OptionGroup>) => setF({ ...f, options: f.options.map((x, i) => (i === gi ? { ...x, ...g } : x)) })
    return (
        <Dialog open onClose={onClose} size="3xl">
            <DialogTitle>{item ? `Edit ${item.name}` : 'Add a dish'}</DialogTitle>
            <DialogBody>
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Name">
                        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Beef pilau" />
                    </Field>
                    <Field label="Price (KES)">
                        <Input type="number" min={1} value={f.priceKes || ''} onChange={(e) => setF({ ...f, priceKes: Number(e.target.value) })} />
                    </Field>
                    <Field label="Section">
                        <Select value={f.sectionId ?? ''} onChange={(e) => setF({ ...f, sectionId: e.target.value || null })}>
                            <option value="">Not in a section</option>
                            {sections.map((s) => (
                                <option key={s.id} value={s.id!}>
                                    {s.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Photo" hint="A clear photo of the dish as served">
                        <input type="file" accept="image/*" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                    </Field>
                    <Field label="Description" wide>
                        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="What's in it, how big it is" />
                    </Field>
                </div>
                <div className="mt-4">
                    <p className="text-sm font-medium text-ink">Labels</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {tags.map((t) => (
                            <Button
                                key={t}
                                {...(f.tags.includes(t) ? { color: 'dark/zinc' as const } : { outline: true })}
                                onClick={() => setF({ ...f, tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}
                            >
                                {TAG_LABEL[t] ?? t}
                            </Button>
                        ))}
                    </div>
                </div>
                <div className="mt-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-sm font-medium text-ink">Choices</p>
                            <p className="text-xs text-zinc-500">Sizes, sides, extras. Each choice can add to the price.</p>
                        </div>
                        <Button outline onClick={() => setF({ ...f, options: [...f.options, { name: '', min: 1, max: 1, choices: [{ name: '', priceKes: 0 }] }] })}>
                            <PlusIcon /> Choice group
                        </Button>
                    </div>
                    {f.options.map((g, gi) => (
                        <div key={gi} className="rounded-xl border border-line p-3">
                            <div className="grid grid-cols-[1fr_auto_auto_auto] items-end gap-2">
                                <Field label="Group">
                                    <Input value={g.name} onChange={(e) => group(gi, { name: e.target.value })} placeholder="Size, Side, Extras" />
                                </Field>
                                <Field label="Pick at least">
                                    <Input type="number" min={0} className="w-20" value={g.min} onChange={(e) => group(gi, { min: Number(e.target.value) })} />
                                </Field>
                                <Field label="At most">
                                    <Input type="number" min={1} className="w-20" value={g.max} onChange={(e) => group(gi, { max: Number(e.target.value) })} />
                                </Field>
                                <Button plain aria-label="Remove group" onClick={() => setF({ ...f, options: f.options.filter((_, i) => i !== gi) })}>
                                    <TrashIcon />
                                </Button>
                            </div>
                            <div className="mt-2 space-y-2">
                                {g.choices.map((c, ci) => (
                                    <div key={ci} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                                        <Input
                                            value={c.name}
                                            placeholder="Large"
                                            onChange={(e) => group(gi, { choices: g.choices.map((x, i) => (i === ci ? { ...x, name: e.target.value } : x)) })}
                                        />
                                        <Input
                                            type="number"
                                            min={0}
                                            value={Number(c.priceKes) || ''}
                                            placeholder="+ KES"
                                            onChange={(e) => group(gi, { choices: g.choices.map((x, i) => (i === ci ? { ...x, priceKes: Number(e.target.value) } : x)) })}
                                        />
                                        <Button plain aria-label="Remove choice" onClick={() => group(gi, { choices: g.choices.filter((_, i) => i !== ci) })}>
                                            <TrashIcon />
                                        </Button>
                                    </div>
                                ))}
                                <Button plain onClick={() => group(gi, { choices: [...g.choices, { name: '', priceKes: 0 }] })}>
                                    <PlusIcon /> Choice
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
                {error && <Notice tone="error" className="mt-4">{error}</Notice>}
            </DialogBody>
            <DialogActions>
                {item && (
                    <Button plain className="mr-auto" onClick={() => confirm(`Remove ${item.name} from the menu?`) && remove.mutate()}>
                        Remove dish
                    </Button>
                )}
                <Button plain onClick={onClose}>
                    Back
                </Button>
                <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : 'Save'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

// ---------------------------------------------------------------------------------
// The restaurant
// ---------------------------------------------------------------------------------

type DayHours = { open: boolean; opens: string; closes: string }

function toDays(hours: Opening[]): DayHours[] {
    return [1, 2, 3, 4, 5, 6, 7].map((d) => {
        const h = hours.find((x) => x.day === d)
        return h ? { open: true, opens: h.opens, closes: h.closes } : { open: hours.length === 0, opens: '08:00', closes: '21:00' }
    })
}

function RestaurantForm({ status }: { status: KitchenStatus }) {
    const qc = useQueryClient()
    const r = status.restaurant
    const [f, setF] = useState<ProfileInput>({
        displayName: r?.name ?? status.businessName,
        about: r?.about ?? '',
        cuisines: r?.cuisines ?? [],
        phone: r?.phone ?? '',
        address: r?.address ?? '',
        area: r?.area ?? '',
        city: r?.city ?? '',
        latitude: r?.latitude ?? null,
        longitude: r?.longitude ?? null,
        hours: r?.hours ?? [],
        prepMinutes: r?.prepMinutes ?? 20,
        minOrderKes: Number(r?.minOrderKes ?? 0),
        offersPickup: r?.offersPickup ?? true,
        offersOwnDelivery: r?.offersOwnDelivery ?? false,
        offersKastaemDelivery: r?.offersKastaemDelivery ?? false,
        deliveryBaseKes: Number(r?.deliveryBaseKes ?? 100),
        deliveryPerKmKes: Number(r?.deliveryPerKmKes ?? 30),
        freeDeliveryOverKes: r?.freeDeliveryOverKes != null ? Number(r.freeDeliveryOverKes) : null,
        deliveryRadiusKm: Number(r?.deliveryRadiusKm ?? 5),
    })
    const [days, setDays] = useState<DayHours[]>(toDays(r?.hours ?? []))
    const [cuisines, setCuisines] = useState((r?.cuisines ?? []).join(', '))
    const [error, setError] = useState<string | null>(null)
    const [saved, setSaved] = useState(false)
    const save = useMutation({
        mutationFn: () =>
            foodApi.saveProfile({
                ...f,
                cuisines: cuisines.split(',').map((c) => c.trim()).filter(Boolean),
                hours: days.flatMap((d, i) => (d.open ? [{ day: i + 1, opens: d.opens, closes: d.closes }] : [])),
            }),
        onMutate: () => {
            setError(null)
            setSaved(false)
        },
        onSuccess: (next) => {
            qc.setQueryData(STATUS_KEY, next)
            setSaved(true)
        },
        onError: (e) => setError(msg(e)),
    })
    const cover = useMutation({
        mutationFn: foodApi.cover,
        onSuccess: () => qc.invalidateQueries({ queryKey: STATUS_KEY }),
        onError: (e) => setError(msg(e)),
    })
    const coverSrc = usePhoto(r?.coverUrl ?? null)
    const here = () => {
        if (!navigator.geolocation) return setError('This computer can’t share its location. Enter the coordinates instead.')
        navigator.geolocation.getCurrentPosition(
            (p) => setF((x) => ({ ...x, latitude: Number(p.coords.latitude.toFixed(6)), longitude: Number(p.coords.longitude.toFixed(6)) })),
            () => setError('Couldn’t get this computer’s location. Enter the coordinates from Google Maps (right-click the restaurant, copy the numbers).'),
        )
    }
    const delivers = f.offersOwnDelivery || f.offersKastaemDelivery
    const num = (v: string) => (v === '' ? null : Number(v))
    return (
        <div className="space-y-6">
            <Panel title="What customers see">
                <div className="grid grid-cols-2 gap-4">
                    <Field label="Restaurant name">
                        <Input value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
                    </Field>
                    <Field label="Phone customers can call">
                        <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                    </Field>
                    <Field label="About" wide>
                        <Textarea rows={2} value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} placeholder="Home-style Swahili dishes, made fresh" />
                    </Field>
                    <Field label="Kinds of food" hint="Separated by commas: swahili, nyama choma, pizza, coffee">
                        <Input value={cuisines} onChange={(e) => setCuisines(e.target.value)} />
                    </Field>
                    <Field label="Cover photo" hint="The front of the restaurant or your best dish">
                        <div className="flex items-center gap-3">
                            {coverSrc && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={coverSrc} alt="" className="h-12 w-20 rounded object-cover" />
                            )}
                            <input type="file" accept="image/*" className="text-sm" disabled={!r} onChange={(e) => e.target.files?.[0] && cover.mutate(e.target.files[0])} />
                        </div>
                    </Field>
                </div>
            </Panel>
            <Panel title="Where you are">
                <div className="grid grid-cols-3 gap-4">
                    <Field label="Street address" wide>
                        <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Moi Avenue, opposite the Hilton" />
                    </Field>
                    <Field label="Area">
                        <Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="CBD" />
                    </Field>
                    <Field label="Town or city">
                        <Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="Nairobi" />
                    </Field>
                    <Field label="Latitude">
                        <Input type="number" step="0.000001" value={f.latitude ?? ''} onChange={(e) => setF({ ...f, latitude: num(e.target.value) })} />
                    </Field>
                    <Field label="Longitude">
                        <Input type="number" step="0.000001" value={f.longitude ?? ''} onChange={(e) => setF({ ...f, longitude: num(e.target.value) })} />
                    </Field>
                </div>
                <div className="mt-3 flex gap-3 text-sm">
                    <Button outline onClick={here}>
                        Use this computer&apos;s location
                    </Button>
                    {f.latitude != null && f.longitude != null && (
                        <a className="self-center underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${f.latitude},${f.longitude}`}>
                            Check it on the map
                        </a>
                    )}
                </div>
            </Panel>
            <Panel title="Opening hours">
                <div className="space-y-2">
                    {days.map((d, i) => (
                        <div key={i} className="grid grid-cols-[8rem_6rem_8rem_8rem] items-center gap-3 text-sm">
                            <span className="font-medium text-ink">{DAY_LABEL[i + 1]}</span>
                            <label className="flex items-center gap-2">
                                <input type="checkbox" checked={d.open} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, open: e.target.checked } : x)))} /> Open
                            </label>
                            <Input type="time" disabled={!d.open} value={d.opens} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, opens: e.target.value } : x)))} />
                            <Input type="time" disabled={!d.open} value={d.closes} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, closes: e.target.value } : x)))} />
                        </div>
                    ))}
                </div>
                <div className="mt-3 flex gap-3">
                    <Button plain onClick={() => setDays(days.map(() => ({ ...days[0] })))}>
                        Same as Monday every day
                    </Button>
                    <p className="self-center text-xs text-zinc-500">Closing after midnight? Write the closing time as it is, say 02:00.</p>
                </div>
            </Panel>
            <Panel title="Orders and delivery">
                <div className="grid grid-cols-3 gap-4">
                    <Field label="Usual time to prepare (minutes)">
                        <Input type="number" min={5} max={180} value={f.prepMinutes} onChange={(e) => setF({ ...f, prepMinutes: Number(e.target.value) })} />
                    </Field>
                    <Field label="Smallest order (KES)" hint="0 for none">
                        <Input type="number" min={0} value={f.minOrderKes} onChange={(e) => setF({ ...f, minOrderKes: Number(e.target.value) })} />
                    </Field>
                </div>
                <div className="mt-4 space-y-2 text-sm">
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={f.offersPickup} onChange={(e) => setF({ ...f, offersPickup: e.target.checked })} /> Customers can pick up at the restaurant
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={f.offersOwnDelivery} onChange={(e) => setF({ ...f, offersOwnDelivery: e.target.checked })} /> We deliver with our own riders
                    </label>
                    <label className={status.settings.kastaemRidersEnabled ? 'flex items-center gap-2' : 'flex items-center gap-2 text-zinc-400'}>
                        <input
                            type="checkbox"
                            disabled={!status.settings.kastaemRidersEnabled}
                            checked={f.offersKastaemDelivery}
                            onChange={(e) => setF({ ...f, offersKastaemDelivery: e.target.checked })}
                        />
                        Kastaem riders deliver for us {status.settings.kastaemRidersEnabled ? '' : '(Kastaem hasn’t switched this on yet)'}
                    </label>
                </div>
                {delivers && (
                    <div className="mt-4 grid grid-cols-4 gap-4">
                        <Field label="Delivery fee, first 2 km (KES)">
                            <Input type="number" min={0} value={f.deliveryBaseKes} onChange={(e) => setF({ ...f, deliveryBaseKes: Number(e.target.value) })} />
                        </Field>
                        <Field label="Each km after (KES)">
                            <Input type="number" min={0} value={f.deliveryPerKmKes} onChange={(e) => setF({ ...f, deliveryPerKmKes: Number(e.target.value) })} />
                        </Field>
                        <Field label={`Deliver up to (km, at most ${Number(status.settings.maxDeliveryKm)})`}>
                            <Input type="number" min={0.5} step={0.5} value={f.deliveryRadiusKm} onChange={(e) => setF({ ...f, deliveryRadiusKm: Number(e.target.value) })} />
                        </Field>
                        <Field label="Free delivery over (KES)" hint="Empty for never">
                            <Input type="number" min={1} value={f.freeDeliveryOverKes ?? ''} onChange={(e) => setF({ ...f, freeDeliveryOverKes: num(e.target.value) })} />
                        </Field>
                        <p className="col-span-4 text-xs text-zinc-500">
                            Example: 5 km costs {kes(f.deliveryBaseKes + Math.ceil(Math.max(0, 5 - 2)) * f.deliveryPerKmKes)}. The customer pays it with the food; it&apos;s yours, to
                            pay your rider.
                        </p>
                    </div>
                )}
            </Panel>
            {error && <Notice tone="error">{error}</Notice>}
            {saved && <Notice tone="success">Saved.</Notice>}
            <Button color="dark/zinc" disabled={save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? 'Saving…' : 'Save restaurant'}
            </Button>
        </div>
    )
}

// ---------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------

function Reports() {
    const today = new Date()
    const [from, setFrom] = useState(isoDay(new Date(today.getTime() - 29 * 86_400_000)))
    const [to, setTo] = useState(isoDay(today))
    const rep = useQuery({ queryKey: ['food', 'reports', from, to], queryFn: () => foodApi.reports(from, to), ...FRESH })
    const r: FoodReport | undefined = rep.data
    const peak = Math.max(1, ...(r?.byHour.map((h) => h.orders) ?? [1]))
    return (
        <div className="space-y-6">
            <div className="flex items-end gap-3">
                <Field label="From">
                    <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </Field>
                <Field label="To">
                    <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </Field>
            </div>
            {rep.error && <Notice tone="error">{msg(rep.error)}</Notice>}
            <StatGrid
                loading={rep.isLoading}
                items={
                    r
                        ? [
                              { label: 'Orders completed', value: r.completed },
                              { label: 'You earned', value: kes(r.earnedKes), tone: 'success' },
                              { label: 'Average order', value: kes(r.averageKes) },
                              { label: 'Rating', value: r.rating ? `${r.rating} ★` : '—' },
                              { label: 'Rejected or cancelled', value: r.rejected + r.cancelled, tone: r.rejected + r.cancelled ? 'warning' : 'default' },
                              { label: 'Not accepted in time', value: r.notAcceptedInTime, tone: r.notAcceptedInTime ? 'danger' : 'default', hint: 'Refunded by Kastaem' },
                          ]
                        : []
                }
            />
            {r && (
                <>
                    <Notice>{r.owed.text}</Notice>
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <Panel title="Best sellers">
                            {r.topDishes.length === 0 ? (
                                <p className="text-sm text-zinc-500">No completed orders in these dates.</p>
                            ) : (
                                <table className="w-full text-sm">
                                    <tbody className="divide-y divide-line">
                                        {r.topDishes.map((d) => (
                                            <tr key={d.name}>
                                                <td className="py-2">{d.name}</td>
                                                <td className="py-2 text-right tabular-nums">{d.quantity}</td>
                                                <td className="py-2 text-right tabular-nums">{kes(d.kes)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </Panel>
                        <Panel title="Busy hours">
                            <div className="flex h-40 items-end gap-1">
                                {Array.from({ length: 24 }, (_, h) => {
                                    const n = r.byHour.find((x) => x.hour === h)?.orders ?? 0
                                    return (
                                        <div key={h} className="flex flex-1 flex-col items-center gap-1" title={`${h}:00 · ${n} orders`}>
                                            <div className="w-full rounded-t bg-primary" style={{ height: `${(n / peak) * 100}%`, minHeight: n ? 2 : 0 }} />
                                            {h % 3 === 0 && <span className="text-[10px] text-zinc-400">{h}</span>}
                                        </div>
                                    )
                                })}
                            </div>
                        </Panel>
                    </div>
                    <Panel title="By day">
                        <table className="w-full text-sm">
                            <thead className="text-left text-zinc-500">
                                <tr>
                                    <th className="py-2">Day</th>
                                    <th className="py-2 text-right">Orders</th>
                                    <th className="py-2 text-right">Takings</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-line">
                                {r.days.map((d) => (
                                    <tr key={d.date}>
                                        <td className="py-2">{new Date(d.date + 'T00:00:00').toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                                        <td className="py-2 text-right tabular-nums">{d.orders}</td>
                                        <td className="py-2 text-right tabular-nums">{kes(d.kes)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </Panel>
                </>
            )}
        </div>
    )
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
