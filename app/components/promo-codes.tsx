'use client'

/**
 * Promo codes an organisation makes for its own tickets or places to stay. Used on Events
 * ("Promo codes", administrators) and Places to stay (those who manage listings).
 *
 * The organisation pays for its codes: the discount comes off what it receives, and
 * Kastaem's commission is on what the buyer actually paid. One code per order; a code
 * held by an unpaid order is given back if the payment fails or runs out.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { toast } from 'sonner'
import { Badge } from './badge'
import { Button } from './button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from './dialog'
import { Description, Field, FieldGroup, Label } from './fieldset'
import { Input } from './input'
import { Select } from './select'
import { EmptyState, LoadingRows, Notice, Panel } from './kastaem-kit'
import {
    describeDiscount,
    PROMO_STATE_LABEL,
    PromoCode,
    promoCodesApi,
    PromoService,
    PromoState,
    NewPromoCode,
} from '@/lib/promo-codes-api'

const msg = (e: unknown) =>
    (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')

const STATE_COLOUR: Record<PromoState, 'green' | 'sky' | 'zinc' | 'amber' | 'red'> = {
    live: 'green',
    scheduled: 'sky',
    expired: 'zinc',
    used_up: 'amber',
    off: 'zinc',
}

const kes = (v: string | number) => `KES ${Number(v).toLocaleString('en-KE')}`
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : null)

export interface PromoTarget {
    id: string
    title: string
}

export function PromoCodesPanel({
    service,
    targets,
    targetLabel,
}: {
    service: PromoService
    /** Events or places a code can be limited to */
    targets: PromoTarget[]
    /** "event" or "place" */
    targetLabel: string
}) {
    const qc = useQueryClient()
    const [creating, setCreating] = useState(false)
    const list = useQuery({ queryKey: ['promo-codes', service], queryFn: () => promoCodesApi.list(service), refetchInterval: 60_000 })
    const toggle = useMutation({
        mutationFn: (c: PromoCode) => promoCodesApi.change(c.id, { active: !c.active }),
        onSuccess: (c) => {
            toast.success(c.active ? `${c.code} is back on` : `${c.code} is switched off`)
            qc.invalidateQueries({ queryKey: ['promo-codes', service] })
        },
        onError: (e) => toast.error(msg(e)),
    })

    return (
        <Panel
            title="Promo codes"
            actions={
                <Button className="btn-primary" onClick={() => setCreating(true)}>
                    <PlusIcon data-slot="icon" className="size-4" />
                    New code
                </Button>
            }
        >
            <p className="mb-4 text-sm text-ink-muted">
                Buyers type a code at checkout. The discount comes off what you receive, and Kastaem’s commission is worked out on what they actually
                paid. One code per order, and it works the same whichever way they pay.
            </p>
            {list.isLoading && <LoadingRows />}
            {list.error && <Notice tone="error">{msg(list.error)}</Notice>}
            {list.data && list.data.length === 0 && (
                <EmptyState title="No codes yet" text={`Make one for early birds, a group, or a slow week. You can limit it to one ${targetLabel}.`} />
            )}
            {list.data && list.data.length > 0 && (
                <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-ink-faint">
                        <tr>
                            <th className="py-2">Code</th>
                            <th>Discount</th>
                            <th>For</th>
                            <th>Used</th>
                            <th>Given</th>
                            <th>Status</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                        {list.data.map((c) => (
                            <tr key={c.id}>
                                <td className="py-2.5">
                                    <span className="font-mono font-semibold text-ink">{c.code}</span>
                                    {c.note && <span className="block text-xs text-ink-faint">{c.note}</span>}
                                </td>
                                <td>
                                    {describeDiscount(c)}
                                    {c.minSpendKes && <span className="block text-xs text-ink-faint">Spend at least {kes(c.minSpendKes)}</span>}
                                </td>
                                <td className="text-ink-muted">{c.event?.title ?? c.listing?.title ?? `Any ${targetLabel}`}</td>
                                <td>
                                    {c.uses}
                                    {c.maxUses ? ` of ${c.maxUses}` : ''}
                                    <span className="block text-xs text-ink-faint">
                                        {c.maxUsesPerPerson === 1 ? 'Once each' : `${c.maxUsesPerPerson} each`}
                                    </span>
                                </td>
                                <td>{kes(c.discountGivenKes)}</td>
                                <td>
                                    <Badge color={STATE_COLOUR[c.state]}>{PROMO_STATE_LABEL[c.state]}</Badge>
                                    {(c.startsAt || c.endsAt) && (
                                        <span className="block text-xs text-ink-faint">
                                            {c.startsAt && c.state === 'scheduled' ? `From ${day(c.startsAt)}` : c.endsAt ? `Until ${day(c.endsAt)}` : ''}
                                        </span>
                                    )}
                                </td>
                                <td className="text-right">
                                    <Button plain disabled={toggle.isPending} onClick={() => toggle.mutate(c)}>
                                        {c.active ? 'Switch off' : 'Switch on'}
                                    </Button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {creating && <NewCodeDialog service={service} targets={targets} targetLabel={targetLabel} onClose={() => setCreating(false)} />}
        </Panel>
    )
}

function NewCodeDialog({
    service,
    targets,
    targetLabel,
    onClose,
}: {
    service: PromoService
    targets: PromoTarget[]
    targetLabel: string
    onClose: () => void
}) {
    const qc = useQueryClient()
    const [code, setCode] = useState('')
    const [kind, setKind] = useState<'percent' | 'amount'>('percent')
    const [value, setValue] = useState('')
    const [cap, setCap] = useState('')
    const [minSpend, setMinSpend] = useState('')
    const [target, setTarget] = useState('')
    const [startsOn, setStartsOn] = useState('')
    const [endsOn, setEndsOn] = useState('')
    const [maxUses, setMaxUses] = useState('')
    const [perPerson, setPerPerson] = useState('1')
    const [note, setNote] = useState('')

    const create = useMutation({
        mutationFn: () => {
            const n = (s: string) => (s.trim() ? Number(s) : undefined)
            const body: NewPromoCode = {
                service,
                code,
                ...(kind === 'percent' ? { percentOff: n(value), maxDiscountKes: n(cap) } : { amountOffKes: n(value) }),
                minSpendKes: n(minSpend),
                // Days in Kenya: from the start of the first, to the end of the last
                startsAt: startsOn ? new Date(`${startsOn}T00:00:00+03:00`).toISOString() : undefined,
                endsAt: endsOn ? new Date(`${endsOn}T23:59:59+03:00`).toISOString() : undefined,
                maxUses: n(maxUses),
                maxUsesPerPerson: n(perPerson),
                note: note.trim() || undefined,
                ...(target ? (service === 'event_ticket' ? { eventId: target } : { listingId: target }) : {}),
            }
            return promoCodesApi.create(body)
        },
        onSuccess: (c) => {
            toast.success(`${c.code} is ready to share`)
            qc.invalidateQueries({ queryKey: ['promo-codes', service] })
            onClose()
        },
        onError: (e) => toast.error(msg(e)),
    })

    return (
        <Dialog open onClose={onClose} size="xl">
            <DialogTitle>New promo code</DialogTitle>
            <DialogDescription>You pay for the discount: it comes off what you receive for each order that uses it.</DialogDescription>
            <DialogBody>
                <FieldGroup>
                    <Field>
                        <Label>Code</Label>
                        <Input
                            value={code}
                            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                            placeholder="EARLYBIRD"
                            maxLength={32}
                            autoFocus
                        />
                        <Description>3 to 32 letters, numbers or dashes. Buyers can type it in any case.</Description>
                    </Field>
                    <div className="grid grid-cols-2 gap-4">
                        <Field>
                            <Label>Discount</Label>
                            <Select value={kind} onChange={(e) => setKind(e.target.value as 'percent' | 'amount')}>
                                <option value="percent">A percentage off</option>
                                <option value="amount">An amount off (KES)</option>
                            </Select>
                        </Field>
                        <Field>
                            <Label>{kind === 'percent' ? 'Percent off' : 'KES off'}</Label>
                            <Input type="number" min={1} max={kind === 'percent' ? 100 : undefined} value={value} onChange={(e) => setValue(e.target.value)} />
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        {kind === 'percent' && (
                            <Field>
                                <Label>At most (KES, optional)</Label>
                                <Input type="number" min={1} value={cap} onChange={(e) => setCap(e.target.value)} />
                            </Field>
                        )}
                        <Field>
                            <Label>Minimum spend (KES, optional)</Label>
                            <Input type="number" min={1} value={minSpend} onChange={(e) => setMinSpend(e.target.value)} />
                        </Field>
                    </div>
                    <Field>
                        <Label>For</Label>
                        <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                            <option value="">Any {targetLabel}</option>
                            {targets.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.title}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <div className="grid grid-cols-2 gap-4">
                        <Field>
                            <Label>Starts (optional)</Label>
                            <Input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
                        </Field>
                        <Field>
                            <Label>Ends (optional)</Label>
                            <Input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
                        </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <Field>
                            <Label>Uses in all (optional)</Label>
                            <Input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="No limit" />
                        </Field>
                        <Field>
                            <Label>Uses per person</Label>
                            <Input type="number" min={1} value={perPerson} onChange={(e) => setPerPerson(e.target.value)} />
                        </Field>
                    </div>
                    <Field>
                        <Label>Note (only you see it)</Label>
                        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="For the church youth group" />
                    </Field>
                </FieldGroup>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" disabled={create.isPending || code.length < 3 || !value} onClick={() => create.mutate()}>
                    {create.isPending ? 'Saving…' : 'Create code'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
